"""RGPD : candidatures, brouillons, entretiens, offres d'embauche."""
from kenno.core.privacy import eraser, exporter

from .models import Application, ApplicationDraft


@exporter('applications')
def export_applications(user):
    rows = []
    for a in Application.objects.filter(candidate=user).select_related('job').prefetch_related(
            'events', 'interviews', 'offers'):
        rows.append({
            'job': a.job.title, 'company': a.job.company_name, 'kind': a.kind, 'status': a.status,
            'submitted_at': a.submitted_at, 'cv_title': a.cv_title, 'letter': a.letter_text, 'answers': a.answers,
            'note': a.candidate_note, 'withdraw_reason': a.withdraw_reason,
            'timeline': [{'label': e.label, 'at': e.created_at} for e in a.events.all()
                         if e.visibility != 'recruiter'],
            'interviews': [{'starts_at': i.starts_at, 'mode': i.mode, 'status': i.status}
                           for i in a.interviews.all()],
            'offers': [{'job_title': o.job_title, 'salary': o.salary, 'status': o.status} for o in a.offers.all()
                       if o.status not in ('draft', 'pending_approval')]})
    return rows


@eraser('applications')
def erase_applications(user):
    for a in Application.objects.filter(candidate=user).select_related('cv_file').prefetch_related(
            'attachments__file'):
        for stored in [a.cv_file] + [att.file for att in a.attachments.all()]:
            if stored:
                stored.file.delete(save=False)
                stored.delete()
        a.delete()
    for d in ApplicationDraft.objects.filter(candidate=user).prefetch_related('attachments'):
        for stored in d.attachments.all():
            stored.file.delete(save=False)
            stored.delete()
        d.delete()
