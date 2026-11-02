"""
Protection des appels externes (fournisseurs d'offres, DeepSeek, OAuth, push, SMTP) :

    breaker = CircuitBreaker('deepseek')
    with breaker:                      # lève Unavailable si le service est « ouvert » (en panne)
        resp = http_get(url, timeout=10)

- chaque échec compte ; au-delà de CIRCUIT_FAILURE_THRESHOLD, le circuit s'ouvre pendant CIRCUIT_OPEN_SECONDS :
  les appels échouent tout de suite (« indisponible ») au lieu de bloquer des workers ou des requêtes ;
- à la fin du délai, un appel d'essai est laissé passer : succès → circuit refermé ;
- l'état est partagé entre tous les processus (cache Redis) ; si Redis lui-même tombe, on laisse passer
  (le disjoncteur ne doit jamais devenir la panne).
"""
import logging
import time

import requests
from django.conf import settings
from django.core.cache import cache

from .api.errors import Unavailable

logger = logging.getLogger('kenno.resilience')
DEFAULT_TIMEOUT = (5, 20)   # connexion, lecture (secondes)


class CircuitBreaker:
    def __init__(self, name, threshold=None, open_seconds=None, label=None):
        self.name = name
        self.label = label or name
        self.threshold = threshold or settings.CIRCUIT_FAILURE_THRESHOLD
        self.open_seconds = open_seconds or settings.CIRCUIT_OPEN_SECONDS

    def _key(self, suffix):
        return f'circuit:{self.name}:{suffix}'

    def _get(self, suffix, default=None):
        try:
            return cache.get(self._key(suffix), default)
        except Exception:
            return default

    def _set(self, suffix, value, timeout):
        try:
            cache.set(self._key(suffix), value, timeout)
        except Exception:
            pass

    @property
    def state(self):
        opened_at = self._get('opened_at')
        if opened_at is None:
            return 'closed'
        return 'half_open' if time.time() - opened_at >= self.open_seconds else 'open'

    def __enter__(self):
        if self.state == 'open':
            raise Unavailable(f'{self.label} est momentanément indisponible. Réessayez dans quelques minutes.')
        return self

    def __exit__(self, exc_type, exc, tb):
        if exc_type is None:
            self.record_success()
        elif not issubclass(exc_type, Unavailable):
            self.record_failure(exc)
        return False

    def record_success(self):
        if self._get('failures') or self._get('opened_at') is not None:
            self._set('failures', 0, None)
            try:
                cache.delete(self._key('opened_at'))
            except Exception:
                pass

    def record_failure(self, exc=None):
        failures = (self._get('failures', 0) or 0) + 1
        self._set('failures', failures, self.open_seconds * 10)
        if failures >= self.threshold:
            self._set('opened_at', time.time(), self.open_seconds * 10)
            logger.error('Circuit %s ouvert après %s échecs (%s)', self.name, failures, exc)

    def snapshot(self):
        return {'name': self.name, 'state': self.state, 'failures': self._get('failures', 0) or 0}


def http_request(method, url, *, breaker=None, timeout=DEFAULT_TIMEOUT, retries=2, **kwargs):
    """
    Requête HTTP avec délai, nouvelles tentatives (erreurs réseau et 5xx, méthodes idempotentes) et disjoncteur.
    Les erreurs 4xx sont renvoyées telles quelles à l'appelant (ce ne sont pas des pannes du service).
    """
    idempotent = method.upper() in ('GET', 'HEAD', 'OPTIONS')
    attempt = 0
    while True:
        attempt += 1
        try:
            if breaker:
                with breaker:
                    resp = requests.request(method, url, timeout=timeout, **kwargs)
                    if resp.status_code >= 500:
                        raise requests.HTTPError(f'HTTP {resp.status_code}', response=resp)
                    return resp
            resp = requests.request(method, url, timeout=timeout, **kwargs)
            if resp.status_code >= 500:
                raise requests.HTTPError(f'HTTP {resp.status_code}', response=resp)
            return resp
        except Unavailable:
            raise
        except (requests.ConnectionError, requests.Timeout, requests.HTTPError) as exc:
            if not idempotent or attempt > retries:
                raise Unavailable(f'Service externe injoignable ({exc.__class__.__name__}).') from exc
            time.sleep(min(2 ** attempt, 8))


# Disjoncteurs connus (affichés dans la santé de la plateforme).
REGISTRY = {}


def breaker(name, label=None):
    if name not in REGISTRY:
        REGISTRY[name] = CircuitBreaker(name, label=label)
    return REGISTRY[name]
