"""Routes candidat : candidatures (/applications/), entretiens (/interviews/), offres d'embauche (/offers/)."""
from django.urls import path

from . import views as v

applications = [
    path('', v.ApplicationsView.as_view(), name='applications'),
    path('drafts/', v.DraftsView.as_view(), name='application-drafts'),
    path('drafts/<uuid:job_id>/', v.DraftView.as_view(), name='application-draft'),
    path('drafts/<uuid:job_id>/attachments/', v.DraftAttachmentsView.as_view(), name='application-draft-files'),
    path('drafts/<uuid:job_id>/attachments/<uuid:file_id>/', v.DraftAttachmentView.as_view(),
         name='application-draft-file'),
    path('external/', v.ExternalView.as_view(), name='application-external'),
    path('<uuid:pk>/', v.ApplicationView.as_view(), name='application'),
    path('<uuid:pk>/note/', v.ApplicationNoteView.as_view(), name='application-note'),
    path('<uuid:pk>/relaunch/', v.RelaunchView.as_view(), name='application-relaunch'),
    path('<uuid:pk>/withdraw/', v.WithdrawView.as_view(), name='application-withdraw'),
    path('<uuid:pk>/duplicate/', v.DuplicateView.as_view(), name='application-duplicate'),
    path('<uuid:pk>/confirm/', v.ExternalConfirmView.as_view(), name='application-external-confirm'),
    path('<uuid:pk>/discard/', v.ExternalDiscardView.as_view(), name='application-external-discard'),
]

interviews = [
    path('', v.InterviewsView.as_view(), name='interviews'),
    path('<uuid:pk>/', v.InterviewView.as_view(), name='interview'),
    path('<uuid:pk>/confirm/', v.InterviewConfirmView.as_view(), name='interview-confirm'),
    path('<uuid:pk>/cancel/', v.InterviewCancelView.as_view(), name='interview-cancel'),
    path('<uuid:pk>/reschedule/', v.InterviewRescheduleView.as_view(), name='interview-reschedule'),
    path('<uuid:pk>/ics/', v.InterviewICSView.as_view(), name='interview-ics'),
    path('<uuid:pk>/prep/', v.InterviewPrepView.as_view(), name='interview-prep'),
]

offers = [
    path('', v.OffersView.as_view(), name='offers'),
    path('<uuid:pk>/', v.OfferView.as_view(), name='offer'),
    path('<uuid:pk>/respond/', v.OfferRespondView.as_view(), name='offer-respond'),
]
