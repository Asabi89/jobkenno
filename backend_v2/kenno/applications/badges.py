from django.utils import timezone

from kenno.notifications.badges import badge


@badge('interviews')
def upcoming_interviews(user):
    from .interviews import UPCOMING
    from .models import Interview
    if user.role != 'candidate':
        return 0
    return Interview.objects.filter(application__candidate=user, status__in=UPCOMING,
                                    starts_at__gt=timezone.now()).count()


@badge('offers')
def offers_waiting(user):
    from .models import Offer
    if user.role != 'candidate':
        return 0
    return Offer.objects.filter(application__candidate=user, status=Offer.Status.SENT).count()
