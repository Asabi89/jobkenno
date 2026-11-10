"""
Échanges OAuth et appels aux API Google (Gmail, Agenda), Microsoft Graph (Outlook) et LinkedIn.
L'app obtient le code d'autorisation (PKCE) et l'envoie au serveur, qui seul détient les secrets.
"""
import base64
import hashlib
from datetime import datetime, timedelta, timezone as dt_timezone

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed

from kenno.core.api.errors import Unavailable
from kenno.core.resilience import breaker, http_request

CONFIG = {
    'gmail': {
        'token_url': 'https://oauth2.googleapis.com/token',
        'revoke_url': 'https://oauth2.googleapis.com/revoke',
        'scopes': ['openid', 'email', 'https://www.googleapis.com/auth/gmail.readonly',
                   'https://www.googleapis.com/auth/calendar.events'],
        'client_id': lambda: settings.GOOGLE_WEB_CLIENT_ID, 'secret': lambda: settings.GOOGLE_WEB_CLIENT_SECRET,
    },
    'outlook': {
        'token_url': 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
        'scopes': ['offline_access', 'User.Read', 'Mail.Read', 'Calendars.ReadWrite'],
        'client_id': lambda: settings.MICROSOFT_CLIENT_ID, 'secret': lambda: settings.MICROSOFT_CLIENT_SECRET,
    },
    'linkedin': {
        'token_url': 'https://www.linkedin.com/oauth/v2/accessToken',
        'scopes': ['openid', 'profile', 'email'],
        'client_id': lambda: settings.LINKEDIN_CLIENT_ID, 'secret': lambda: settings.LINKEDIN_CLIENT_SECRET,
    },
}
BREAKERS = {p: breaker(f'integration:{p}', label=label) for p, label in
            (('gmail', 'Google'), ('outlook', 'Microsoft'), ('linkedin', 'LinkedIn'))}


def configured(provider):
    cfg = CONFIG[provider]
    return bool(cfg['client_id']() and cfg['secret']())


# ------------------------------------------------------------------ chiffrement des jetons
def _fernet():
    key = settings.FIELD_ENCRYPTION_KEY or settings.SECRET_KEY
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(key.encode()).digest()))


def encrypt(value):
    return _fernet().encrypt(value.encode()).decode() if value else ''


def decrypt(value):
    if not value:
        return ''
    try:
        return _fernet().decrypt(value.encode()).decode()
    except InvalidToken:
        return ''


# ------------------------------------------------------------------ OAuth
def exchange_code(provider, code, redirect_uri, code_verifier=''):
    if not configured(provider):
        raise Unavailable('Cette connexion n’est pas encore configurée sur le serveur.')
    cfg = CONFIG[provider]
    data = {'grant_type': 'authorization_code', 'code': code, 'redirect_uri': redirect_uri,
            'client_id': cfg['client_id'](), 'client_secret': cfg['secret']()}
    if code_verifier:
        data['code_verifier'] = code_verifier
    if provider == 'outlook':
        data['scope'] = ' '.join(cfg['scopes'])
    resp = http_request('POST', cfg['token_url'], breaker=BREAKERS[provider], data=data, timeout=10)
    if resp.status_code != 200:
        raise AuthenticationFailed('Autorisation refusée ou expirée, recommencez la connexion.')
    return resp.json()


def store_tokens(account, payload):
    account.access_token = encrypt(payload.get('access_token', ''))
    if payload.get('refresh_token'):
        account.refresh_token = encrypt(payload['refresh_token'])
    account.expires_at = timezone.now() + timedelta(seconds=int(payload.get('expires_in', 3600)) - 60)
    if payload.get('scope'):
        account.scopes = payload['scope'].split()


def access_token(account):
    """Jeton valide (renouvelé si besoin). Un renouvellement refusé met le compte « à reconnecter »."""
    if account.expires_at and account.expires_at > timezone.now():
        return decrypt(account.access_token)
    refresh = decrypt(account.refresh_token)
    if not refresh:
        raise AuthenticationFailed('Reconnexion nécessaire.')
    cfg = CONFIG[account.provider]
    data = {'grant_type': 'refresh_token', 'refresh_token': refresh, 'client_id': cfg['client_id'](),
            'client_secret': cfg['secret']()}
    resp = http_request('POST', cfg['token_url'], breaker=BREAKERS[account.provider], data=data, timeout=10)
    if resp.status_code != 200:
        account.status, account.last_error = account.Status.ERROR, 'Autorisation expirée : reconnectez le compte.'
        account.save(update_fields=['status', 'last_error', 'updated_at'])
        raise AuthenticationFailed(account.last_error)
    store_tokens(account, resp.json())
    account.save(update_fields=['access_token', 'refresh_token', 'expires_at', 'scopes', 'updated_at'])
    return decrypt(account.access_token)


def revoke(account):
    """Révocation chez le fournisseur quand elle existe (Google) ; sinon l'effacement local suffit."""
    if account.provider != 'gmail':
        return
    token = decrypt(account.refresh_token) or decrypt(account.access_token)
    if token:
        try:
            http_request('POST', CONFIG['gmail']['revoke_url'], breaker=BREAKERS['gmail'], data={'token': token},
                         timeout=10, retries=0)
        except Unavailable:
            pass


def _get(account, url, **params):
    resp = http_request('GET', url, breaker=BREAKERS[account.provider], params=params, timeout=15,
                        headers={'Authorization': f'Bearer {access_token(account)}'})
    resp.raise_for_status()
    return resp.json()


def _send(account, method, url, payload):
    resp = http_request(method, url, breaker=BREAKERS[account.provider], json=payload, timeout=15, retries=0,
                        headers={'Authorization': f'Bearer {access_token(account)}'})
    resp.raise_for_status()
    return resp.json() if resp.content else {}


# ------------------------------------------------------------------ identité
def identity(account):
    if account.provider == 'gmail':
        data = _get(account, 'https://openidconnect.googleapis.com/v1/userinfo')
        return {'email': data.get('email', '')}
    if account.provider == 'outlook':
        data = _get(account, 'https://graph.microsoft.com/v1.0/me')
        return {'email': data.get('mail') or data.get('userPrincipalName', '')}
    data = _get(account, 'https://api.linkedin.com/v2/userinfo')
    return {'email': data.get('email', ''), 'first_name': data.get('given_name', ''),
            'last_name': data.get('family_name', ''), 'picture': data.get('picture', '')}


# ------------------------------------------------------------------ e-mails
def gmail_messages(account, domains, since):
    """[(id, expéditeur, sujet, extrait, date)] des e-mails reçus de ces domaines depuis `since`."""
    query = '(' + ' OR '.join(f'from:{d}' for d in domains) + f') after:{int(since.timestamp())}'
    listing = _get(account, 'https://gmail.googleapis.com/gmail/v1/users/me/messages', q=query, maxResults=50)
    out = []
    for item in listing.get('messages', []):
        msg = _get(account, f"https://gmail.googleapis.com/gmail/v1/users/me/messages/{item['id']}",
                   format='metadata', metadataHeaders=['From', 'Subject'])
        headers = {h['name'].lower(): h['value'] for h in msg.get('payload', {}).get('headers', [])}
        received = datetime.fromtimestamp(int(msg.get('internalDate', '0')) / 1000, tz=dt_timezone.utc)
        out.append((msg['id'], headers.get('from', ''), headers.get('subject', ''), msg.get('snippet', ''),
                    received))
    return out


def outlook_messages(account, domains, since):
    data = _get(account, 'https://graph.microsoft.com/v1.0/me/messages', **{
        '$filter': f"receivedDateTime ge {since.strftime('%Y-%m-%dT%H:%M:%SZ')}",
        '$select': 'id,from,subject,bodyPreview,receivedDateTime', '$top': '100',
        '$orderby': 'receivedDateTime desc'})
    out = []
    for m in data.get('value', []):
        sender = ((m.get('from') or {}).get('emailAddress') or {}).get('address', '')
        if any(sender.lower().endswith('@' + d) or sender.lower().endswith('.' + d) for d in domains):
            out.append((m['id'], sender, m.get('subject', ''), m.get('bodyPreview', ''),
                        datetime.fromisoformat(m['receivedDateTime'].replace('Z', '+00:00'))))
    return out


# ------------------------------------------------------------------ agenda
def calendar_payload(interview):
    app = interview.application
    end = interview.starts_at + timedelta(minutes=interview.duration_minutes)
    where = interview.video_url or interview.location or interview.phone
    title = f'Entretien — {app.job.title} ({app.company.name})'
    return title, interview.starts_at, end, where, interview.instructions


def upsert_event(account, interview, external_id=None):
    title, start, end, where, notes = calendar_payload(interview)
    if account.provider == 'gmail':
        body = {'summary': title, 'location': where, 'description': notes,
                'start': {'dateTime': start.isoformat()}, 'end': {'dateTime': end.isoformat()}}
        base = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'
        data = _send(account, 'PUT' if external_id else 'POST', f'{base}/{external_id}' if external_id else base,
                     body)
        return data.get('id', external_id)
    body = {'subject': title, 'body': {'contentType': 'text', 'content': notes},
            'location': {'displayName': where},
            'start': {'dateTime': start.astimezone(dt_timezone.utc).strftime('%Y-%m-%dT%H:%M:%S'), 'timeZone': 'UTC'},
            'end': {'dateTime': end.astimezone(dt_timezone.utc).strftime('%Y-%m-%dT%H:%M:%S'), 'timeZone': 'UTC'}}
    base = 'https://graph.microsoft.com/v1.0/me/events'
    data = _send(account, 'PATCH' if external_id else 'POST', f'{base}/{external_id}' if external_id else base, body)
    return data.get('id', external_id)


def delete_event(account, external_id):
    if account.provider == 'gmail':
        url = f'https://www.googleapis.com/calendar/v3/calendars/primary/events/{external_id}'
    else:
        url = f'https://graph.microsoft.com/v1.0/me/events/{external_id}'
    http_request('DELETE', url, breaker=BREAKERS[account.provider], timeout=15,
                 headers={'Authorization': f'Bearer {access_token(account)}'})
