"""RGPD candidat : ce qui est exporté et comment c'est effacé (enregistré auprès de kenno.core.privacy)."""
from kenno.core.privacy import eraser, exporter

from .models import CandidateProfile


@exporter('candidate_profile')
def export_profile(user):
    profile = CandidateProfile.objects.filter(user=user).first()
    if profile is None:
        return None
    prefs = getattr(profile, 'preferences', None)
    return {
        'headline': profile.headline, 'summary': profile.summary, 'situation': profile.situation,
        'birth_date': profile.birth_date, 'city': profile.city.name if profile.city_id else None,
        'linkedin_url': profile.linkedin_url, 'website_url': profile.website_url,
        'experiences': [{'title': e.title, 'company': e.company, 'start': e.start_date, 'end': e.end_date,
                         'current': e.current, 'description': e.description, 'hidden': e.hidden}
                        for e in profile.experiences.all()],
        'education': [{'degree': e.degree, 'school': e.school, 'start': e.start_date, 'end': e.end_date}
                      for e in profile.education.all()],
        'skills': [{'name': s.name, 'kind': s.kind, 'level': s.level, 'language_level': s.language_level}
                   for s in profile.skills.all()],
        'preferences': {
            'occupations': [o.label for o in prefs.occupations.all()], 'contract_types': prefs.contract_types,
            'work_modes': prefs.work_modes, 'city': prefs.city.name if prefs.city_id else None,
            'radius_km': prefs.radius_km, 'salary_min': prefs.salary_min} if prefs else None,
        'cvs': [{'title': c.title, 'kind': c.kind, 'created_at': c.created_at} for c in profile.cvs.all()],
        'letters': [{'title': l.title, 'body': l.body} for l in profile.letters.all()],
    }


@eraser('candidate_profile')
def erase_profile(user):
    profile = CandidateProfile.objects.filter(user=user).first()
    if profile is None:
        return
    for cv in profile.cvs.select_related('file'):
        if cv.file:
            cv.file.file.delete(save=False)
            cv.file.delete()
    profile.delete()   # expériences, formation, compétences, préférences, lettres, liens, extractions : en cascade
