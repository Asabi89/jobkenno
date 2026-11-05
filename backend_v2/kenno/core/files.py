"""
Fichiers privés : validation du contenu réel (pas de l'extension), stockage hors du dossier public,
accès uniquement par URL signée expirante (`/api/v1/files/<jeton>`).
"""
import hashlib
from pathlib import PurePath

import filetype
from django.conf import settings
from django.core import signing
from django.core.files.storage import FileSystemStorage
from django.urls import reverse
from rest_framework.exceptions import ValidationError

private_storage = FileSystemStorage(location=str(settings.PRIVATE_MEDIA_ROOT), base_url=None)

PDF = 'application/pdf'
DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
DOC = 'application/msword'
IMAGES = ('image/jpeg', 'image/png', 'image/webp')

# Règles par usage : types autorisés (détectés sur le contenu) et taille maximale.
RULES = {
    'avatar': (IMAGES, 2),
    'cv': ((PDF, DOCX, DOC, 'text/plain'), 10),
    'attachment': ((PDF, DOCX, DOC) + IMAGES, 10),
    'message': ((PDF, DOCX, DOC) + IMAGES, 10),
    'logo': (IMAGES, 2),
    'banner': (IMAGES, 5),
    'company_photo': (IMAGES, 5),
    'hire_document': ((PDF, DOCX, DOC) + IMAGES, 10),
    'verification': ((PDF, DOCX, DOC) + IMAGES, 5),
    'import': (('text/csv', 'text/plain'), 5),
}
SIGNING_SALT = 'kenno.files'


def sniff_mime(head: bytes, name: str) -> str:
    suffix = PurePath(name).suffix.lower()
    if head.startswith(b'%PDF') or b'%PDF-' in head[:1024]:
        return PDF
    kind = filetype.guess(head)
    if kind:
        mime = kind.mime
        # Un .docx est une archive zip : on le reconnaît à sa structure Office.
        if mime == 'application/zip' and (b'word/' in head or suffix in ('.docx', '.doc')):
            return DOCX
        if mime == 'application/x-ole-storage':
            return DOC
        return mime
    if suffix == '.pdf':
        return PDF
    if suffix == '.docx':
        return DOCX
    if suffix == '.doc':
        return DOC
    if suffix in ('.csv', '.txt'):
        try:
            head.decode('utf-8', 'ignore')
            return 'text/csv' if suffix == '.csv' else 'text/plain'
        except Exception:
            pass
    return 'application/octet-stream'


def store(uploaded, purpose, owner=None, public=False):
    """Valide puis enregistre un fichier téléversé. Lève une erreur 400 lisible sinon."""
    from .models import StoredFile
    allowed, max_mb = RULES[purpose]
    if uploaded is None:
        raise ValidationError({'file': ['Aucun fichier reçu.']})
    if uploaded.size > max_mb * 1024 * 1024:
        raise ValidationError({'file': [f'Fichier trop lourd ({max_mb} Mo maximum).']})
    data = uploaded.read()
    mime = sniff_mime(data[:8192], uploaded.name)
    if mime not in allowed:
        raise ValidationError({'file': ['Format non accepté.'], 'allowed': list(allowed)})
    uploaded.seek(0)
    return StoredFile.objects.create(
        owner=owner, purpose=purpose, file=private_storage.save(_safe_name(uploaded.name), uploaded),
        original_name=PurePath(uploaded.name).name[:255], mime_type=mime, size=uploaded.size,
        sha256=hashlib.sha256(data).hexdigest(), public=public)


def store_bytes(content: bytes, name, mime, purpose, owner=None):
    """Enregistre un fichier produit par le serveur (PDF généré, export…)."""
    from django.core.files.base import ContentFile

    from .models import StoredFile
    return StoredFile.objects.create(
        owner=owner, purpose=purpose, file=private_storage.save(_safe_name(name), ContentFile(content)),
        original_name=name, mime_type=mime, size=len(content), sha256=hashlib.sha256(content).hexdigest())


def _safe_name(name):
    import uuid
    suffix = PurePath(name).suffix.lower()[:10]
    return f'{uuid.uuid4().hex}{suffix}'


def signed_url(stored, request=None, ttl=None, download=True):
    """URL de téléchargement signée, valable `ttl` secondes (FILE_URL_TTL_SECONDS par défaut)."""
    if stored is None:
        return None
    token = signing.dumps({'f': str(stored.id), 'd': int(bool(download)),
                           't': ttl or (30 * 24 * 3600 if stored.public else settings.FILE_URL_TTL_SECONDS)},
                          salt=SIGNING_SALT, compress=True)
    path = reverse('file-download', args=[token])
    return request.build_absolute_uri(path) if request else path


def read_token(token):
    """Renvoie (StoredFile, download) si le jeton est valide et non expiré, sinon None."""
    from .models import StoredFile
    try:
        unsigned = signing.loads(token, salt=SIGNING_SALT, max_age=None)
        data = signing.loads(token, salt=SIGNING_SALT, max_age=unsigned['t'])
    except (signing.BadSignature, KeyError, TypeError):
        return None
    stored = StoredFile.objects.filter(pk=data['f']).first()
    return (stored, bool(data.get('d'))) if stored else None


def open_file(stored):
    return private_storage.open(stored.file.name, 'rb')
