"""Error pages for browser navigation. API error responses keep their existing format."""

from django.conf import settings
from django.http import HttpResponse
from django.template.loader import render_to_string
from django.urls import reverse
from django.utils.cache import patch_vary_headers
from django.utils.http import url_has_allowed_host_and_scheme
from django.views.decorators.http import require_safe

ERRORS = {
    400: ('Requête invalide', 'La requête que vous avez envoyée n’est pas valide.', 'home', 'support'),
    401: ('Accès non autorisé', 'Vous devez être connecté pour accéder à cette page.', 'login', 'home'),
    403: ('Accès interdit', 'Vous n’avez pas les permissions nécessaires pour accéder à cette page.', 'home', 'support'),
    404: ('Page introuvable', 'La page que vous recherchez n’existe pas.', 'home', 'search'),
    405: ('Méthode non autorisée', 'Cette action n’est pas autorisée pour cette page.', 'home', 'support'),
    408: ('Délai dépassé', 'La requête a pris trop de temps. Veuillez réessayer.', 'retry', 'home'),
    413: ('Fichier trop volumineux', 'Le fichier dépasse la taille autorisée. Choisissez un fichier plus léger.', 'back', 'home'),
    422: ('Données invalides', 'Les données fournies sont incorrectes. Veuillez les vérifier.', 'back', 'home'),
    429: ('Trop de requêtes', 'Vous avez effectué trop de requêtes. Veuillez patienter un moment.', 'retry_later', 'home'),
    500: ('Erreur interne', 'Une erreur inattendue est survenue. Veuillez réessayer.', 'retry', 'support'),
    502: ('Passerelle défaillante', 'Le serveur en amont ne répond pas. Veuillez réessayer plus tard.', 'retry', 'home'),
    503: ('Service indisponible', 'Le service est temporairement indisponible. Veuillez réessayer plus tard.', 'retry', 'status'),
    504: ('Serveur trop lent', 'Le serveur met trop de temps à répondre. Veuillez réessayer.', 'retry', 'home'),
}

SPECIAL_PAGES = {
    'maintenance': ('Maintenance en cours', 'Nous améliorons votre expérience. Le service sera bientôt de retour.', 'home', ''),
    'session': ('Session expirée', 'Votre session a expiré. Veuillez vous reconnecter pour continuer.', 'login', 'home'),
    'support': ('Besoin d’assistance ?', 'Notre équipe est là pour vous aider. Contactez-nous pour toute question.', 'support', ''),
}


def _context(request, key):
    code = key if isinstance(key, int) else None
    title, description, primary, secondary = ERRORS[key] if code else SPECIAL_PAGES[key]
    browser_home = settings.FRONTEND_URL.rstrip('/') + '/accueil'
    login_url = settings.FRONTEND_URL.rstrip('/') + '/connexion'
    if request.path.startswith('/console/'):
        login_url = reverse('console-login')
    elif request.path.startswith('/recruteur/'):
        login_url = reverse('recruit-login')
    search = reverse('public-jobs')
    retry = search
    if request.method in ('GET', 'HEAD') and request.path.startswith('/') and url_has_allowed_host_and_scheme(
        request.path, allowed_hosts=set(),
    ):
        retry = request.path
    actions = {
        'home': ('Retour à l’accueil', browser_home),
        'login': ('Se connecter', login_url),
        'support': ('Contacter le support', reverse('entreprises-contact')),
        'search': ('Rechercher', search),
        'retry': ('Réessayer', retry),
        'retry_later': ('Réessayer plus tard', retry),
        'back': ('Revenir aux offres', search),
        'status': ('Vérifier le service', reverse('health')),
    }
    return {
        'code': code, 'title': title, 'description': description,
        'illustration': f'web/errors/{key}.webp',
        'centered': key in ('maintenance', 'session'),
        'actions': [actions[action] for action in (primary, secondary) if action],
        'home_url': browser_home, 'login_url': login_url, 'search_url': search,
    }


def _render_error(request, key, status):
    html = render_to_string('web/error.html', _context(request, key))
    response = HttpResponse(html, status=status)
    response.headers['Cache-Control'] = 'no-store'
    response.headers['X-Robots-Tag'] = 'noindex'
    return response


def browser_errors(get_response):
    def middleware(request):
        response = get_response(request)
        if (
            response.status_code in ERRORS
            and not response.streaming
            and not request.path.startswith(('/api/', settings.STATIC_URL))
            and 'text/html' in request.headers.get('Accept', '').lower()
            and (
                response.get('Content-Type', '').startswith('text/html')
                or response.get('Content-Type', '').startswith('text/plain')
            )
            and response.get('X-Kenno-Error') is None
        ):
            page = _render_error(request, response.status_code, response.status_code)
            response.content = page.content
            for name in ('Content-Type', 'Cache-Control', 'X-Robots-Tag'):
                response.headers[name] = page.headers[name]
            for name in ('Content-Length', 'Content-Encoding', 'ETag', 'Last-Modified'):
                response.headers.pop(name, None)
            patch_vary_headers(response, ('Accept',))
        return response
    return middleware


@require_safe
def special(request, page):
    response = _render_error(request, page, 503 if page == 'maintenance' else 200)
    response.headers['X-Kenno-Error'] = page
    return response
