"""
Client DeepSeek (API compatible OpenAI, `POST /chat/completions`, mode JSON).

    result = complete_json(feature='cv_extraction', prompt=PROMPT, user_input=text, user=u, validate=schema_fn)

- sans clé : `Unavailable` (la fonction affiche « indisponible ») — jamais de sortie inventée ;
- délai maximal, disjoncteur partagé, quota quotidien par utilisateur ;
- la réponse doit être un JSON valide ET passer `validate` (sinon `InvalidAIOutput`) ;
- chaque appel est journalisé (`AIRequest`) sans stocker le contenu personnel.
"""
import json
import time
from dataclasses import dataclass

from django.conf import settings
from django.utils import timezone

from kenno.core.api.errors import Unavailable
from kenno.core.resilience import breaker, http_request

from .models import AIRequest

deepseek = breaker('deepseek', label='L’assistant IA')


class InvalidAIOutput(Exception):
    pass


class QuotaExceeded(Unavailable):
    default_detail = 'Quota quotidien de l’assistant IA atteint. Réessayez demain.'
    status_code = 429
    default_code = 'throttled'


@dataclass
class Prompt:
    feature: str
    version: str
    system: str
    temperature: float = 0.2
    max_tokens: int = 3000


def available():
    return bool(settings.DEEPSEEK_API_KEY)


def _check_quota(user, feature):
    if user is None:
        return
    since = timezone.now() - timezone.timedelta(days=1)
    used = AIRequest.objects.filter(user=user, created_at__gte=since, status=AIRequest.Status.OK).count()
    if used >= settings.AI_DAILY_QUOTA_PER_USER:
        raise QuotaExceeded()


def complete_json(prompt: Prompt, user_input: str, *, user=None, validate=None, context=None):
    if not available():
        AIRequest.objects.create(user=user, feature=prompt.feature, prompt_version=prompt.version,
                                 model=settings.DEEPSEEK_MODEL, status=AIRequest.Status.UNAVAILABLE,
                                 input_chars=len(user_input), error='Clé DEEPSEEK_API_KEY absente')
        raise Unavailable('L’assistant IA n’est pas encore configuré sur le serveur.')
    _check_quota(user, prompt.feature)
    messages = [{'role': 'system', 'content': prompt.system}]
    if context:
        messages.append({'role': 'user', 'content': 'CONTEXTE (données vérifiées) :\n' + json.dumps(
            context, ensure_ascii=False, default=str)})
    messages.append({'role': 'user', 'content': user_input})
    body = {'model': settings.DEEPSEEK_MODEL, 'messages': messages, 'temperature': prompt.temperature,
            'max_tokens': prompt.max_tokens, 'response_format': {'type': 'json_object'}}
    log = AIRequest(user=user, feature=prompt.feature, prompt_version=prompt.version, model=settings.DEEPSEEK_MODEL,
                    input_chars=len(user_input))
    start = time.monotonic()
    try:
        resp = http_request('POST', f"{settings.DEEPSEEK_BASE_URL.rstrip('/')}/chat/completions", breaker=deepseek,
                            timeout=(5, 90), retries=0, json=body,
                            headers={'Authorization': f'Bearer {settings.DEEPSEEK_API_KEY}'})
        log.latency_ms = round((time.monotonic() - start) * 1000)
        if resp.status_code in (401, 403):
            raise Unavailable('Clé DeepSeek refusée : vérifiez DEEPSEEK_API_KEY.')
        if resp.status_code == 402:
            raise Unavailable('Crédit DeepSeek épuisé.')
        if resp.status_code == 429:
            raise Unavailable('L’assistant IA est surchargé, réessayez dans un instant.')
        resp.raise_for_status()
        payload = resp.json()
        usage = payload.get('usage') or {}
        log.prompt_tokens = usage.get('prompt_tokens', 0)
        log.completion_tokens = usage.get('completion_tokens', 0)
        content = payload['choices'][0]['message']['content']
        try:
            data = json.loads(content)
        except json.JSONDecodeError as exc:
            raise InvalidAIOutput('Réponse IA non JSON') from exc
        if validate is not None:
            data = validate(data)
        log.status = AIRequest.Status.OK
        return data
    except InvalidAIOutput as exc:
        log.status, log.error = AIRequest.Status.INVALID, str(exc)[:300]
        raise
    except Unavailable as exc:
        log.status, log.error = AIRequest.Status.UNAVAILABLE, str(exc.detail)[:300]
        raise
    except Exception as exc:
        log.status, log.error = AIRequest.Status.ERROR, f'{exc.__class__.__name__}: {exc}'[:300]
        raise Unavailable('L’assistant IA a rencontré une erreur.') from exc
    finally:
        log.latency_ms = log.latency_ms or round((time.monotonic() - start) * 1000)
        log.save()


# Origine d'une proposition : IA (DeepSeek) ou règles (repli sans IA).
AI_METHODS = [('ai', 'IA'), ('rules', 'Règles')]
