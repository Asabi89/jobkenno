"""Écriture du journal d'audit (immuable)."""
from .models import AuditEntry


def client_ip(request):
    if request is None:
        return None
    forwarded = request.META.get('HTTP_X_FORWARDED_FOR')
    return (forwarded.split(',')[0].strip() if forwarded else request.META.get('REMOTE_ADDR')) or None


def record(action, *, actor=None, request=None, target=None, target_type='', target_id='', reason='', data=None):
    if request is not None and actor is None and getattr(request, 'user', None) and request.user.is_authenticated:
        actor = request.user
    if target is not None:
        target_type = target_type or target._meta.model_name
        target_id = target_id or str(target.pk)
    return AuditEntry.objects.create(
        actor=actor, actor_email=getattr(actor, 'email', '') or '', action=action, target_type=target_type,
        target_id=str(target_id), reason=reason, data=data or {}, ip_address=client_ip(request))
