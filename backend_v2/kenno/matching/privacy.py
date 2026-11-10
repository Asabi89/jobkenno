"""RGPD : favoris, signalements, entreprises suivies / masquées, recherches et alertes."""
from kenno.core.privacy import eraser, exporter

from .models import MatchSignal, SavedSearch, SearchHistory


@exporter('job_activity')
def export_activity(user):
    from kenno.companies.models import CompanyRelation
    from kenno.jobs.models import JobReport, SavedJob
    return {
        'saved_jobs': [{'job': s.job.title, 'archived': s.archived, 'note': s.note, 'at': s.created_at}
                       for s in SavedJob.objects.filter(user=user).select_related('job')],
        'reports': [{'job': r.job.title, 'reason': r.reason, 'detail': r.detail, 'status': r.status}
                    for r in JobReport.objects.filter(reporter=user).select_related('job')],
        'companies': [{'kind': r.kind, 'company': r.company.name if r.company_id else r.external_name}
                      for r in CompanyRelation.objects.filter(user=user).select_related('company')],
        'saved_searches': [{'label': s.label, 'query': s.query, 'alert': s.notify, 'frequency': s.frequency}
                           for s in SavedSearch.objects.filter(user=user)],
        'search_history': [{'query': h.query, 'filters': h.filters, 'at': h.created_at}
                           for h in SearchHistory.objects.filter(user=user)[:500]],
    }


@eraser('job_activity')
def erase_activity(user):
    from kenno.companies.models import CompanyRelation
    from kenno.jobs.models import JobReport, SavedJob
    for model in (SavedJob, CompanyRelation, SavedSearch, SearchHistory, MatchSignal):
        model.objects.filter(user=user).delete()
    JobReport.objects.filter(reporter=user).delete()
