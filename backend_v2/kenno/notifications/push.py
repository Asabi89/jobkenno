"""
Notifications push via le service Expo (l'app est en Expo / React Native).
Jetons invalides (DeviceNotRegistered) supprimés ; panne d'Expo → disjoncteur, tâche rejouée par Celery.
"""
from django.conf import settings

from kenno.core.resilience import breaker, http_request

EXPO_URL = 'https://exp.host/--/api/v2/push/send'
expo = breaker('expo_push', label='Notifications push')


def send(tokens, title, body, data):
    if not tokens:
        return {'sent': 0, 'invalid': []}
    headers = {'Accept': 'application/json', 'Content-Type': 'application/json'}
    if getattr(settings, 'EXPO_ACCESS_TOKEN', ''):
        headers['Authorization'] = f'Bearer {settings.EXPO_ACCESS_TOKEN}'
    messages = [{'to': t, 'title': title, 'body': body, 'data': data, 'sound': 'default'} for t in tokens]
    sent, invalid = 0, []
    for start in range(0, len(messages), 100):        # Expo : 100 messages par requête au plus
        chunk = messages[start:start + 100]
        resp = http_request('POST', EXPO_URL, breaker=expo, json=chunk, headers=headers, timeout=10)
        resp.raise_for_status()
        for message, ticket in zip(chunk, resp.json().get('data', [])):
            if ticket.get('status') == 'ok':
                sent += 1
            elif (ticket.get('details') or {}).get('error') == 'DeviceNotRegistered':
                invalid.append(message['to'])
    return {'sent': sent, 'invalid': invalid}
