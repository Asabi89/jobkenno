"""
Format d'erreur unique de l'API :
    {"code": "validation_error", "detail": "Message lisible", "fields": {"champ": ["message", …]}}
Codes : validation_error, not_authenticated, permission_denied, not_found, conflict, gone,
throttled, method_not_allowed, error.
"""
from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.http import Http404
from rest_framework import exceptions, status
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_handler


class Conflict(exceptions.APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = 'Conflit avec l’état actuel.'
    default_code = 'conflict'


class Gone(exceptions.APIException):
    status_code = status.HTTP_410_GONE
    default_detail = 'Cette ressource n’est plus disponible.'
    default_code = 'gone'


class Unavailable(exceptions.APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = 'Service indisponible.'
    default_code = 'unavailable'


CODES = {400: 'validation_error', 401: 'not_authenticated', 403: 'permission_denied', 404: 'not_found',
         405: 'method_not_allowed', 409: 'conflict', 410: 'gone', 429: 'throttled', 503: 'unavailable'}


def _flatten(detail):
    if isinstance(detail, dict):
        return {k: _flatten(v) for k, v in detail.items()}
    if isinstance(detail, list):
        out = []
        for item in detail:
            flat = _flatten(item)
            out.extend(flat if isinstance(flat, list) else [flat])
        return out
    return str(detail)


def exception_handler(exc, context):
    if isinstance(exc, Http404):
        exc = exceptions.NotFound()
    elif isinstance(exc, DjangoPermissionDenied):
        exc = exceptions.PermissionDenied()
    response = drf_handler(exc, context)
    if response is None:
        return None
    detail = response.data
    fields = {}
    if isinstance(exc, exceptions.ValidationError):
        flat = _flatten(detail)
        if isinstance(flat, dict):
            fields = {k: v for k, v in flat.items()}
            message = 'Certaines données sont invalides.'
            nf = fields.get('non_field_errors')
            if nf and len(fields) == 1:
                message = nf[0]
        else:
            message = flat[0] if flat else 'Données invalides.'
    elif isinstance(detail, dict) and 'detail' in detail:
        message = str(detail['detail'])
    else:
        message = str(detail)
    code = getattr(exc, 'default_code', None) if isinstance(exc, (Conflict, Gone, Unavailable)) else None
    body = {'code': code or CODES.get(response.status_code, 'error'), 'detail': message, 'fields': fields}
    if isinstance(exc, exceptions.Throttled) and exc.wait:
        body['retry_after'] = int(exc.wait)
    return Response(body, status=response.status_code, headers=response.headers)
