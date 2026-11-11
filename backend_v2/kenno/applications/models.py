"""
Candidatures, entretiens et offres d'embauche : les MÊMES objets vus par le candidat et par le recruteur.

- `status` est la lecture côté candidat (envoyée, vue, en cours d'étude, entretien, offre, embauché, non retenue,
  retirée) ; `stage` est l'étape du pipeline recruteur. Les deux évoluent ensemble (services).
- À l'envoi, le CV et la lettre sont COPIÉS : la candidature garde ce qui a été réellement envoyé, même si le
  candidat modifie ou supprime son CV ensuite.
- La frise (`ApplicationEvent`) a une visibilité par évènement : une note interne du recruteur n'est jamais
  montrée au candidat.
"""
from django.conf import settings
from django.db import models
from django.db.models import Q

from kenno.catalog.constants import ContractType
from kenno.core.models import BaseModel


class Stage(models.TextChoices):
    NEW = 'new', 'Nouvelles'
    SCREENING = 'screening', 'Présélection'
    INTERVIEW = 'interview', 'Entretiens'
    OFFER = 'offer', 'Offre'
    HIRED = 'hired', 'Embauché'
    REJECTED = 'rejected', 'Non retenu'


STAGE_ORDER = [Stage.NEW, Stage.SCREENING, Stage.INTERVIEW, Stage.OFFER, Stage.HIRED]


class ApplicationDraft(BaseModel):
    """Brouillon de candidature : un par offre, repris sur n'importe quel appareil."""
    candidate = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='drafts')
    job = models.ForeignKey('jobs.Job', on_delete=models.CASCADE, related_name='+')
    cv = models.ForeignKey('candidates.CV', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    letter = models.ForeignKey('candidates.CoverLetter', null=True, blank=True, on_delete=models.SET_NULL,
                               related_name='+')
    letter_text = models.TextField(blank=True)
    answers = models.JSONField(default=dict, blank=True)          # {question_id: réponse}
    attachments = models.ManyToManyField('core.StoredFile', blank=True, related_name='+')
    share_profile = models.BooleanField(default=True)            # le recruteur voit le profil Kenno complet
    step = models.CharField(max_length=20, blank=True)            # dernier écran du parcours (reprise)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['candidate', 'job'], name='draft_once')]


class Application(BaseModel):
    class Status(models.TextChoices):
        TO_FINALIZE = 'to_finalize', 'À finaliser'        # offre externe ouverte, pas encore confirmée
        SENT = 'sent', 'Envoyée'
        VIEWED = 'viewed', 'Vue'
        IN_REVIEW = 'in_review', 'En cours d’étude'
        INTERVIEW = 'interview', 'Entretien'
        OFFER = 'offer', 'Offre reçue'
        HIRED = 'hired', 'Embauché'
        REJECTED = 'rejected', 'Non retenue'
        WITHDRAWN = 'withdrawn', 'Retirée'

    class Kind(models.TextChoices):
        INTERNAL = 'internal', 'Candidature Kenno'
        EXTERNAL = 'external', 'Sur le site de l’entreprise'

    candidate = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='applications')
    job = models.ForeignKey('jobs.Job', on_delete=models.CASCADE, related_name='applications')
    company = models.ForeignKey('companies.Company', null=True, blank=True, on_delete=models.CASCADE,
                                related_name='applications')
    kind = models.CharField(max_length=8, choices=Kind.choices, default=Kind.INTERNAL)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.SENT, db_index=True)
    stage = models.CharField(max_length=10, choices=Stage.choices, default=Stage.NEW, db_index=True)
    furthest_stage = models.CharField(max_length=10, choices=Stage.choices, default=Stage.NEW)

    # Ce qui a été réellement envoyé (copie figée).
    cv_file = models.ForeignKey('core.StoredFile', null=True, blank=True, on_delete=models.SET_NULL,
                                related_name='+')
    cv_title = models.CharField(max_length=160, blank=True)
    letter_text = models.TextField(blank=True)
    answers = models.JSONField(default=list, blank=True)          # [{question, kind, answer}]
    share_profile = models.BooleanField(default=True)
    match_score = models.PositiveSmallIntegerField(null=True, blank=True)   # au moment de l'envoi
    source = models.CharField(max_length=30, default='kenno')    # kenno / recommandation / alerte / externe…

    submitted_at = models.DateTimeField(null=True, blank=True, db_index=True)
    viewed_at = models.DateTimeField(null=True, blank=True)
    stage_changed_at = models.DateTimeField(null=True, blank=True)
    hired_at = models.DateTimeField(null=True, blank=True)
    rejected_at = models.DateTimeField(null=True, blank=True)
    rejection_reason = models.CharField(max_length=300, blank=True)
    withdrawn_at = models.DateTimeField(null=True, blank=True)
    withdraw_reason = models.CharField(max_length=300, blank=True)
    last_relaunch_at = models.DateTimeField(null=True, blank=True)
    candidate_note = models.TextField(blank=True)                # note privée du candidat

    class Meta:
        ordering = ['-submitted_at', '-created_at']
        constraints = [
            # Une seule candidature en cours par offre (une candidature retirée n'empêche pas de repostuler).
            models.UniqueConstraint(fields=['candidate', 'job'], condition=~Q(status='withdrawn'),
                                    name='application_active_once'),
        ]
        indexes = [models.Index(fields=['company', 'stage'])]

    @property
    def is_open(self):
        return self.status not in (self.Status.HIRED, self.Status.REJECTED, self.Status.WITHDRAWN)


class ApplicationAttachment(BaseModel):
    application = models.ForeignKey(Application, on_delete=models.CASCADE, related_name='attachments')
    file = models.ForeignKey('core.StoredFile', on_delete=models.CASCADE, related_name='+')
    label = models.CharField(max_length=160, blank=True)


class ApplicationEvent(BaseModel):
    class Visibility(models.TextChoices):
        BOTH = 'both', 'Candidat et recruteur'
        CANDIDATE = 'candidate', 'Candidat'
        RECRUITER = 'recruiter', 'Recruteur'

    application = models.ForeignKey(Application, on_delete=models.CASCADE, related_name='events')
    kind = models.CharField(max_length=40)          # submitted, viewed, stage_changed, relaunched, withdrawn…
    label = models.CharField(max_length=200)
    data = models.JSONField(default=dict, blank=True)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                              related_name='+')
    visibility = models.CharField(max_length=10, choices=Visibility.choices, default=Visibility.BOTH)

    class Meta:
        ordering = ['created_at']


class Interview(BaseModel):
    class Mode(models.TextChoices):
        ONSITE = 'onsite', 'Sur place'
        VIDEO = 'video', 'Visio'
        PHONE = 'phone', 'Téléphone'

    class Status(models.TextChoices):
        SCHEDULED = 'scheduled', 'Planifié'
        CONFIRMED = 'confirmed', 'Confirmé'
        RESCHEDULE_REQUESTED = 'reschedule_requested', 'Report demandé'
        CANCELLED = 'cancelled', 'Annulé'
        DONE = 'done', 'Passé'

    application = models.ForeignKey(Application, on_delete=models.CASCADE, related_name='interviews')
    scheduled_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL,
                                     related_name='+')
    interviewers = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True, related_name='interviews_led')
    title = models.CharField(max_length=160, blank=True)
    starts_at = models.DateTimeField(db_index=True)
    duration_minutes = models.PositiveSmallIntegerField(default=45)
    mode = models.CharField(max_length=6, choices=Mode.choices, default=Mode.VIDEO)
    location = models.CharField(max_length=255, blank=True)
    video_url = models.URLField(blank=True)
    phone = models.CharField(max_length=30, blank=True)
    instructions = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.SCHEDULED, db_index=True)
    cancel_reason = models.CharField(max_length=300, blank=True)
    cancelled_by = models.CharField(max_length=10, blank=True)     # candidate / recruiter
    reschedule_note = models.TextField(blank=True)
    reschedule_slots = models.JSONField(default=list, blank=True)  # [{start, end}] proposés par le candidat
    reminder_sent_at = models.DateTimeField(null=True, blank=True)
    prep = models.JSONField(default=dict, blank=True)              # fiche de préparation (proposition IA)

    class Meta:
        ordering = ['starts_at']


class Offer(BaseModel):
    """Offre (promesse) d'embauche envoyée au candidat."""

    class Status(models.TextChoices):
        DRAFT = 'draft', 'Brouillon'
        PENDING_APPROVAL = 'pending_approval', 'En validation'
        SENT = 'sent', 'Envoyée'
        ACCEPTED = 'accepted', 'Acceptée'
        DECLINED = 'declined', 'Refusée'
        WITHDRAWN = 'withdrawn', 'Retirée'
        EXPIRED = 'expired', 'Expirée'

    application = models.ForeignKey(Application, on_delete=models.CASCADE, related_name='offers')
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name='+')
    job_title = models.CharField(max_length=200)
    contract_type = models.CharField(max_length=16, choices=ContractType.choices)
    salary = models.PositiveIntegerField(null=True, blank=True)
    salary_period = models.CharField(max_length=5, default='year')
    start_date = models.DateField(null=True, blank=True)
    deadline = models.DateField(null=True, blank=True)
    location = models.CharField(max_length=200, blank=True)
    conditions = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT, db_index=True)
    pdf = models.ForeignKey('core.StoredFile', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    sent_at = models.DateTimeField(null=True, blank=True)
    responded_at = models.DateTimeField(null=True, blank=True)
    response_note = models.TextField(blank=True)

    class Meta:
        ordering = ['-created_at']
