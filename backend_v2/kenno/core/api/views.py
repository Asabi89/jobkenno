"""Téléchargement des fichiers privés par URL signée, et santé de l'API."""
from django.http import FileResponse, Http404
from drf_spectacular.utils import extend_schema
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from kenno.core import files, health


class FileDownloadView(APIView):
    """Le jeton signé est la seule autorisation : il est délivré par l'API à qui a le droit de voir le fichier."""
    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(responses={(200, 'application/octet-stream'): bytes})
    def get(self, request, token):
        found = files.read_token(token)
        if not found:
            raise Http404
        stored, download = found
        resp = FileResponse(files.open_file(stored), content_type=stored.mime_type,
                            as_attachment=download, filename=stored.original_name)
        resp['Cache-Control'] = 'private, max-age=300'
        resp['X-Content-Type-Options'] = 'nosniff'
        return resp


class HealthView(APIView):
    """
    Public : statut global (pour Docker / répartiteur). `?detail=1` : détail par composant (base, Redis,
    workers Celery, boîte d'envoi, services externes). 503 seulement si la base est inaccessible.
    """
    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(responses={200: dict})
    def get(self, request):
        detail = request.query_params.get('detail') == '1'
        data = health.report(include_workers=detail)
        status = 503 if data['components']['database']['status'] == 'down' else 200
        return Response(data if detail else {'status': data['status']}, status=status)
