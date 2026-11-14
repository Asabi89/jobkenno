"""
Vues de l'espace Recruteur Web :
- Connexion (/recruteur/connexion/)
- Déconnexion (/recruteur/deconnexion/)
- Inscription en 3 étapes (/recruteur/inscription/, /responsable/, /verification/)
- Activation par code à 6 chiffres + mot de passe (/recruteur/activation/)
- Renvoi de code (/recruteur/renvoyer-code/)
- Mot de passe oublié (/recruteur/mot-de-passe-oublie/)
"""
from django.conf import settings
from django.contrib import messages
from django.contrib.auth import login as django_login, logout as django_logout
from django.db import models, transaction
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.views import View

from kenno.accounts.mfa_trust import is_mfa_trusted, mark_mfa_trusted
from kenno.accounts.models import EmailCode, LegalAcceptance, User, UserSettings
from kenno.accounts.services import (
    check_code,
    issue_code,
    request_password_reset,
    resend_verification,
    reset_password,
)
from kenno.applications.models import Application, Interview, Offer, Stage
from kenno.catalog.constants import ContractType, ExperienceLevel, WorkMode
from kenno.catalog.models import City, Skill, normalize
from kenno.companies.models import Company, Membership
from kenno.companies.services import create_company_for_owner
from kenno.core import audit, files
from kenno.jobs.models import Job, JobQuestion, JobSkill
from kenno.jobs.search import refresh_search_vectors

from rest_framework.exceptions import ValidationError as DRFValidationError

from .forms import (
    ActivateAccountForm,
    ForgotPasswordForm,
    RecruiterLoginForm,
    RecruiterMFAForm,
    RegisterStep1Form,
    RegisterStep2Form,
    RegisterStep3Form,
    ResetPasswordConfirmForm,
)


def _mask_email(email: str) -> str:
    """Masque l'adresse pour l'afficher sans la révéler entièrement (ex. jo***@gmail.com)."""
    if not email or '@' not in email:
        return email or ''
    local, domain = email.split('@', 1)
    shown = local[:2] if len(local) > 2 else local[:1]
    return f'{shown}{"*" * max(3, len(local) - len(shown))}@{domain}'


class RecruiterLoginView(View):
    template_name = 'recruit/login.html'

    def get(self, request):
        if request.user.is_authenticated and request.user.role in (User.Role.RECRUITER, User.Role.ADMIN):
            return redirect('recruit-dashboard')
        form = RecruiterLoginForm()
        return render(request, self.template_name, {'form': form})

    def post(self, request):
        form = RecruiterLoginForm(request.POST)
        if form.is_valid():
            user = form.cleaned_data['user']
            remember = bool(form.cleaned_data.get('remember_me'))
            next_url = request.GET.get('next') or request.POST.get('next') or 'recruit-dashboard'

            # Si l'appareil a déjà validé l'OTP dans les 3 derniers jours (MFA_TRUST_DAYS), connexion directe.
            if is_mfa_trusted(request, user, 'recruit'):
                django_login(request, user)
                request.session.set_expiry(14 * 24 * 3600 if remember else 0)
                messages.success(request, f"Ravi de vous revoir, {user.first_name or user.email} !")
                resp = redirect(next_url)
                return mark_mfa_trusted(resp, user, 'recruit')

            # Vérification en deux étapes : on ne connecte pas encore ; un code à usage unique
            # est envoyé par e-mail, puis validé sur l'écran suivant.
            request.session['recruit_preauth_user_id'] = str(user.id)
            request.session['recruit_remember_me'] = remember
            request.session['recruit_login_next'] = request.GET.get('next') or request.POST.get('next') or ''
            issue_code(user, EmailCode.Purpose.VERIFY)
            return redirect('recruit-login-mfa')

        return render(request, self.template_name, {'form': form})


class RecruiterMFAView(View):
    """Étape 2FA de la connexion recruteur : code à 6 chiffres envoyé par e-mail."""
    template_name = 'recruit/login_mfa.html'

    def _ctx(self, user, form=None):
        return {'form': form or RecruiterMFAForm(), 'email': _mask_email(user.email) if user else ''}

    def _user(self, request):
        user_id = request.session.get('recruit_preauth_user_id')
        return User.objects.filter(id=user_id).first() if user_id else None

    def get(self, request):
        user = self._user(request)
        if not user:
            messages.warning(request, "Veuillez vous authentifier d'abord.")
            return redirect('recruit-login')
        if request.GET.get('resend'):
            issue_code(user, EmailCode.Purpose.VERIFY)
            messages.info(request, "Un nouveau code vous a été envoyé par e-mail.")
            return redirect('recruit-login-mfa')
        return render(request, self.template_name, self._ctx(user))

    def post(self, request):
        user = self._user(request)
        if not user:
            return redirect('recruit-login')
        form = RecruiterMFAForm(request.POST)
        if not form.is_valid():
            return render(request, self.template_name, self._ctx(user, form))
        try:
            check_code(user, EmailCode.Purpose.VERIFY, form.cleaned_data['code'])
        except DRFValidationError as exc:
            detail = exc.detail.get('code') if isinstance(exc.detail, dict) else None
            messages.error(request, str(detail[0] if detail else "Code incorrect ou expiré."))
            return render(request, self.template_name, self._ctx(user, form))

        django_login(request, user)
        remember = request.session.pop('recruit_remember_me', False)
        next_url = request.session.pop('recruit_login_next', '') or 'recruit-dashboard'
        request.session.pop('recruit_preauth_user_id', None)
        request.session.set_expiry(14 * 24 * 3600 if remember else 0)
        messages.success(request, f"Ravi de vous revoir, {user.first_name or user.email} !")
        resp = redirect(next_url)
        return mark_mfa_trusted(resp, user, 'recruit')


class RecruiterLogoutView(View):
    def get(self, request):
        request.session.pop('recruit_preauth_user_id', None)
        django_logout(request)
        messages.info(request, "Vous avez été déconnecté avec succès.")
        return redirect('recruit-login')

    def post(self, request):
        request.session.pop('recruit_preauth_user_id', None)
        django_logout(request)
        return redirect('recruit-login')


class RegisterStep1View(View):
    """Étape 1 : Informations sur l'entreprise."""
    template_name = 'recruit/register_step1.html'

    def get(self, request):
        draft = request.session.get('recruit_reg_draft', {})
        form = RegisterStep1Form(initial=draft)
        return render(request, self.template_name, {'form': form, 'draft': draft})

    def post(self, request):
        form = RegisterStep1Form(request.POST)
        if form.is_valid():
            draft = request.session.get('recruit_reg_draft', {})
            draft.update(form.cleaned_data)
            request.session['recruit_reg_draft'] = draft
            return redirect('recruit-register-step2')

        posted = {k: v for k, v in request.POST.items() if k != 'csrfmiddlewaretoken'}
        draft = {**request.session.get('recruit_reg_draft', {}), **posted}
        return render(request, self.template_name, {'form': form, 'draft': draft})


class RegisterStep2View(View):
    """Étape 2 : Responsable du compte recruteur."""
    template_name = 'recruit/register_step2.html'

    def get(self, request):
        draft = request.session.get('recruit_reg_draft', {})
        if not draft.get('company_name'):
            return redirect('recruit-register')
        form = RegisterStep2Form(initial=draft)
        return render(request, self.template_name, {'form': form, 'draft': draft})

    def post(self, request):
        draft = request.session.get('recruit_reg_draft', {})
        if not draft.get('company_name'):
            return redirect('recruit-register')

        form = RegisterStep2Form(request.POST)
        if form.is_valid():
            draft.update(form.cleaned_data)
            request.session['recruit_reg_draft'] = draft
            return redirect('recruit-register-step3')

        posted = {k: v for k, v in request.POST.items() if k != 'csrfmiddlewaretoken'}
        return render(request, self.template_name, {'form': form, 'draft': {**draft, **posted}})


class RegisterStep3View(View):
    """Étape 3 : Justificatif officiel et SIRET."""
    template_name = 'recruit/register_step3.html'

    def get(self, request):
        draft = request.session.get('recruit_reg_draft', {})
        if not draft.get('company_name'):
            return redirect('recruit-register')
        if not draft.get('manager_email'):
            return redirect('recruit-register-step2')
        form = RegisterStep3Form()
        return render(request, self.template_name, {'form': form, 'draft': draft})

    def post(self, request):
        draft = request.session.get('recruit_reg_draft', {})
        if not draft.get('company_name'):
            return redirect('recruit-register')
        if not draft.get('manager_email'):
            return redirect('recruit-register-step2')

        from kenno.core.models import StoredFile
        form = RegisterStep3Form(request.POST, request.FILES)
        ok = form.is_valid()

        # Mémoriser le SIRET saisi pour le ré-afficher en cas d'erreur.
        draft['siret'] = (request.POST.get('siret') or '').strip()
        request.session['recruit_reg_draft'] = draft

        # Document : un nouvel upload (stocké immédiatement) a priorité ; sinon on réutilise celui déjà fourni.
        # Ainsi, si un AUTRE champ est invalide, le justificatif n'est pas perdu au rechargement de la page.
        stored_file = None
        uploaded_doc = request.FILES.get('document')
        if uploaded_doc and 'document' not in form.errors:
            try:
                stored_file = files.store(uploaded_doc, purpose='verification', owner=None)
                request.session['recruit_doc_id'] = str(stored_file.pk)
            except Exception as exc:
                form.add_error('document', f'Document refusé : {exc}')
        elif request.session.get('recruit_doc_id'):
            stored_file = StoredFile.objects.filter(pk=request.session['recruit_doc_id']).first()
        if stored_file is None and 'document' not in form.errors:
            form.add_error('document', 'Le document justificatif (Kbis ou équivalent) est obligatoire.')

        if form.errors or stored_file is None:
            return render(request, self.template_name, {'form': form, 'draft': draft,
                                                        'has_doc': bool(stored_file)})

        siret = form.cleaned_data['siret']
        if True:
            # Création transactionnelle dans la base de données
            try:
                with transaction.atomic():
                    # 1. Utilisateur Recruteur
                    manager_email = draft['manager_email'].strip().lower()
                    user = User.objects.create_user(
                        email=manager_email,
                        password=None,  # Déterminé lors de l'activation
                        first_name=draft.get('first_name', '').strip(),
                        last_name=draft.get('last_name', '').strip(),
                        phone=draft.get('manager_phone', '').strip(),
                        role=User.Role.RECRUITER,
                        locale=draft.get('locale', 'fr')
                    )
                    UserSettings.objects.create(user=user)

                    # 2. Acceptation légale
                    from kenno.support.services import current_version
                    for doc_name in ('conditions', 'confidentialite'):
                        LegalAcceptance.objects.create(
                            user=user,
                            document=doc_name,
                            version=current_version(doc_name),
                            ip_address=audit.client_ip(request)
                        )

                    # 3. Justificatif déjà stocké : on lui attribue le propriétaire.
                    stored_file.owner = user
                    stored_file.save(update_fields=['owner'])

                    # 4. Ville (recherche souple ou None)
                    city_name = draft.get('city_name', '').strip()
                    city = City.objects.filter(name__iexact=city_name).first() if city_name else None

                    # 5. Entreprise
                    company = create_company_for_owner(
                        owner=user,
                        name=draft['company_name'],
                        siret=siret,
                        phone=draft.get('company_phone', ''),
                        website=draft.get('website', ''),
                        size=draft.get('size', ''),
                        industry=draft.get('industry', ''),
                        city=city,
                        verification_document=stored_file,
                        attested_at=timezone.now()
                    )

                # 6. Émission du code d'activation (hors transaction atomique)
                issue_code(user, EmailCode.Purpose.VERIFY)

                # Nettoyage de la session et mémorisation de l'email pour l'activation
                request.session.pop('recruit_reg_draft', None)
                request.session.pop('recruit_doc_id', None)
                request.session['activation_email'] = user.email

                messages.success(
                    request,
                    "Votre dossier a été soumis avec succès ! Un code d'activation à 6 chiffres "
                    "a été envoyé par e-mail à votre adresse."
                )
                return redirect('recruit-activate')

            except Exception as exc:
                messages.error(request, f"Une erreur est survenue lors de l'enregistrement : {str(exc)}")
                return render(request, self.template_name, {'form': form, 'draft': draft})

        return render(request, self.template_name, {'form': form, 'draft': draft})


class ActivateAccountView(View):
    """Écran d'activation avec code 6 chiffres et choix de mot de passe."""
    template_name = 'recruit/activate.html'

    def get(self, request):
        email = request.session.get('activation_email') or request.GET.get('email', '')
        form = ActivateAccountForm(initial={'email': email})
        return render(request, self.template_name, {'form': form, 'email': email})

    def post(self, request):
        form = ActivateAccountForm(request.POST)
        if form.is_valid():
            email = form.cleaned_data['email'].strip().lower()
            code = form.cleaned_data['code']
            password = form.cleaned_data['password']

            user = User.objects.filter(email__iexact=email).first()
            if not user:
                messages.error(request, "Aucun compte correspondant à cette adresse.")
                return render(request, self.template_name, {'form': form, 'email': email})

            try:
                # Validation du code
                check_code(user, EmailCode.Purpose.VERIFY, code)
                # Définition du mot de passe
                user.set_password(password)
                user.email_verified_at = timezone.now()
                user.save(update_fields=['password', 'email_verified_at', 'updated_at'])

                # Connexion immédiate
                django_login(request, user)
                request.session.pop('activation_email', None)

                messages.success(request, "Votre compte entreprise est maintenant actif ! Bienvenue sur Kenno.")
                resp = redirect('recruit-dashboard')
                return mark_mfa_trusted(resp, user, 'recruit')

            except DRFValidationError as exc:
                detail = exc.detail.get('code') if isinstance(exc.detail, dict) else None
                msg = detail[0] if detail else "Code incorrect ou expiré."
                messages.error(request, str(msg))
                return render(request, self.template_name, {'form': form, 'email': email})
            except Exception as exc:
                messages.error(request, str(exc))
                return render(request, self.template_name, {'form': form, 'email': email})

        email = request.POST.get('email', '') or request.session.get('activation_email', '')
        return render(request, self.template_name, {'form': form, 'email': email})


class ResendCodeView(View):
    def post(self, request):
        email = (request.POST.get('email') or request.session.get('activation_email') or '').strip().lower()
        user = User.objects.filter(email__iexact=email).first()
        if user:
            try:
                resend_verification(user)
                messages.info(request, "Un nouveau code de vérification vous a été envoyé.")
            except Exception as exc:
                messages.warning(request, str(exc))
        else:
            messages.info(request, "Un nouveau code de vérification vous a été envoyé.")

        return redirect(f"{reverse('recruit-activate')}?email={email}")


class ForgotPasswordView(View):
    template_name = 'recruit/forgot_password.html'

    def get(self, request):
        form = ForgotPasswordForm()
        return render(request, self.template_name, {'form': form})

    def post(self, request):
        form = ForgotPasswordForm(request.POST)
        if form.is_valid():
            email = form.cleaned_data['email']
            request_password_reset(email)
            messages.info(
                request,
                "Si un compte existe avec cette adresse, un code de réinitialisation vous a été envoyé."
            )
            return redirect('recruit-login')
        return render(request, self.template_name, {'form': form})


class ResetPasswordConfirmView(View):
    def post(self, request):
        form = ResetPasswordConfirmForm(request.POST)
        if form.is_valid():
            try:
                reset_password(
                    email=form.cleaned_data['email'],
                    code=form.cleaned_data['code'],
                    new_password=form.cleaned_data['password'],
                    request=request
                )
                messages.success(request, "Votre mot de passe a été modifié avec succès. Vous pouvez vous connecter.")
                return redirect('recruit-login')
            except Exception as exc:
                messages.error(request, str(exc))
        return redirect('recruit-login')


class OAuthGoogleView(View):
    def get(self, request):
        messages.info(request, "La connexion Google OAuth pour les recruteurs sera bientôt disponible.")
        return redirect('recruit-login')


class OAuthMicrosoftView(View):
    def get(self, request):
        messages.info(request, "La connexion Microsoft Entra ID pour les recruteurs sera bientôt disponible.")
        return redirect('recruit-login')


class RecruiterDashboardView(View):
    """Cockpit / Tableau de bord recruteur — données réelles de l'entreprise (offres, candidatures, entretiens)."""
    template_name = 'recruit/dashboard.html'

    # Étapes du pipeline affichées sur le dashboard (ordre réel du modèle) + teinte de la pastille.
    PIPELINE_STEPS = [
        (Stage.NEW, 'Nouvelles', '#EBF2FD'),
        (Stage.SCREENING, 'Présélection', '#FFF7ED'),
        (Stage.INTERVIEW, 'Entretien', '#CCFBF1'),
        (Stage.OFFER, 'Offre', '#FFE4E6'),
        (Stage.HIRED, 'Embauché', '#EAF7EE'),
        (Stage.REJECTED, 'Non retenu', '#F3F4F6'),
    ]
    SOURCE_LABELS = {'kenno': 'Plateforme Kenno', 'recommandation': 'Recommandation & cooptation',
                     'alerte': 'Alerte emploi', 'externe': 'Site carrière entreprise'}
    SOURCE_COLORS = ['#FECE1D', '#16A34A', '#8B5CF6', '#0D9488', '#E11D48', '#64748B']

    def get(self, request):
        if not request.user.is_authenticated:
            return redirect('recruit-login')
        membership = Membership.objects.filter(user=request.user).select_related('company').first()
        company = membership.company if membership else None
        if company is None:
            return render(request, self.template_name, {'company': None})

        now = timezone.now()
        apps = Application.objects.filter(company=company)
        jobs = Job.objects.filter(company=company)
        stage_counts = {r['stage']: r['n'] for r in apps.values('stage').annotate(n=models.Count('id'))}

        active_jobs = list(
            jobs.filter(status=Job.Status.PUBLISHED)
            .annotate(applications_count=models.Count('applications', distinct=True))
            .select_related('city')
            .order_by('-published_at')[:6]
        )
        upcoming_interviews = list(
            Interview.objects.filter(application__company=company, starts_at__gte=now)
            .exclude(status=Interview.Status.CANCELLED)
            .select_related('application__candidate', 'application__job')
            .order_by('starts_at')[:6]
        )
        recent_apps = list(
            apps.select_related('candidate', 'job').order_by('-submitted_at', '-created_at')[:5]
        )

        total_apps = apps.count()
        # Origine réelle des candidatures (aucune répartition inventée).
        sources = []
        for i, row in enumerate(apps.values('source').annotate(n=models.Count('id')).order_by('-n')):
            src = row['source'] or 'kenno'
            sources.append({
                'label': self.SOURCE_LABELS.get(src, src.capitalize()),
                'n': row['n'],
                'pct': round(row['n'] * 100 / total_apps) if total_apps else 0,
                'color': self.SOURCE_COLORS[i % len(self.SOURCE_COLORS)],
            })

        # Dégradé conique du donut « origine des candidatures », construit à partir des parts réelles.
        acc, stops = 0, []
        for i, s in enumerate(sources):
            start = acc
            acc = 100 if i == len(sources) - 1 else acc + s['pct']
            stops.append(f"{s['color']} {start}% {acc}%")
        donut_gradient = f"conic-gradient({', '.join(stops)})" if stops else ''

        pipeline = [{'label': label, 'count': stage_counts.get(stage, 0), 'fill': fill}
                    for stage, label, fill in self.PIPELINE_STEPS]

        in_review = stage_counts.get(Stage.SCREENING, 0) + stage_counts.get(Stage.INTERVIEW, 0)
        kpis = {
            'active_jobs': jobs.filter(status=Job.Status.PUBLISHED).count(),
            'total_applications': total_apps,
            'new_applications': stage_counts.get(Stage.NEW, 0),
            'in_review': in_review,
            'upcoming_interviews': len(upcoming_interviews),
            'offers_pending': Offer.objects.filter(application__company=company,
                                                   status=Offer.Status.SENT).count(),
            'hires': stage_counts.get(Stage.HIRED, 0),
        }

        return render(request, self.template_name, {
            'company': company,
            'kpis': kpis,
            'active_jobs': active_jobs,
            'recent_apps': recent_apps,
            'upcoming_interviews': upcoming_interviews,
            'sources': sources,
            'donut_gradient': donut_gradient,
            'pipeline': pipeline,
            'total_apps': total_apps,
        })


# ================================================================== Offres (ATS)
class RecruiterMixin(View):
    """Résout l'entreprise du recruteur connecté ; redirige vers la connexion sinon."""

    def dispatch(self, request, *args, **kwargs):
        if not request.user.is_authenticated:
            return redirect('recruit-login')
        membership = Membership.objects.filter(user=request.user).select_related('company').first()
        if membership is None:
            messages.error(request, "Votre compte n'est rattaché à aucune entreprise.")
            return redirect('recruit-dashboard')
        self.company = membership.company
        self.membership = membership
        return super().dispatch(request, *args, **kwargs)

    def company_jobs(self):
        return Job.objects.filter(company=self.company)


def _json_list(post, name):
    """Lit un champ caché contenant du JSON (liste), produit par Alpine. Tolère les valeurs vides."""
    import json
    try:
        data = json.loads(post.get(name) or '[]')
    except (ValueError, TypeError):
        return []
    return data if isinstance(data, list) else []


def _parse_job_form(post):
    """Champs communs création/édition, nettoyés. Les listes viennent de champs cachés JSON (Alpine)."""
    strings = [str(v).strip() for v in _json_list(post, 'missions_json')]
    reqs = [str(v).strip() for v in _json_list(post, 'requirements_json')]
    skills = [str(v).strip() for v in _json_list(post, 'skills_json')]
    questions = []
    for q in _json_list(post, 'questions_json'):
        if isinstance(q, dict) and str(q.get('text', '')).strip():
            questions.append({'text': str(q['text']).strip()[:300], 'required': bool(q.get('required', True))})
    return {
        'title': (post.get('title') or '').strip()[:200],
        'summary': (post.get('summary') or '').strip()[:400],
        'description_text': (post.get('description') or '').strip(),
        'contract_type': post.get('contract_type') if post.get('contract_type') in ContractType.values else '',
        'work_mode': post.get('work_mode') if post.get('work_mode') in WorkMode.values else '',
        'experience_level': post.get('experience_level') if post.get('experience_level') in ExperienceLevel.values else '',
        'location_label': (post.get('location') or '').strip()[:200],
        'missions': [m for m in strings if m][:20],
        'requirements': [r for r in reqs if r][:20],
        'skills': [s for s in skills if s][:30],
        'questions': questions[:15],
        'publish': post.get('action') == 'publish',
    }


def _save_job_skills(job, labels):
    job.skills.all().delete()
    skills_by_key = {s.key: s for s in Skill.objects.filter(key__in=[normalize(l) for l in labels])} if labels else {}
    JobSkill.objects.bulk_create([
        JobSkill(job=job, label=lbl, skill=skills_by_key.get(normalize(lbl)), required=(i < 3))
        for i, lbl in enumerate(labels)
    ])


def _save_job_questions(job, questions):
    job.questions.all().delete()
    JobQuestion.objects.bulk_create([
        JobQuestion(job=job, label=q['text'], kind=JobQuestion.Kind.TEXT, required=q['required'], order=i)
        for i, q in enumerate(questions)
    ])


class JobListView(RecruiterMixin):
    template_name = 'recruit/jobs_list.html'

    def get(self, request):
        tab = request.GET.get('tab', 'all')
        q = (request.GET.get('q') or '').strip()
        jobs = self.company_jobs().annotate(applications_count=models.Count('applications', distinct=True))
        counts = {
            'all': jobs.count(),
            'active': jobs.filter(status=Job.Status.PUBLISHED).count(),
            'draft': jobs.filter(status=Job.Status.DRAFT).count(),
            'closed': jobs.filter(status__in=[Job.Status.CLOSED, Job.Status.ARCHIVED]).count(),
        }
        if tab == 'active':
            jobs = jobs.filter(status=Job.Status.PUBLISHED)
        elif tab == 'draft':
            jobs = jobs.filter(status=Job.Status.DRAFT)
        elif tab == 'closed':
            jobs = jobs.filter(status__in=[Job.Status.CLOSED, Job.Status.ARCHIVED])
        if q:
            jobs = jobs.filter(title__icontains=q)
        jobs = jobs.select_related('city').order_by('-created_at')
        return render(request, self.template_name, {
            'company': self.company, 'jobs': list(jobs), 'counts': counts, 'tab': tab, 'q': q,
        })


class JobFormView(RecruiterMixin):
    """Création et édition partagent le même gabarit (assistant en 5 étapes)."""
    template_name = 'recruit/job_form.html'

    def get_job(self, pk):
        return get_object_or_404(self.company_jobs(), pk=pk)

    def get(self, request, pk=None):
        job = self.get_job(pk) if pk else None
        init = {
            'title': job.title if job else '',
            'summary': job.summary if job else '',
            'contract_type': job.contract_type if job else '',
            'work_mode': job.work_mode if job else '',
            'experience_level': job.experience_level if job else '',
            'location': job.location_label if job else '',
            'description': job.description_text if job else '',
            'missions': job.missions if job else [],
            'requirements': job.requirements if job else [],
            'skills': [js.label for js in job.skills.all()] if job else [],
            'questions': [{'text': q.label, 'required': q.required} for q in job.questions.all()] if job else [],
        }
        return render(request, self.template_name, {
            'company': self.company, 'job': job, 'init': init,
            'contract_types': ContractType.choices, 'work_modes': WorkMode.choices,
            'experience_levels': ExperienceLevel.choices,
        })

    def post(self, request, pk=None):
        data = _parse_job_form(request.POST)
        if not data['title']:
            messages.error(request, 'Un intitulé de poste est obligatoire.')
            return redirect(request.path)

        want_publish = bool(data['publish'])
        company_verified = self.company.status == Company.Status.VERIFIED

        # Validation complète obligatoire uniquement pour la publication
        if want_publish:
            missing = []
            if not data['contract_type']:
                missing.append('type de contrat')
            if not data['work_mode']:
                missing.append('mode de travail')
            if not data['location_label']:
                missing.append('lieu')
            if len(data['description_text']) < 30:
                missing.append('description (30 caractères min.)')
            if not data['skills']:
                missing.append('au moins une compétence clé')
            if missing:
                messages.error(request, f"Champs obligatoires manquants pour publier : {', '.join(missing)}.")
                init = {
                    'title': data['title'], 'summary': data['summary'],
                    'contract_type': data['contract_type'], 'work_mode': data['work_mode'],
                    'experience_level': data['experience_level'], 'location': data['location_label'],
                    'description': data['description_text'], 'missions': data['missions'],
                    'requirements': data['requirements'], 'skills': data['skills'],
                    'questions': data['questions'],
                }
                job = self.get_job(pk) if pk else None
                return render(request, self.template_name, {
                    'company': self.company, 'job': job, 'init': init,
                    'contract_types': ContractType.choices, 'work_modes': WorkMode.choices,
                    'experience_levels': ExperienceLevel.choices,
                })

        job = self.get_job(pk) if pk else Job(company=self.company, created_by=request.user)
        job.title = data['title']
        job.summary = data['summary']
        job.description_text = data['description_text']
        job.contract_type = data['contract_type']
        job.work_mode = data['work_mode']
        job.experience_level = data['experience_level']
        job.location_label = data['location_label']
        job.missions = data['missions']
        job.requirements = data['requirements']
        if data['location_label'] and not job.city_id:
            job.city = City.objects.filter(name__iexact=data['location_label'].split(',')[0].strip()).first()

        actually_published = False
        if want_publish and company_verified:
            job.status = Job.Status.PUBLISHED
            job.visibility = Job.Visibility.PUBLIC
            job.apply_method = Job.ApplyMethod.INTERNAL
            if not job.published_at:
                job.published_at = timezone.now()
            actually_published = True
        elif not pk or want_publish:
            job.status = Job.Status.DRAFT

        with transaction.atomic():
            job.save()
            _save_job_skills(job, data['skills'])
            _save_job_questions(job, data['questions'])
        refresh_search_vectors([job.pk])
        if want_publish and not company_verified:
            messages.warning(
                request,
                "Votre dossier entreprise est en cours de validation : l'offre a été enregistrée en brouillon "
                "et ne pourra être publiée qu'après acceptation de votre dossier.",
            )
        else:
            messages.success(request, 'Offre publiée.' if actually_published else 'Brouillon enregistré.')
        return redirect('recruit-job-detail', pk=job.pk)


class JobDetailView(RecruiterMixin):
    template_name = 'recruit/job_detail.html'

    def get(self, request, pk):
        job = get_object_or_404(
            self.company_jobs().annotate(applications_count=models.Count('applications', distinct=True)).select_related('city'),
            pk=pk)
        counts = {r['stage']: r['n'] for r in
                  Application.objects.filter(job=job).values('stage').annotate(n=models.Count('id'))}
        stage_rows = [{'label': label, 'count': counts.get(value, 0)} for value, label in Stage.choices]
        return render(request, self.template_name, {
            'company': self.company, 'job': job, 'job_skills': list(job.skills.all()),
            'stage_rows': stage_rows,
        })


class JobStatusView(RecruiterMixin):
    """Change le statut d'une offre : publish / pause / close / draft."""
    ACTIONS = {
        'publish': Job.Status.PUBLISHED, 'pause': Job.Status.PAUSED,
        'close': Job.Status.CLOSED, 'draft': Job.Status.DRAFT,
    }

    def post(self, request, pk):
        job = get_object_or_404(self.company_jobs(), pk=pk)
        key = request.POST.get('status')
        new_status = self.ACTIONS.get(key)
        if new_status is None:
            messages.error(request, 'Action inconnue.')
            return redirect('recruit-job-detail', pk=pk)
        if new_status == Job.Status.PUBLISHED and self.company.status != Company.Status.VERIFIED:
            messages.error(
                request,
                "Votre dossier entreprise est en cours de validation : vous ne pouvez pas publier d'offre avant son acceptation.",
            )
            return redirect('recruit-job-detail', pk=pk)
        if new_status == Job.Status.PUBLISHED:
            missing = []
            if not (job.title or '').strip():
                missing.append('intitulé')
            if not job.contract_type:
                missing.append('type de contrat')
            if not job.work_mode:
                missing.append('mode de travail')
            if not (job.location_label or '').strip():
                missing.append('lieu')
            if len((job.description_text or '').strip()) < 30:
                missing.append('description (30 car. min.)')
            if not job.skills.exists():
                missing.append('au moins une compétence')
            if missing:
                messages.error(
                    request,
                    f"Impossible de publier ce brouillon, champs obligatoires manquants : {', '.join(missing)}.",
                )
                return redirect('recruit-job-edit', pk=pk)
        job.status = new_status
        if new_status == Job.Status.PUBLISHED and not job.published_at:
            job.published_at = timezone.now()
        job.save(update_fields=['status', 'published_at', 'updated_at'])
        refresh_search_vectors([job.pk])
        labels = {'publish': 'publiée', 'pause': 'mise en pause', 'close': 'clôturée', 'draft': 'repassée en brouillon'}
        messages.success(request, f'Offre {labels[key]}.')
        return redirect('recruit-job-detail', pk=pk)


class JobGenerateDescriptionView(RecruiterMixin):
    """Génère une proposition de fiche de poste (IA DeepSeek, repli règles). Renvoie du JSON pour Alpine."""

    def post(self, request, pk=None):
        from kenno.ai import tools as ai_tools
        title = (request.POST.get('title') or '').strip()
        if not title:
            return JsonResponse({'error': "Renseignez d'abord un intitulé de poste."}, status=400)
        result = ai_tools.generate_job_description(
            title=title, contract=request.POST.get('contract', ''), location=request.POST.get('location', ''),
            company=self.company, user=request.user)
        return JsonResponse(result)


# ================================================================== Pipeline (kanban)
# Colonnes du kanban : étapes réelles du modèle, dans l'ordre, + « Non retenu ».
PIPELINE_STAGES = [
    (Stage.NEW, 'Nouvelles', '#2F6FE4'),
    (Stage.SCREENING, 'Présélection', '#7C3AED'),
    (Stage.INTERVIEW, 'Entretien', '#E8A800'),
    (Stage.OFFER, 'Offre', '#16A34A'),
    (Stage.HIRED, 'Embauché', '#059669'),
    (Stage.REJECTED, 'Non retenu', '#94A3B8'),
]
_STAGE_INDEX = {value: i for i, (value, _l, _c) in enumerate(PIPELINE_STAGES)}


def _application_card(app):
    """Données d'une carte candidat (réelles : nom, e-mail, score stocké, compétences du profil si partagé)."""
    user = app.candidate
    first, last = (user.first_name or '').strip(), (user.last_name or '').strip()
    initials = ((first[:1] + last[:1]) or user.email[:1]).upper()
    skills = []
    profile = getattr(user, 'candidate', None)
    if app.share_profile and profile is not None:
        skills = [s.name for s in list(profile.skills.all())[:3]]
    return {
        'id': str(app.pk), 'name': user.full_name or user.email, 'email': user.email,
        'initials': initials, 'job_title': app.job.title, 'match_score': app.match_score,
        'skills': skills, 'stage': app.stage,
    }


def _pipeline_context(company, apps):
    grouped = {value: [] for value, _l, _c in PIPELINE_STAGES}
    for app in apps:
        if app.stage in grouped:
            grouped[app.stage].append(_application_card(app))
    columns = []
    for i, (value, label, color) in enumerate(PIPELINE_STAGES):
        columns.append({
            'key': value, 'label': label, 'color': color, 'items': grouped[value],
            'count': len(grouped[value]),
            'prev': PIPELINE_STAGES[i - 1][0] if i > 0 else None,
            'next': PIPELINE_STAGES[i + 1][0] if i < len(PIPELINE_STAGES) - 1 else None,
        })
    return columns


class PipelineView(RecruiterMixin):
    template_name = 'recruit/pipeline.html'

    def _apps(self, request):
        apps = (Application.objects.filter(company=self.company)
                .select_related('candidate', 'candidate__candidate', 'job')
                .prefetch_related('candidate__candidate__skills')
                .order_by('-submitted_at', '-created_at'))
        job = request.GET.get('job')
        if job:
            apps = apps.filter(job_id=job)
        return apps

    def get(self, request):
        columns = _pipeline_context(self.company, self._apps(request))
        jobs = list(self.company_jobs().filter(status=Job.Status.PUBLISHED).values('id', 'title'))
        return render(request, self.template_name, {
            'company': self.company, 'columns': columns, 'jobs': jobs,
            'job_filter': request.GET.get('job', ''),
        })


class ApplicationStageView(RecruiterMixin):
    """Déplace une candidature vers une étape ; renvoie le board re-rendu (HTMX) ou redirige."""

    def post(self, request, pk):
        from kenno.applications import services as app_services
        app = get_object_or_404(
            Application.objects.filter(company=self.company).select_related('candidate', 'job'), pk=pk)
        stage = request.POST.get('stage')
        if stage not in _STAGE_INDEX:
            messages.error(request, 'Étape inconnue.')
            return redirect('recruit-pipeline')
        try:
            app_services.set_stage(app, stage, actor=request.user)
        except Exception as exc:
            if request.headers.get('HX-Request'):
                return JsonResponse({'error': str(exc)}, status=400)
            messages.error(request, str(exc))
            return redirect('recruit-pipeline')
        if request.headers.get('HX-Request'):
            columns = _pipeline_context(self.company, PipelineView._apps(self, request))
            return render(request, 'recruit/_pipeline_board.html', {'columns': columns})
        messages.success(request, f'Candidat déplacé : {Stage(stage).label}.')
        nxt = request.POST.get('next', '')
        if nxt.startswith('/recruteur/'):
            return redirect(nxt)
        return redirect('recruit-pipeline')


class ApplicationDetailView(RecruiterMixin):
    """Fiche candidat : la candidature, le profil partagé et les réponses au questionnaire."""
    template_name = 'recruit/application_detail.html'

    def get(self, request, pk):
        from kenno.applications import services as app_services
        app = get_object_or_404(
            Application.objects.filter(company=self.company)
            .select_related('candidate', 'candidate__candidate', 'job', 'cv_file'), pk=pk)
        app_services.mark_viewed(app, request.user)
        profile = getattr(app.candidate, 'candidate', None)
        ctx = {
            'company': self.company, 'app': app, 'candidate': app.candidate, 'profile': profile,
            'stage_choices': Stage.choices, 'fixed_app': app, 'modes': Interview.Mode.choices,
            'contract_types': ContractType.choices,
            'upcoming_interviews': list(app.interviews.exclude(status=Interview.Status.CANCELLED)
                                        .order_by('starts_at')),
            'offers': list(app.offers.order_by('-created_at')),
        }
        if app.share_profile and profile is not None:
            ctx['experiences'] = list(profile.experiences.filter(hidden=False).order_by('-start_date')[:8])
            ctx['education'] = list(profile.education.all()[:6])
            ctx['skills'] = list(profile.skills.all()[:40])
        if app.cv_file_id:
            ctx['cv_url'] = files.signed_url(app.cv_file, request, download=False)
        return render(request, self.template_name, ctx)


# ================================================================== Entretiens
class InterviewsView(RecruiterMixin):
    template_name = 'recruit/interviews.html'
    UPCOMING = (Interview.Status.SCHEDULED, Interview.Status.CONFIRMED, Interview.Status.RESCHEDULE_REQUESTED)

    def get(self, request):
        tab = request.GET.get('tab', 'upcoming')
        base = (Interview.objects.filter(application__company=self.company)
                .select_related('application__candidate', 'application__job'))
        now = timezone.now()
        counts = {
            'upcoming': base.filter(status__in=self.UPCOMING, starts_at__gte=now).count(),
            'past': base.filter(models.Q(status=Interview.Status.DONE) | models.Q(starts_at__lt=now)).exclude(status=Interview.Status.CANCELLED).count(),
            'cancelled': base.filter(status=Interview.Status.CANCELLED).count(),
        }
        if tab == 'past':
            qs = base.filter(models.Q(status=Interview.Status.DONE) | models.Q(starts_at__lt=now)).exclude(status=Interview.Status.CANCELLED).order_by('-starts_at')
        elif tab == 'cancelled':
            qs = base.filter(status=Interview.Status.CANCELLED).order_by('-starts_at')
        else:
            qs = base.filter(status__in=self.UPCOMING, starts_at__gte=now).order_by('starts_at')
        # Candidatures ouvertes pour planifier (hors retirées / refusées / embauchées).
        open_apps = (Application.objects.filter(company=self.company)
                     .exclude(stage__in=[Stage.HIRED, Stage.REJECTED])
                     .exclude(status=Application.Status.WITHDRAWN)
                     .select_related('candidate', 'job').order_by('-submitted_at'))
        return render(request, self.template_name, {
            'company': self.company, 'interviews': list(qs), 'counts': counts, 'tab': tab,
            'open_apps': list(open_apps), 'modes': Interview.Mode.choices,
        })


class InterviewScheduleView(RecruiterMixin):
    """Planifie un entretien (depuis la page Entretiens ou la fiche candidat)."""

    def post(self, request):
        from datetime import datetime
        from django.utils.dateparse import parse_datetime
        from kenno.applications import interviews as itw
        app = get_object_or_404(
            Application.objects.filter(company=self.company).select_related('candidate', 'job'),
            pk=request.POST.get('application'))
        raw = request.POST.get('starts_at', '')
        dt = parse_datetime(raw)
        if dt is None:
            try:
                dt = datetime.fromisoformat(raw)
            except (ValueError, TypeError):
                dt = None
        if dt is None:
            messages.error(request, 'Date et heure invalides.')
            return redirect(request.POST.get('next') or 'recruit-interviews')
        if timezone.is_naive(dt):
            dt = timezone.make_aware(dt, timezone.get_current_timezone())
        mode = request.POST.get('mode') if request.POST.get('mode') in Interview.Mode.values else Interview.Mode.VIDEO
        try:
            duration = int(request.POST.get('duration') or 45)
        except ValueError:
            duration = 45
        try:
            itw.schedule(app, starts_at=dt, duration_minutes=duration, mode=mode,
                         location=request.POST.get('location', ''), video_url=request.POST.get('video_url', ''),
                         instructions=request.POST.get('instructions', ''), scheduled_by=request.user,
                         title=request.POST.get('title', ''))
        except Exception as exc:
            messages.error(request, f'Impossible de planifier : {exc}')
            return redirect(request.POST.get('next') or 'recruit-interviews')
        messages.success(request, 'Entretien planifié, le candidat est prévenu.')
        nxt = request.POST.get('next', '')
        return redirect(nxt if nxt.startswith('/recruteur/') else 'recruit-interviews')


class InterviewCancelView(RecruiterMixin):
    def post(self, request, pk):
        from kenno.applications import interviews as itw
        interview = get_object_or_404(
            Interview.objects.filter(application__company=self.company).select_related('application__candidate'),
            pk=pk)
        try:
            itw.recruiter_cancel(interview, request.POST.get('reason', ''), by_user=request.user)
            messages.success(request, 'Entretien annulé, le candidat est prévenu.')
        except Exception as exc:
            messages.error(request, str(exc))
        nxt = request.POST.get('next', '')
        return redirect(nxt if nxt.startswith('/recruteur/') else 'recruit-interviews')


# ================================================================== Propositions d'embauche & Embauches
def _open_apps_for_offer(company):
    return (Application.objects.filter(company=company)
            .exclude(status=Application.Status.WITHDRAWN)
            .exclude(stage=Stage.REJECTED)
            .select_related('candidate', 'job').order_by('-submitted_at'))


class OffersView(RecruiterMixin):
    template_name = 'recruit/offers.html'

    def get(self, request):
        tab = request.GET.get('tab', 'all')
        base = (Offer.objects.filter(application__company=self.company)
                .select_related('application__candidate', 'application__job'))
        counts = {
            'all': base.count(),
            'draft': base.filter(status=Offer.Status.DRAFT).count(),
            'sent': base.filter(status=Offer.Status.SENT).count(),
            'accepted': base.filter(status=Offer.Status.ACCEPTED).count(),
            'declined': base.filter(status__in=[Offer.Status.DECLINED, Offer.Status.WITHDRAWN,
                                                Offer.Status.EXPIRED]).count(),
        }
        if tab == 'draft':
            base = base.filter(status=Offer.Status.DRAFT)
        elif tab == 'sent':
            base = base.filter(status=Offer.Status.SENT)
        elif tab == 'accepted':
            base = base.filter(status=Offer.Status.ACCEPTED)
        elif tab == 'declined':
            base = base.filter(status__in=[Offer.Status.DECLINED, Offer.Status.WITHDRAWN, Offer.Status.EXPIRED])
        return render(request, self.template_name, {
            'company': self.company, 'offers': list(base.order_by('-created_at')), 'counts': counts, 'tab': tab,
            'open_apps': list(_open_apps_for_offer(self.company)), 'contract_types': ContractType.choices,
        })


class OfferCreateView(RecruiterMixin):
    def post(self, request):
        from datetime import date
        from django.utils.dateparse import parse_date
        from kenno.applications import interviews as itw
        app = get_object_or_404(
            Application.objects.filter(company=self.company).select_related('candidate', 'job'),
            pk=request.POST.get('application'))
        try:
            salary = int(request.POST.get('salary') or 0) or None
        except ValueError:
            salary = None
        contract = request.POST.get('contract_type')
        contract = contract if contract in ContractType.values else ''
        itw.create_offer(
            app, job_title=request.POST.get('job_title', ''), contract_type=contract, salary=salary,
            salary_period=request.POST.get('salary_period', 'year'),
            start_date=parse_date(request.POST.get('start_date', '') or ''),
            deadline=parse_date(request.POST.get('deadline', '') or ''),
            location=request.POST.get('location', ''), conditions=request.POST.get('conditions', ''),
            created_by=request.user, send=request.POST.get('action') == 'send')
        messages.success(request, 'Proposition envoyée, le candidat est prévenu.'
                         if request.POST.get('action') == 'send' else 'Brouillon de proposition enregistré.')
        nxt = request.POST.get('next', '')
        return redirect(nxt if nxt.startswith('/recruteur/') else 'recruit-offers')


class OfferSendView(RecruiterMixin):
    def post(self, request, pk):
        from kenno.applications import interviews as itw
        offer = get_object_or_404(
            Offer.objects.filter(application__company=self.company).select_related('application__candidate'), pk=pk)
        try:
            itw.send_offer(offer, by_user=request.user)
            messages.success(request, 'Proposition transmise au candidat.')
        except Exception as exc:
            messages.error(request, str(exc))
        nxt = request.POST.get('next', '')
        return redirect(nxt if nxt.startswith('/recruteur/') else 'recruit-offers')


class OfferWithdrawView(RecruiterMixin):
    def post(self, request, pk):
        from kenno.applications import interviews as itw
        offer = get_object_or_404(Offer.objects.filter(application__company=self.company), pk=pk)
        try:
            itw.withdraw_offer(offer, by_user=request.user)
            messages.success(request, 'Proposition retirée.')
        except Exception as exc:
            messages.error(request, str(exc))
        nxt = request.POST.get('next', '')
        return redirect(nxt if nxt.startswith('/recruteur/') else 'recruit-offers')


class HiresView(RecruiterMixin):
    template_name = 'recruit/hires.html'

    def get(self, request):
        hires = (Application.objects.filter(company=self.company, stage=Stage.HIRED)
                 .select_related('candidate', 'job')
                 .prefetch_related('offers').order_by('-hired_at', '-stage_changed_at'))
        rows = []
        for app in hires:
            accepted = next((o for o in app.offers.all() if o.status == Offer.Status.ACCEPTED), None)
            rows.append({'app': app, 'offer': accepted})
        return render(request, self.template_name, {
            'company': self.company, 'rows': rows, 'total': len(rows),
        })


# ================================================================== Candidats & Comparateur
class CandidatesView(RecruiterMixin):
    template_name = 'recruit/candidates.html'

    def get(self, request):
        job = request.GET.get('job', '')
        q = (request.GET.get('q') or '').strip()
        apps = (Application.objects.filter(company=self.company)
                .exclude(status=Application.Status.WITHDRAWN)
                .select_related('candidate', 'candidate__candidate', 'job')
                .prefetch_related('candidate__candidate__skills')
                .order_by('-submitted_at', '-created_at'))
        if job:
            apps = apps.filter(job_id=job)
        if q:
            apps = apps.filter(models.Q(candidate__first_name__icontains=q)
                               | models.Q(candidate__last_name__icontains=q)
                               | models.Q(candidate__email__icontains=q))
        rows = []
        for a in apps:
            card = _application_card(a)
            card['applied'] = a.submitted_at or a.created_at
            rows.append(card)
        jobs = list(self.company_jobs().filter(status=Job.Status.PUBLISHED).values('id', 'title'))
        return render(request, self.template_name, {
            'company': self.company, 'rows': rows, 'jobs': jobs, 'job_filter': job, 'q': q,
            'total': len(rows),
        })


class CompareView(RecruiterMixin):
    template_name = 'recruit/compare.html'

    def get(self, request):
        ids = [i for i in (request.GET.get('ids') or '').split(',') if i][:3]
        apps = list(Application.objects.filter(company=self.company, pk__in=ids)
                    .select_related('candidate', 'candidate__candidate', 'job')
                    .prefetch_related('candidate__candidate__skills'))
        cols = []
        for a in apps:
            card = _application_card(a)
            profile = getattr(a.candidate, 'candidate', None)
            card['applied'] = a.submitted_at or a.created_at
            card['stage_label'] = Stage(a.stage).label
            card['phone'] = a.candidate.phone
            card['headline'] = profile.headline if (profile and a.share_profile) else ''
            card['job_id'] = str(a.job_id)
            cols.append(card)
        # Candidats disponibles pour choisir (si moins de 2 sélectionnés).
        pick = []
        if len(cols) < 2:
            for a in (Application.objects.filter(company=self.company)
                      .exclude(status=Application.Status.WITHDRAWN)
                      .select_related('candidate', 'job').order_by('-submitted_at')[:50]):
                pick.append({'id': str(a.pk), 'name': a.candidate.full_name or a.candidate.email,
                             'job_title': a.job.title})
        return render(request, self.template_name, {
            'company': self.company, 'cols': cols, 'pick': pick, 'ids': ','.join(ids),
        })


# ================================================================== Vivier de talents
class TalentPoolView(RecruiterMixin):
    template_name = 'recruit/talent_pool.html'

    def get(self, request):
        from kenno.companies.models import TalentPoolEntry
        q = (request.GET.get('q') or '').strip()
        entries = TalentPoolEntry.objects.filter(company=self.company)
        if q:
            entries = entries.filter(models.Q(full_name__icontains=q) | models.Q(email__icontains=q)
                                     | models.Q(headline__icontains=q))
        return render(request, self.template_name, {
            'company': self.company, 'entries': list(entries), 'q': q,
            'total': TalentPoolEntry.objects.filter(company=self.company).count(),
        })


class TalentPoolAddView(RecruiterMixin):
    def post(self, request):
        from kenno.companies.models import TalentPoolEntry
        name = (request.POST.get('full_name') or '').strip()
        if not name:
            messages.error(request, 'Le nom est obligatoire.')
            return redirect('recruit-talent-pool')
        skills = [s.strip() for s in (request.POST.get('skills') or '').split(',') if s.strip()][:30]
        email = (request.POST.get('email') or '').strip()
        try:
            TalentPoolEntry.objects.create(
                company=self.company, full_name=name[:160], email=email[:254],
                headline=(request.POST.get('headline') or '')[:200],
                location=(request.POST.get('location') or '')[:160], skills=skills,
                notes=(request.POST.get('notes') or ''), source=TalentPoolEntry.Source.MANUAL,
                added_by=request.user)
            messages.success(request, 'Profil ajouté au vivier.')
        except Exception:
            messages.error(request, 'Ce candidat est déjà dans votre vivier (même e-mail).')
        return redirect('recruit-talent-pool')


class TalentPoolImportView(RecruiterMixin):
    """Import CSV : colonnes name,email,headline,location,skills (skills séparées par ;)."""

    def post(self, request):
        import csv
        import io
        from kenno.companies.models import TalentPoolEntry
        upload = request.FILES.get('file')
        raw = request.POST.get('csv', '')
        if upload:
            raw = upload.read().decode('utf-8-sig', errors='replace')
        if not raw.strip():
            messages.error(request, 'Aucune donnée CSV reçue.')
            return redirect('recruit-talent-pool')
        reader = csv.DictReader(io.StringIO(raw))
        created, skipped = 0, 0
        existing = set(TalentPoolEntry.objects.filter(company=self.company)
                       .exclude(email='').values_list('email', flat=True))
        existing = {e.lower() for e in existing}
        to_create = []
        for row in reader:
            low = {(k or '').strip().lower(): (v or '').strip() for k, v in row.items()}
            name = low.get('name') or low.get('nom') or low.get('full_name') or ''
            if not name:
                skipped += 1
                continue
            email = (low.get('email') or low.get('e-mail') or '')[:254]
            if email and email.lower() in existing:
                skipped += 1
                continue
            if email:
                existing.add(email.lower())
            skills_raw = low.get('skills') or low.get('competences') or low.get('compétences') or ''
            skills = [s.strip() for s in skills_raw.replace(';', ',').split(',') if s.strip()][:30]
            to_create.append(TalentPoolEntry(
                company=self.company, full_name=name[:160], email=email,
                headline=(low.get('headline') or low.get('titre') or '')[:200],
                location=(low.get('location') or low.get('ville') or '')[:160], skills=skills,
                source=TalentPoolEntry.Source.CSV, added_by=request.user))
            created += 1
        if to_create:
            TalentPoolEntry.objects.bulk_create(to_create, ignore_conflicts=True)
        messages.success(request, f'{created} profil(s) importé(s)' + (f', {skipped} ignoré(s).' if skipped else '.'))
        return redirect('recruit-talent-pool')


class TalentPoolDeleteView(RecruiterMixin):
    def post(self, request, pk):
        from kenno.companies.models import TalentPoolEntry
        TalentPoolEntry.objects.filter(company=self.company, pk=pk).delete()
        messages.success(request, 'Profil retiré du vivier.')
        return redirect('recruit-talent-pool')


# ================================================================== Messagerie recruteur
class MessagesView(RecruiterMixin):
    template_name = 'recruit/messages.html'

    def get(self, request):
        from django.urls import reverse
        from kenno.messaging import services as messaging
        from kenno.messaging.models import Conversation, Side
        # Ouvrir (ou créer) la conversation d'une candidature puis la sélectionner.
        app_id = request.GET.get('app')
        if app_id:
            app = get_object_or_404(
                Application.objects.filter(company=self.company).select_related('candidate', 'job', 'company'),
                pk=app_id)
            conv = messaging.conversation_for_application(app)
            return redirect(f"{reverse('recruit-messages')}?c={conv.pk}")

        convs = list(Conversation.objects.filter(company=self.company, recruiter_archived=False)
                     .select_related('candidate', 'job').order_by('-last_message_at'))
        conv_rows = [{'c': c, 'unread': messaging.is_unread_for(c, Side.RECRUITER)} for c in convs]

        active, msgs = None, []
        cid = request.GET.get('c')
        if cid:
            active = (Conversation.objects.filter(company=self.company, pk=cid)
                      .select_related('candidate', 'candidate__candidate', 'job').first())
        elif convs:
            active = convs[0]
        if active is not None:
            msgs = list(active.messages.select_related('author', 'attachment').order_by('created_at'))
            messaging.mark_read(active, Side.RECRUITER)
        app_link = active.application_id if active is not None else None
        return render(request, self.template_name, {
            'company': self.company, 'conversations': conv_rows, 'active': active, 'msgs': msgs,
            'app_link': app_link,
        })


class MessageSendView(RecruiterMixin):
    def post(self, request, pk):
        from django.urls import reverse
        from kenno.messaging import services as messaging
        from kenno.messaging.models import Conversation, Side
        conv = get_object_or_404(Conversation.objects.filter(company=self.company)
                                 .select_related('candidate', 'company'), pk=pk)
        body = (request.POST.get('body') or '').strip()
        if body:
            try:
                messaging.post(conv, Side.RECRUITER, body[:5000], author=request.user)
            except Exception as exc:
                messages.error(request, str(exc))
        return redirect(f"{reverse('recruit-messages')}?c={conv.pk}")


class MessageArchiveView(RecruiterMixin):
    def post(self, request, pk):
        from kenno.messaging.models import Conversation
        conv = get_object_or_404(Conversation.objects.filter(company=self.company), pk=pk)
        conv.recruiter_archived = True
        conv.save(update_fields=['recruiter_archived', 'updated_at'])
        messages.success(request, 'Conversation archivée.')
        return redirect('recruit-messages')


# ================================================================== Entreprise & Page carrière
import re as _re


def _img(stored, request):
    return files.signed_url(stored, request, download=False) if stored else None


class CompanyProfileView(RecruiterMixin):
    template_name = 'recruit/company.html'

    def get(self, request):
        co = self.company
        return render(request, self.template_name, {
            'company': co, 'sizes': Company.Size.choices,
            'logo_url': _img(co.logo, request), 'cover_url': _img(co.cover or co.career_banner, request),
        })

    def post(self, request):
        co = self.company
        co.name = (request.POST.get('name') or co.name).strip()[:160]
        website = (request.POST.get('website') or '').strip()[:200]
        if website and not website.startswith(('http://', 'https://')):
            website = f'https://{website}'
        co.website = website
        co.industry = (request.POST.get('industry') or '').strip()[:120]
        size = request.POST.get('size')
        co.size = size if size in Company.Size.values else co.size
        co.address = (request.POST.get('address') or '').strip()[:255]
        co.phone = (request.POST.get('phone') or '').strip()[:30]
        co.description = (request.POST.get('description') or '').strip()
        try:
            if request.FILES.get('logo'):
                co.logo = files.store(request.FILES['logo'], 'logo', owner=request.user)
            if request.FILES.get('cover'):
                co.cover = files.store(request.FILES['cover'], 'banner', owner=request.user)
                if not co.career_banner_id:
                    co.career_banner = co.cover
        except DRFValidationError as exc:
            detail = exc.detail.get('file') if isinstance(exc.detail, dict) else None
            msg = detail[0] if detail else str(exc)
            messages.error(request, f'Image refusée : {msg}')
            return redirect('recruit-company')
        except Exception as exc:
            messages.error(request, f'Image refusée : {exc}')
            return redirect('recruit-company')
        co.save()
        messages.success(request, 'Profil entreprise mis à jour.')
        return redirect('recruit-company')


class CareerPageView(RecruiterMixin):
    template_name = 'recruit/career_page.html'

    def get(self, request):
        co = self.company
        published_jobs = list(
            self.company_jobs().filter(status=Job.Status.PUBLISHED).select_related('city').order_by('-published_at', '-created_at')[:10]
        )
        return render(request, self.template_name, {
            'company': co, 'logo_url': _img(co.logo, request),
            'banner_url': _img(co.career_banner or co.cover, request),
            'published_jobs': published_jobs,
            'frontend_url': (getattr(settings, 'FRONTEND_URL', '') or 'http://localhost:8081').rstrip('/'),
        })

    def post(self, request):
        co = self.company
        co.career_heading = (request.POST.get('career_heading') or '').strip()[:200]
        co.career_intro = (request.POST.get('career_intro') or '').strip()
        color = (request.POST.get('career_color') or '').strip()
        if _re.fullmatch(r'#[0-9A-Fa-f]{6}', color):
            co.career_color = color
        try:
            if request.FILES.get('banner'):
                co.career_banner = files.store(request.FILES['banner'], 'banner', owner=request.user)
                if not co.cover_id:
                    co.cover = co.career_banner
        except DRFValidationError as exc:
            detail = exc.detail.get('file') if isinstance(exc.detail, dict) else None
            msg = detail[0] if detail else str(exc)
            messages.error(request, f'Image refusée : {msg}')
            return redirect('recruit-career')
        except Exception as exc:
            messages.error(request, f'Image refusée : {exc}')
            return redirect('recruit-career')
        co.save()
        messages.success(request, 'Page carrière mise à jour.')
        return redirect('recruit-career')


# ================================================================== Équipe & Réglages
MANAGE_ROLES = ('owner', 'admin')


def _can_manage(membership):
    return membership is not None and membership.role in MANAGE_ROLES


class TeamView(RecruiterMixin):
    template_name = 'recruit/team.html'

    def get(self, request):
        from kenno.companies.models import Invitation, Membership
        members = list(Membership.objects.filter(company=self.company, status=Membership.Status.ACTIVE)
                       .select_related('user').order_by('role', 'created_at'))
        invites = list(Invitation.objects.filter(company=self.company, status=Invitation.Status.PENDING)
                       .order_by('-created_at'))
        return render(request, self.template_name, {
            'company': self.company, 'members': members, 'invites': invites,
            'can_manage': _can_manage(self.membership), 'roles': Membership.Role.choices,
            'me_id': request.user.pk,
        })


class TeamInviteView(RecruiterMixin):
    def post(self, request):
        import hashlib
        import secrets
        from datetime import timedelta
        from django.urls import reverse
        from kenno.companies.models import Invitation, Membership
        from kenno.core import mail
        if not _can_manage(self.membership):
            messages.error(request, 'Seuls les administrateurs peuvent inviter.')
            return redirect('recruit-team')
        email = (request.POST.get('email') or '').strip().lower()
        role = request.POST.get('role')
        role = role if role in Membership.Role.values else Membership.Role.RECRUITER
        if not email:
            messages.error(request, 'Indiquez une adresse e-mail.')
            return redirect('recruit-team')
        if Membership.objects.filter(company=self.company, user__email__iexact=email,
                                     status=Membership.Status.ACTIVE).exists():
            messages.error(request, 'Cette personne fait déjà partie de l’équipe.')
            return redirect('recruit-team')
        Invitation.objects.filter(company=self.company, email__iexact=email,
                                  status=Invitation.Status.PENDING).update(status=Invitation.Status.REVOKED)
        token = secrets.token_urlsafe(32)
        inv = Invitation.objects.create(
            company=self.company, email=email, role=role,
            token_hash=hashlib.sha256(token.encode()).hexdigest(), invited_by=request.user,
            expires_at=timezone.now() + timedelta(days=7), last_sent_at=timezone.now())
        invite_url = request.build_absolute_uri(reverse('recruit-join', args=[token]))
        try:
            mail.send('team_invitation', email, f'Invitation à rejoindre {self.company.name} sur Kenno', {
                'organization_name': self.company.name, 'inviter_name': request.user.full_name or request.user.email,
                'invite_url': invite_url})
        except Exception:
            pass
        messages.success(request, f'Invitation envoyée à {email}.')
        return redirect('recruit-team')


class TeamMemberView(RecruiterMixin):
    """Changer le rôle ou retirer un membre."""
    def post(self, request, pk):
        from kenno.companies.models import Membership
        if not _can_manage(self.membership):
            messages.error(request, 'Action réservée aux administrateurs.')
            return redirect('recruit-team')
        m = get_object_or_404(Membership.objects.filter(company=self.company), pk=pk)
        action = request.POST.get('action')
        if m.role == Membership.Role.OWNER:
            messages.error(request, 'Le propriétaire ne peut pas être modifié ici.')
            return redirect('recruit-team')
        if action == 'remove':
            m.status = Membership.Status.DISABLED
            m.save(update_fields=['status', 'updated_at'])
            messages.success(request, 'Membre retiré de l’équipe.')
        elif action == 'role':
            role = request.POST.get('role')
            if role in Membership.Role.values and role != Membership.Role.OWNER:
                m.role = role
                m.save(update_fields=['role', 'updated_at'])
                messages.success(request, 'Rôle mis à jour.')
        return redirect('recruit-team')


class TeamInviteCancelView(RecruiterMixin):
    def post(self, request, pk):
        from kenno.companies.models import Invitation
        if not _can_manage(self.membership):
            return redirect('recruit-team')
        Invitation.objects.filter(company=self.company, pk=pk, status=Invitation.Status.PENDING).update(
            status=Invitation.Status.REVOKED)
        messages.success(request, 'Invitation révoquée.')
        return redirect('recruit-team')


class TeamJoinView(View):
    """
    Accepte une invitation d'équipe. Le jeton brut n'est jamais stocké (seul le hash l'est).
    - connecté : rattache le compte à l'entreprise.
    - sans compte : crée le compte recruteur (e-mail de l'invitation, déjà vérifié) puis rattache.
    """

    def _invite(self, token):
        import hashlib
        from kenno.companies.models import Invitation
        return Invitation.objects.filter(token_hash=hashlib.sha256(token.encode()).hexdigest(),
                                         status=Invitation.Status.PENDING).select_related('company').first()

    def _accept_as(self, request, inv, user):
        from kenno.companies.models import Membership
        if Membership.objects.filter(user=user, status=Membership.Status.ACTIVE).exists():
            messages.error(request, 'Ce compte appartient déjà à une entreprise active.')
            return redirect('recruit-dashboard')
        Membership.objects.create(company=inv.company, user=user, role=inv.role,
                                  status=Membership.Status.ACTIVE)
        inv.status, inv.accepted_at, inv.accepted_by = inv.Status.ACCEPTED, timezone.now(), user
        inv.save(update_fields=['status', 'accepted_at', 'accepted_by', 'updated_at'])
        messages.success(request, f'Vous avez rejoint {inv.company.name}.')

    def get(self, request, token):
        inv = self._invite(token)
        if inv is None or inv.expires_at < timezone.now():
            messages.error(request, 'Cette invitation est invalide ou expirée.')
            return redirect('recruit-login')
        if request.user.is_authenticated:
            resp = self._accept_as(request, inv, request.user)
            return resp or redirect('recruit-dashboard')
        # Sans compte : proposer inscription ou connexion.
        existing = User.objects.filter(email__iexact=inv.email).exists()
        return render(request, 'recruit/join.html', {'inv': inv, 'token': token, 'existing': existing})

    def post(self, request, token):
        inv = self._invite(token)
        if inv is None or inv.expires_at < timezone.now():
            messages.error(request, 'Cette invitation est invalide ou expirée.')
            return redirect('recruit-login')
        if request.user.is_authenticated:
            resp = self._accept_as(request, inv, request.user)
            return resp or redirect('recruit-dashboard')
        first = (request.POST.get('first_name') or '').strip()
        last = (request.POST.get('last_name') or '').strip()
        password = request.POST.get('password') or ''
        if len(password) < 8:
            messages.error(request, 'Le mot de passe doit comporter au moins 8 caractères.')
            return render(request, 'recruit/join.html', {'inv': inv, 'token': token, 'existing': False,
                                                         'first_name': first, 'last_name': last})
        if User.objects.filter(email__iexact=inv.email).exists():
            messages.info(request, 'Un compte existe déjà avec cette adresse : connectez-vous pour rejoindre l’équipe.')
            return redirect('recruit-login')
        with transaction.atomic():
            user = User.objects.create_user(email=inv.email, password=password, first_name=first, last_name=last,
                                             role=User.Role.RECRUITER)
            user.status, user.email_verified_at = User.Status.ACTIVE, timezone.now()
            user.save(update_fields=['status', 'email_verified_at'])
            UserSettings.objects.get_or_create(user=user)
            self._accept_as(request, inv, user)
        django_login(request, user, backend='django.contrib.auth.backends.ModelBackend')
        return redirect('recruit-dashboard')


class SettingsView(RecruiterMixin):
    template_name = 'recruit/settings.html'

    def _settings(self):
        from kenno.companies.models import RecruiterSettings
        obj, _ = RecruiterSettings.objects.get_or_create(company=self.company)
        return obj

    def get(self, request):
        return render(request, self.template_name, {'company': self.company, 'ats': self._settings(),
                                                    'can_manage': _can_manage(self.membership)})

    def post(self, request):
        if not _can_manage(self.membership):
            messages.error(request, 'Réglages réservés aux administrateurs.')
            return redirect('recruit-settings')
        s = self._settings()
        s.auto_reply_enabled = request.POST.get('auto_reply_enabled') == 'on'
        s.interview_reminders_enabled = request.POST.get('interview_reminders_enabled') == 'on'
        tpl = (request.POST.get('auto_reply_template') or '').strip()
        if tpl:
            s.auto_reply_template = tpl
        try:
            days = int(request.POST.get('stale_application_days') or 7)
            s.stale_application_days = max(1, min(90, days))
        except ValueError:
            pass
        s.save()
        messages.success(request, 'Réglages enregistrés.')
        return redirect('recruit-settings')


# ================================================================== Analytics
class AnalyticsView(RecruiterMixin):
    template_name = 'recruit/analytics.html'

    FUNNEL = [(Stage.NEW, 'Nouvelles', '#2F6FE4'), (Stage.SCREENING, 'Présélection', '#7C3AED'),
              (Stage.INTERVIEW, 'Entretien', '#0D9488'), (Stage.OFFER, 'Offre', '#E8A800'),
              (Stage.HIRED, 'Embauché', '#16A34A')]
    SRC_LABELS = {'kenno': 'Plateforme Kenno', 'recommandation': 'Recommandation', 'alerte': 'Alerte emploi',
                  'externe': 'Site carrière'}
    SRC_COLORS = ['#FECE1D', '#16A34A', '#8B5CF6', '#0D9488', '#E11D48', '#64748B']

    def get(self, request):
        from datetime import timedelta
        from kenno.applications.models import STAGE_ORDER
        now = timezone.now()
        apps = Application.objects.filter(company=self.company).exclude(status=Application.Status.WITHDRAWN)
        total = apps.count()
        stage_counts = {r['stage']: r['n'] for r in apps.values('stage').annotate(n=models.Count('id'))}

        # Entonnoir : combien de candidats ont atteint AU MOINS chaque étape (furthest_stage).
        order_idx = {s: i for i, s in enumerate(STAGE_ORDER)}
        reached = [0] * len(self.FUNNEL)
        for a in apps.only('furthest_stage', 'stage'):
            fi = order_idx.get(a.furthest_stage, order_idx.get(a.stage, 0))
            for i in range(min(fi, len(self.FUNNEL) - 1) + 1):
                reached[i] += 1
        funnel = []
        for i, (stage, label, color) in enumerate(self.FUNNEL):
            n = reached[i]
            funnel.append({'label': label, 'count': n, 'color': color,
                           'pct': round(n * 100 / total) if total else 0,
                           'conv': round(n * 100 / reached[i - 1]) if i > 0 and reached[i - 1] else None})

        hired = stage_counts.get(Stage.HIRED, 0)
        hire_rate = round(hired * 100 / total) if total else 0

        # Candidatures par semaine (8 dernières semaines, du lundi).
        monday = (now - timedelta(days=now.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
        weekly = []
        for i in range(7, -1, -1):
            ws = monday - timedelta(weeks=i)
            we = ws + timedelta(weeks=1)
            weekly.append({'label': ws.strftime('%d/%m'),
                           'count': apps.filter(created_at__gte=ws, created_at__lt=we).count()})
        week_max = max((w['count'] for w in weekly), default=0) or 1

        # Origine des candidatures (réelle) + dégradé conique.
        sources, acc, stops = [], 0, []
        src_rows = list(apps.values('source').annotate(n=models.Count('id')).order_by('-n'))
        for i, row in enumerate(src_rows):
            src = row['source'] or 'kenno'
            pct = round(row['n'] * 100 / total) if total else 0
            color = self.SRC_COLORS[i % len(self.SRC_COLORS)]
            sources.append({'label': self.SRC_LABELS.get(src, src.capitalize()), 'n': row['n'], 'pct': pct,
                            'color': color})
        for i, s in enumerate(sources):
            start = acc
            acc = 100 if i == len(sources) - 1 else acc + s['pct']
            stops.append(f"{s['color']} {start}% {acc}%")
        donut_gradient = f"conic-gradient({', '.join(stops)})" if stops else ''

        # Par offre : candidatures + embauches (top 8 offres).
        jobs = list(Job.objects.filter(company=self.company)
                    .annotate(apps_count=models.Count('applications', distinct=True),
                              hired_count=models.Count('applications',
                                                       filter=models.Q(applications__stage=Stage.HIRED),
                                                       distinct=True))
                    .filter(apps_count__gt=0).order_by('-apps_count')[:8])
        job_max = max((j.apps_count for j in jobs), default=0) or 1
        per_job = [{'title': j.title, 'apps': j.apps_count, 'hired': j.hired_count,
                    'pct': round(j.apps_count * 100 / job_max)} for j in jobs]

        # Délai moyen d'embauche (jours) sur les candidatures embauchées.
        hired_apps = list(apps.filter(stage=Stage.HIRED, hired_at__isnull=False, submitted_at__isnull=False)
                          .values_list('submitted_at', 'hired_at'))
        avg_days = round(sum((h - s).days for s, h in hired_apps) / len(hired_apps)) if hired_apps else None

        return render(request, self.template_name, {
            'company': self.company, 'total': total, 'hired': hired, 'hire_rate': hire_rate,
            'active_jobs': Job.objects.filter(company=self.company, status=Job.Status.PUBLISHED).count(),
            'avg_days': avg_days, 'funnel': funnel, 'weekly': weekly, 'week_max': week_max,
            'sources': sources, 'donut_gradient': donut_gradient, 'per_job': per_job,
        })
