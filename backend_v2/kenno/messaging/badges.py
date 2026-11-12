from kenno.notifications.badges import badge


@badge('messages')
def unread_messages(user):
    from .services import unread_count_candidate
    return unread_count_candidate(user) if user.role == 'candidate' else 0
