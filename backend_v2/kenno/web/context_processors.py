"""Context processors communs pour le web Kenno."""

def kenno_web_context(request):
    user = getattr(request, 'user', None)
    active_company = None
    if user and user.is_authenticated and getattr(user, 'role', '') == 'recruiter':
        membership = user.memberships.select_related('company').filter(status='active').first()
        if membership:
            active_company = membership.company

    return {
        'BRAND_COLOR': '#FECE1D',
        'APP_NAME': 'Kenno',
        'active_company': active_company,
        'is_recruiter': bool(user and user.is_authenticated and getattr(user, 'role', '') == 'recruiter'),
        'is_admin': bool(user and user.is_authenticated and getattr(user, 'role', '') == 'admin'),
    }
