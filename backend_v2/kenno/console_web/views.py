"""
Vues pour la console d'administration Kenno :
- Connexion (/console/connexion/)
- Vérification MFA TOTP (/console/mfa/)
- Déconnexion (/console/deconnexion/)
- Accueil console (/console/)
"""
import base64
import hashlib
import hmac
import struct
import time

from django.conf import settings
from django.contrib import messages
from django.contrib.auth import login as django_login, logout as django_logout
from django.shortcuts import redirect, render
from django.views import View
from rest_framework.exceptions import ValidationError

from kenno.accounts.mfa_trust import is_mfa_trusted, mark_mfa_trusted
from kenno.accounts.models import EmailCode, User
from kenno.accounts.services import check_code, issue_code
from .forms import (
    AdminLoginForm,
    AdminMFAForm,
    ConsoleUserCreateForm,
    ConsoleUserEditForm,
    ConsoleUserPasswordForm,
)


def _mask_email(email: str) -> str:
    """Masque l'adresse pour l'afficher sans la révéler entièrement (ex. jo***@gmail.com)."""
    if not email or '@' not in email:
        return email or ''
    local, domain = email.split('@', 1)
    shown = local[:2] if len(local) > 2 else local[:1]
    return f'{shown}{"*" * max(3, len(local) - len(shown))}@{domain}'


def _uses_totp(user) -> bool:
    """Vrai si le compte a une vraie clé TOTP (app d'authentification) ; sinon on passe par l'OTP e-mail."""
    return bool(user and user.mfa_enabled and user.mfa_secret)


def verify_totp(secret: str, code: str, window: int = 1) -> bool:
    """Vérifie un code TOTP RFC 6238 avec fenêtre temporelle de 30 secondes."""
    if not secret or not code:
        return False
    try:
        clean_secret = secret.upper().replace(' ', '')
        # Compléter avec des '=' si nécessaire pour le décodage Base32
        missing_padding = len(clean_secret) % 8
        if missing_padding != 0:
            clean_secret += '=' * (8 - missing_padding)
        key = base64.b32decode(clean_secret, casefold=True)
        current_time = int(time.time() // 30)
        for offset in range(-window, window + 1):
            counter = struct.pack('>Q', current_time + offset)
            h = hmac.new(key, counter, hashlib.sha1).digest()
            o = h[19] & 0x0f
            token = (struct.unpack('>I', h[o:o+4])[0] & 0x7fffffff) % 1000000
            if f'{token:06d}' == code.strip():
                return True
    except Exception:
        return False
    return False


class AdminLoginView(View):
    template_name = 'console/login.html'

    def get(self, request):
        if request.user.is_authenticated and (request.user.role == User.Role.ADMIN or request.user.is_staff):
            return redirect('console-home')
        form = AdminLoginForm()
        return render(request, self.template_name, {'form': form})

    def post(self, request):
        form = AdminLoginForm(request.POST)
        if form.is_valid():
            user = form.cleaned_data['user']
            remember_me = form.cleaned_data.get('remember_me', False)

            # Si l'appareil a déjà validé l'OTP dans les 3 derniers jours (MFA_TRUST_DAYS), connexion directe.
            if is_mfa_trusted(request, user, 'console'):
                django_login(request, user)
                request.session.set_expiry(14 * 24 * 3600 if remember_me else 0)
                messages.success(request, f"Connexion réussie. Bienvenue sur la console, {user.first_name or user.email}.")
                resp = redirect('console-home')
                return mark_mfa_trusted(resp, user, 'console')

            # Stockage de l'identifiant pour l'étape MFA
            request.session['console_preauth_user_id'] = str(user.id)
            request.session['console_remember_me'] = remember_me

            # 2FA : TOTP si une clé d'app est configurée, sinon on envoie un code à usage unique par e-mail.
            if not _uses_totp(user):
                issue_code(user, EmailCode.Purpose.VERIFY)

            return redirect('console-mfa')

        return render(request, self.template_name, {'form': form})


class AdminMFAView(View):
    template_name = 'console/mfa.html'

    def _ctx(self, user, form=None):
        via_email = not _uses_totp(user)
        return {'form': form or AdminMFAForm(), 'via_email': via_email,
                'email': _mask_email(user.email) if (via_email and user) else ''}

    def get(self, request):
        user_id = request.session.get('console_preauth_user_id')
        if not user_id:
            messages.warning(request, "Veuillez vous authentifier d'abord.")
            return redirect('console-login')
        user = User.objects.filter(id=user_id).first()
        if not user:
            return redirect('console-login')

        # Renvoyer un nouveau code par e-mail (lien « renvoyer le code »).
        if request.GET.get('resend') and not _uses_totp(user):
            issue_code(user, EmailCode.Purpose.VERIFY)
            messages.info(request, "Un nouveau code vous a été envoyé par e-mail.")
            return redirect('console-mfa')

        return render(request, self.template_name, self._ctx(user))

    def post(self, request):
        user_id = request.session.get('console_preauth_user_id')
        if not user_id:
            return redirect('console-login')

        user = User.objects.filter(id=user_id).first()
        if not user:
            return redirect('console-login')

        form = AdminMFAForm(request.POST)
        if not form.is_valid():
            return render(request, self.template_name, self._ctx(user, form))

        code = form.cleaned_data['code']

        if _uses_totp(user):
            # Compte avec application d'authentification : vérification TOTP (RFC 6238).
            if not verify_totp(user.mfa_secret, code):
                messages.error(request, "Code incorrect ou expiré. Réessayez avec le code actuel de votre application.")
                return render(request, self.template_name, self._ctx(user, form))
        else:
            # Code à usage unique envoyé par e-mail (issue_code / check_code, hors transaction).
            try:
                check_code(user, EmailCode.Purpose.VERIFY, code)
            except ValidationError as exc:
                detail = exc.detail.get('code') if isinstance(exc.detail, dict) else None
                msg = detail[0] if detail else "Code incorrect ou expiré."
                messages.error(request, str(msg))
                return render(request, self.template_name, self._ctx(user, form))

        django_login(request, user)
        remember_me = request.session.pop('console_remember_me', False)
        request.session.pop('console_preauth_user_id', None)
        request.session.set_expiry(14 * 24 * 3600 if remember_me else 0)

        messages.success(request, f"Connexion réussie. Bienvenue sur la console, {user.first_name or user.email}.")
        resp = redirect('console-home')
        return mark_mfa_trusted(resp, user, 'console')


class AdminLogoutView(View):
    def get(self, request):
        request.session.pop('console_preauth_user_id', None)
        django_logout(request)
        messages.info(request, "Vous avez été déconnecté de la console.")
        return redirect('console-login')

    def post(self, request):
        return self.get(request)


class AdminMixin(View):
    """Réserve l'accès aux admins (ou staff). Redirige vers la connexion console sinon."""

    def dispatch(self, request, *args, **kwargs):
        if not request.user.is_authenticated or (request.user.role != User.Role.ADMIN and not request.user.is_staff):
            return redirect('console-login')
        return super().dispatch(request, *args, **kwargs)


class ConsoleHomeView(AdminMixin):
    """Tableau de bord de surveillance & validation admin — métriques réelles de la plateforme."""
    template_name = 'console/home.html'

    def get(self, request):
        from django.db.models import Count
        from kenno.applications.models import Application
        from kenno.companies.models import Company
        from kenno.jobs.models import Job, JobReport

        pending_status = [Company.Status.PENDING, Company.Status.CHANGES_REQUESTED]
        open_reports = JobReport.objects.filter(status=JobReport.Status.OPEN).count()
        try:
            from kenno.messaging.models import ConversationReport
            open_reports += ConversationReport.objects.filter(status=ConversationReport.Status.OPEN).count()
        except Exception:
            pass

        stats = {
            'companies_total': Company.objects.count(),
            'companies_pending': Company.objects.filter(status__in=pending_status).count(),
            'companies_verified': Company.objects.filter(status=Company.Status.VERIFIED).count(),
            'jobs_total': Job.objects.filter(company__isnull=False).count(),
            'jobs_published': Job.objects.filter(status=Job.Status.PUBLISHED).count(),
            'jobs_pending': Job.objects.filter(status=Job.Status.PENDING_REVIEW).count(),
            'candidates_total': User.objects.filter(role=User.Role.CANDIDATE).count(),
            'recruiters_total': User.objects.filter(role=User.Role.RECRUITER).count(),
            'applications_total': Application.objects.count(),
            'open_reports': open_reports,
        }
        pending_companies = list(Company.objects.filter(status__in=pending_status)
                                 .select_related('city').order_by('-created_at')[:6])
        recent_jobs = list(Job.objects.filter(company__isnull=False)
                           .select_related('company').order_by('-created_at')[:6])
        return render(request, self.template_name, {
            'is_console': True, 'stats': stats,
            'pending_companies': pending_companies, 'recent_jobs': recent_jobs,
        })



# ================================================================== Entreprises (admin)
class CompaniesView(AdminMixin):
    template_name = 'console/companies.html'

    def get(self, request):
        from django.db.models import Count
        from kenno.companies.models import Company
        tab = request.GET.get('tab', 'pending')
        q = (request.GET.get('q') or '').strip()
        base = Company.objects.annotate(jobs_count=Count('jobs', distinct=True))
        counts = {
            'pending': base.filter(status__in=[Company.Status.PENDING, Company.Status.CHANGES_REQUESTED]).count(),
            'verified': base.filter(status=Company.Status.VERIFIED).count(),
            'suspended': base.filter(status=Company.Status.SUSPENDED).count(),
            'all': base.count(),
        }
        qs = base
        if tab == 'pending':
            qs = qs.filter(status__in=[Company.Status.PENDING, Company.Status.CHANGES_REQUESTED])
        elif tab == 'verified':
            qs = qs.filter(status=Company.Status.VERIFIED)
        elif tab == 'suspended':
            qs = qs.filter(status=Company.Status.SUSPENDED)
        if q:
            qs = qs.filter(name__icontains=q)
        companies = list(qs.select_related('city').order_by('-created_at')[:100])
        return render(request, self.template_name, {
            'is_console': True, 'companies': companies, 'counts': counts, 'tab': tab, 'q': q,
        })


class CompanyDetailView(AdminMixin):
    template_name = 'console/company_detail.html'

    def get(self, request, pk):
        from django.db.models import Count
        from django.shortcuts import get_object_or_404
        from kenno.companies.models import Company, Membership
        from kenno.core import files
        co = get_object_or_404(Company.objects.annotate(jobs_count=Count('jobs', distinct=True))
                               .select_related('city'), pk=pk)
        owner = (Membership.objects.filter(company=co, role=Membership.Role.OWNER)
                 .select_related('user').first()
                 or Membership.objects.filter(company=co).select_related('user').first())
        doc_url = files.signed_url(co.verification_document, request, download=True) if co.verification_document_id else None
        return render(request, self.template_name, {
            'is_console': True, 'co': co, 'owner': owner.user if owner else None,
            'doc_url': doc_url,
        })


class CompanyModerateView(AdminMixin):
    """Vérifier / demander des corrections / suspendre une entreprise. Le propriétaire est notifié."""

    def post(self, request, pk):
        from django.shortcuts import get_object_or_404, redirect
        from django.utils import timezone
        from kenno.companies.models import Company, Membership
        from kenno.notifications.services import notify
        co = get_object_or_404(Company, pk=pk)
        action = request.POST.get('action')
        reason = (request.POST.get('reason') or '').strip()[:500]
        owner = (Membership.objects.filter(company=co, role=Membership.Role.OWNER).select_related('user').first()
                 or Membership.objects.filter(company=co).select_related('user').first())
        if action == 'verify':
            co.status, co.verified_at, co.status_reason = Company.Status.VERIFIED, timezone.now(), ''
            title, body = 'Entreprise vérifiée', f'{co.name} est vérifiée : vos offres sont désormais visibles.'
        elif action == 'changes':
            co.status, co.status_reason = Company.Status.CHANGES_REQUESTED, reason
            title, body = 'Corrections demandées', f'Des corrections sont requises : {reason or "voir votre dossier"}.'
        elif action == 'suspend':
            co.status, co.status_reason = Company.Status.SUSPENDED, reason
            title, body = 'Entreprise suspendue', f'Votre compte entreprise est suspendu. {reason}'.strip()
        else:
            messages.error(request, 'Action inconnue.')
            return redirect('console-company', pk=pk)
        co.save(update_fields=['status', 'verified_at', 'status_reason', 'updated_at'])
        if owner:
            try:
                notify(owner.user, 'company', title, body, target='company', target_id=str(co.pk))
            except Exception:
                pass
        labels = {'verify': 'vérifiée', 'changes': 'renvoyée pour corrections', 'suspend': 'suspendue'}
        messages.success(request, f'Entreprise {labels[action]}.')
        return redirect('console-company', pk=pk)


# ================================================================== Offres (admin)
class JobsView(AdminMixin):
    template_name = 'console/jobs.html'

    def get(self, request):
        from django.core.paginator import Paginator
        from django.db.models import Count, Q
        from kenno.jobs.models import Job
        tab = request.GET.get('tab', 'all')
        q = (request.GET.get('q') or '').strip()
        internal = (Job.objects.filter(company__isnull=False)
                    .annotate(reports_count=Count('reports', filter=Q(reports__status='open'), distinct=True)))
        external = (Job.objects.filter(company__isnull=True)
                    .annotate(reports_count=Count('reports', filter=Q(reports__status='open'), distinct=True)))
        counts = {
            'all': internal.count(),
            'published': internal.filter(status=Job.Status.PUBLISHED).count(),
            'pending': internal.filter(status=Job.Status.PENDING_REVIEW).count(),
            'reported': internal.filter(reports_count__gt=0).count(),
            'external': external.count(),
        }
        qs = external if tab == 'external' else internal
        if tab == 'published':
            qs = qs.filter(status=Job.Status.PUBLISHED)
        elif tab == 'pending':
            qs = qs.filter(status=Job.Status.PENDING_REVIEW)
        elif tab == 'reported':
            qs = qs.filter(reports_count__gt=0)
        if q:
            qs = qs.filter(Q(title__icontains=q) | Q(company__name__icontains=q) | Q(external_company_name__icontains=q))
        page_obj = Paginator(qs.select_related('company', 'provider').order_by('-created_at'), 50).get_page(request.GET.get('page'))
        return render(request, self.template_name, {
            'is_console': True, 'jobs': page_obj.object_list, 'page_obj': page_obj,
            'counts': counts, 'tab': tab, 'q': q,
        })


class JobModerateView(AdminMixin):
    def post(self, request, pk):
        from django.shortcuts import get_object_or_404, redirect
        from django.utils import timezone
        from kenno.jobs.models import Job
        from kenno.jobs.search import refresh_search_vectors
        job = get_object_or_404(Job, pk=pk)
        action = request.POST.get('action')
        note = (request.POST.get('note') or '').strip()[:1000]
        if action == 'reject':
            job.status, job.flag = Job.Status.REJECTED, 'suspect'
        elif action == 'restore':
            job.status, job.flag = Job.Status.PUBLISHED, 'ok'
        else:
            messages.error(request, 'Action inconnue.')
            return redirect('console-jobs')
        job.moderation_note, job.moderated_by, job.moderated_at = note, request.user, timezone.now()
        job.save(update_fields=['status', 'flag', 'moderation_note', 'moderated_by', 'moderated_at', 'updated_at'])
        refresh_search_vectors([job.pk])
        messages.success(request, 'Offre rejetée.' if action == 'reject' else 'Offre republiée.')
        return redirect('console-jobs')


# ================================================================== Modération (signalements)
class ModerationView(AdminMixin):
    template_name = 'console/moderation.html'

    def get(self, request):
        from kenno.jobs.models import JobReport
        from kenno.messaging.models import ConversationReport
        tab = request.GET.get('tab', 'jobs')
        job_open = JobReport.objects.filter(status=JobReport.Status.OPEN)
        conv_open = ConversationReport.objects.filter(status=ConversationReport.Status.OPEN)
        counts = {
            'jobs': job_open.count(),
            'conversations': conv_open.count(),
            'history': (
                JobReport.objects.exclude(status=JobReport.Status.OPEN).count()
                + ConversationReport.objects.exclude(status=ConversationReport.Status.OPEN).count()
            ),
        }
        reports = list(job_open.select_related('job', 'job__company', 'reporter').order_by('-created_at')[:100])
        conv_reports = list(
            conv_open.select_related('conversation', 'conversation__company', 'conversation__candidate', 'reporter')
            .order_by('-created_at')[:100]
        )
        history_jobs = (
            list(JobReport.objects.exclude(status=JobReport.Status.OPEN)
                 .select_related('job', 'job__company', 'handled_by').order_by('-handled_at', '-updated_at')[:50])
            if tab == 'history' else []
        )
        history_convs = (
            list(ConversationReport.objects.exclude(status=ConversationReport.Status.OPEN)
                 .select_related('conversation__company', 'handled_by').order_by('-handled_at', '-updated_at')[:50])
            if tab == 'history' else []
        )
        return render(request, self.template_name, {
            'is_console': True, 'tab': tab, 'counts': counts,
            'reports': reports, 'conv_reports': conv_reports,
            'history_jobs': history_jobs, 'history_convs': history_convs,
            'open_count': counts['jobs'] + counts['conversations'],
        })


class ConversationReportHandleView(AdminMixin):
    def post(self, request, pk):
        from django.shortcuts import get_object_or_404, redirect
        from django.utils import timezone
        from kenno.messaging.models import ConversationReport
        report = get_object_or_404(ConversationReport.objects.select_related('conversation'), pk=pk)
        action = request.POST.get('action')
        if action == 'close_conv':
            conv = report.conversation
            conv.closed = True
            conv.save(update_fields=['closed', 'updated_at'])
            report.status = ConversationReport.Status.RESOLVED
            msg = 'Conversation fermée et signalement traité.'
        elif action == 'resolve':
            report.status, msg = ConversationReport.Status.RESOLVED, 'Signalement marqué comme traité.'
        elif action == 'dismiss':
            report.status, msg = ConversationReport.Status.DISMISSED, 'Signalement rejeté.'
        else:
            messages.error(request, 'Action inconnue.')
            return redirect('/console/moderation/?tab=conversations')
        report.handled_by, report.handled_at = request.user, timezone.now()
        report.save(update_fields=['status', 'handled_by', 'handled_at', 'updated_at'])
        messages.success(request, msg)
        return redirect('/console/moderation/?tab=conversations')


class ReportHandleView(AdminMixin):
    def post(self, request, pk):
        from django.shortcuts import get_object_or_404, redirect
        from django.utils import timezone
        from kenno.jobs.models import Job, JobReport
        from kenno.jobs.search import refresh_search_vectors
        report = get_object_or_404(JobReport.objects.select_related('job'), pk=pk)
        action = request.POST.get('action')
        if action == 'reject_job':
            job = report.job
            job.status, job.flag = Job.Status.REJECTED, 'suspect'
            job.moderated_by, job.moderated_at = request.user, timezone.now()
            job.save(update_fields=['status', 'flag', 'moderated_by', 'moderated_at', 'updated_at'])
            refresh_search_vectors([job.pk])
            report.status = JobReport.Status.RESOLVED
            msg = 'Offre retirée et signalement traité.'
        elif action == 'resolve':
            report.status, msg = JobReport.Status.RESOLVED, 'Signalement marqué comme traité.'
        elif action == 'dismiss':
            report.status, msg = JobReport.Status.DISMISSED, 'Signalement rejeté.'
        else:
            messages.error(request, 'Action inconnue.')
            return redirect('console-moderation')
        report.handled_by, report.handled_at = request.user, timezone.now()
        report.save(update_fields=['status', 'handled_by', 'handled_at', 'updated_at'])
        messages.success(request, msg)
        return redirect('console-moderation')


# ================================================================== Candidats (admin)
class CandidatesConsoleView(AdminMixin):
    template_name = 'console/candidates.html'

    def get(self, request):
        from django.db.models import Count
        q = (request.GET.get('q') or '').strip()
        qs = User.objects.filter(role=User.Role.CANDIDATE).annotate(apps_count=Count('applications', distinct=True))
        if q:
            from django.db.models import Q
            qs = qs.filter(Q(email__icontains=q) | Q(first_name__icontains=q) | Q(last_name__icontains=q))
        candidates = list(qs.order_by('-created_at')[:100])
        return render(request, self.template_name, {
            'is_console': True, 'candidates': candidates, 'q': q,
            'total': User.objects.filter(role=User.Role.CANDIDATE).count(),
        })


# ================================================================== Utilisateurs & accès (admin)
class UsersView(AdminMixin):
    template_name = 'console/users.html'

    def get(self, request):
        from django.core.paginator import Paginator
        role = request.GET.get('role', '')
        q = (request.GET.get('q') or '').strip()
        counts = {r[0]: User.objects.filter(role=r[0]).count() for r in User.Role.choices}
        qs = User.objects.all()
        if role in dict(User.Role.choices):
            qs = qs.filter(role=role)
        if q:
            from django.db.models import Q
            qs = qs.filter(Q(email__icontains=q) | Q(first_name__icontains=q) | Q(last_name__icontains=q))
        page_obj = Paginator(qs.order_by('-created_at'), 50).get_page(request.GET.get('page'))
        return render(request, self.template_name, {
            'is_console': True, 'users': page_obj.object_list, 'page_obj': page_obj,
            'role': role, 'q': q, 'counts': counts, 'roles': User.Role.choices, 'total': User.objects.count(),
        })


class UserModerateView(AdminMixin):
    def post(self, request, pk):
        from django.shortcuts import get_object_or_404, redirect
        from django.utils import timezone
        target = get_object_or_404(User, pk=pk)
        if target.pk == request.user.pk:
            messages.error(request, 'Vous ne pouvez pas modifier votre propre compte ici.')
            return redirect('console-users')
        action = request.POST.get('action')
        if action == 'suspend':
            target.status, target.suspended_reason = User.Status.SUSPENDED, (request.POST.get('reason') or '')[:500]
            target.save(update_fields=['status', 'suspended_reason', 'updated_at'])
            messages.success(request, 'Compte suspendu.')
        elif action == 'activate':
            target.status, target.suspended_reason = User.Status.ACTIVE, ''
            target.save(update_fields=['status', 'suspended_reason', 'updated_at'])
            messages.success(request, 'Compte réactivé.')
        elif action == 'set_role':
            new_role = request.POST.get('role', '')
            if new_role not in dict(User.Role.choices):
                messages.error(request, 'Rôle invalide.')
                return redirect('console-users')
            if new_role == User.Role.ADMIN and not request.user.is_superuser:
                messages.error(request, 'Seul un superutilisateur peut attribuer le rôle Administrateur.')
                return redirect('console-users')
            target.role = new_role
            target.save(update_fields=['role', 'updated_at'])
            messages.success(request, f'Rôle mis à jour : {target.get_role_display()}.')
        elif action == 'toggle_staff':
            if not request.user.is_superuser:
                messages.error(request, 'Action réservée aux superutilisateurs.')
                return redirect('console-users')
            target.is_staff = not target.is_staff
            target.save(update_fields=['is_staff', 'updated_at'])
            messages.success(request, f'Accès staff {"activé" if target.is_staff else "retiré"} pour {target.email}.')
        elif action == 'toggle_superuser':
            if not request.user.is_superuser:
                messages.error(request, 'Action réservée aux superutilisateurs.')
                return redirect('console-users')
            target.is_superuser = not target.is_superuser
            if target.is_superuser:
                target.is_staff = True
                target.role = User.Role.ADMIN
            target.save(update_fields=['is_superuser', 'is_staff', 'role', 'updated_at'])
            messages.success(request, f'Statut superutilisateur {"activé" if target.is_superuser else "retiré"} pour {target.email}.')
        elif action == 'verify_email':
            target.email_verified_at = timezone.now()
            target.save(update_fields=['email_verified_at', 'updated_at'])
            messages.success(request, f'E-mail marqué comme vérifié pour {target.email}.')
        elif action == 'reset_mfa':
            target.mfa_enabled = False
            target.mfa_secret = ''
            target.save(update_fields=['mfa_enabled', 'mfa_secret', 'updated_at'])
            messages.success(request, f'MFA réinitialisé pour {target.email}.')
        else:
            messages.error(request, 'Action inconnue.')
        return redirect('console-users')


class ConsoleUserCreateView(AdminMixin):
    """Page dédiée de création d'utilisateur dans la console (sans passer par Django Admin)."""
    template_name = 'console/user_create.html'

    def get(self, request):
        return render(request, self.template_name, {
            'is_console': True,
            'form': ConsoleUserCreateForm(),
            'roles': User.Role.choices,
            'statuses': User.Status.choices,
        })

    def post(self, request):
        from django.utils import timezone
        form = ConsoleUserCreateForm(request.POST)
        if not form.is_valid():
            return render(request, self.template_name, {
                'is_console': True,
                'form': form,
                'roles': User.Role.choices,
                'statuses': User.Status.choices,
            })
        cd = form.cleaned_data
        role = cd['role']
        is_staff = bool(cd.get('is_staff')) if request.user.is_superuser else False
        is_superuser = bool(cd.get('is_superuser')) if request.user.is_superuser else False
        if role == User.Role.ADMIN and not request.user.is_superuser:
            messages.error(request, 'Seul un superutilisateur peut créer un administrateur.')
            return render(request, self.template_name, {
                'is_console': True, 'form': form,
                'roles': User.Role.choices, 'statuses': User.Status.choices,
            })
        if is_superuser:
            is_staff = True
            role = User.Role.ADMIN

        user = User.objects.create_user(
            email=cd['email'],
            password=cd['password1'],
            first_name=cd.get('first_name', ''),
            last_name=cd.get('last_name', ''),
            phone=cd.get('phone', ''),
            locale=cd.get('locale') or 'fr',
            role=role,
            status=cd['status'],
            is_staff=is_staff,
            is_superuser=is_superuser,
            email_verified_at=timezone.now() if cd.get('verify_email') else None,
        )
        messages.success(request, f'Utilisateur {user.email} créé avec succès.')
        return redirect('console-user-detail', pk=user.pk)


class ConsoleUserDetailView(AdminMixin):
    """Page dédiée d'édition complète d'un utilisateur (équivalent clair & responsive de Django Admin)."""
    template_name = 'console/user_detail.html'

    def _context(self, request, target, form=None, pwd_form=None, active_tab='profile'):
        from django.contrib.auth.models import Group, Permission
        from kenno.applications.models import Application
        from kenno.companies.models import Membership
        from kenno.support.models import SupportTicket

        all_groups = list(Group.objects.all().order_by('name'))
        all_perms = list(Permission.objects.select_related('content_type').order_by('content_type__app_label', 'codename'))
        selected_group_ids = set(target.groups.values_list('id', flat=True))
        selected_perm_ids = set(target.user_permissions.values_list('id', flat=True))

        memberships = list(Membership.objects.filter(user=target).select_related('company').order_by('-created_at')[:15])
        applications = list(Application.objects.filter(candidate=target).select_related('job', 'job__company').order_by('-created_at')[:15])
        tickets = list(SupportTicket.objects.filter(user=target).order_by('-created_at')[:15])

        return {
            'is_console': True,
            'target': target,
            'form': form or ConsoleUserEditForm(instance=target),
            'pwd_form': pwd_form or ConsoleUserPasswordForm(target),
            'active_tab': active_tab,
            'roles': User.Role.choices,
            'statuses': User.Status.choices,
            'all_groups': all_groups,
            'all_perms': all_perms,
            'selected_group_ids': selected_group_ids,
            'selected_perm_ids': selected_perm_ids,
            'memberships': memberships,
            'applications': applications,
            'tickets': tickets,
            'is_self': target.pk == request.user.pk,
        }

    def get(self, request, pk):
        from django.shortcuts import get_object_or_404
        target = get_object_or_404(User, pk=pk)
        tab = request.GET.get('tab', 'profile')
        if tab not in ('profile', 'access', 'security', 'activity'):
            tab = 'profile'
        return render(request, self.template_name, self._context(request, target, active_tab=tab))

    def post(self, request, pk):
        from django.shortcuts import get_object_or_404
        from django.utils import timezone
        target = get_object_or_404(User, pk=pk)
        action = request.POST.get('action', 'save_profile')

        if action == 'save_profile':
            form = ConsoleUserEditForm(request.POST, instance=target)
            if not form.is_valid():
                return render(request, self.template_name, self._context(request, target, form=form, active_tab=request.POST.get('tab', 'profile')))
            updated = form.save(commit=False)
            # Protection des privilèges critiques
            if target.pk == request.user.pk:
                updated.role = target.role
                updated.status = target.status
                updated.is_staff = target.is_staff
                updated.is_superuser = target.is_superuser
            elif not request.user.is_superuser:
                updated.is_staff = target.is_staff
                updated.is_superuser = target.is_superuser
                if updated.role == User.Role.ADMIN and target.role != User.Role.ADMIN:
                    updated.role = target.role
            elif updated.is_superuser:
                updated.is_staff = True
                updated.role = User.Role.ADMIN
            updated.save()
            if request.user.is_superuser:
                updated.groups.set(form.cleaned_data['groups'])
                updated.user_permissions.set(form.cleaned_data['user_permissions'])
            messages.success(request, f'Compte {updated.email} enregistré.')
            tab = request.POST.get('tab', 'profile')
            return redirect(f"/console/utilisateurs/{target.pk}/?tab={tab}")

        if action == 'set_password':
            pwd_form = ConsoleUserPasswordForm(target, request.POST)
            if not pwd_form.is_valid():
                return render(request, self.template_name, self._context(request, target, pwd_form=pwd_form, active_tab='security'))
            target.set_password(pwd_form.cleaned_data['new_password1'])
            target.save(update_fields=['password', 'updated_at'])
            messages.success(request, f'Mot de passe mis à jour pour {target.email}.')
            return redirect(f"/console/utilisateurs/{target.pk}/?tab=security")

        if action == 'toggle_email_verified':
            target.email_verified_at = None if target.email_verified_at else timezone.now()
            target.save(update_fields=['email_verified_at', 'updated_at'])
            messages.success(request, 'Statut de vérification e-mail mis à jour.')
            return redirect(f"/console/utilisateurs/{target.pk}/?tab=profile")

        if action == 'reset_mfa':
            target.mfa_enabled = False
            target.mfa_secret = ''
            target.save(update_fields=['mfa_enabled', 'mfa_secret', 'updated_at'])
            messages.success(request, f'MFA réinitialisé pour {target.email}.')
            return redirect(f"/console/utilisateurs/{target.pk}/?tab=security")

        if action == 'delete_user':
            if not request.user.is_superuser:
                messages.error(request, 'Suppression réservée aux superutilisateurs.')
                return redirect(f"/console/utilisateurs/{target.pk}/?tab=security")
            if target.pk == request.user.pk:
                messages.error(request, 'Vous ne pouvez pas supprimer votre propre compte.')
                return redirect(f"/console/utilisateurs/{target.pk}/?tab=security")
            email = target.email
            target.delete()
            messages.success(request, f'Utilisateur {email} supprimé définitivement.')
            return redirect('console-users')

        messages.error(request, 'Action inconnue.')
        return redirect('console-user-detail', pk=target.pk)


# ================================================================== Rapports (admin analytics)
class ReportsView(AdminMixin):
    template_name = 'console/reports.html'

    def get(self, request):
        from datetime import timedelta
        from django.db.models import Count
        from django.utils import timezone
        from kenno.applications.models import Application
        from kenno.companies.models import Company
        from kenno.jobs.models import Job

        now = timezone.now()
        apps = Application.objects.all()
        total_apps = apps.count()

        # Entreprises par statut (donut).
        status_colors = {'pending': '#E8A800', 'changes_requested': '#F97316', 'verified': '#16A34A',
                         'suspended': '#E11D48', 'deleted': '#64748B'}
        co_rows = list(Company.objects.values('status').annotate(n=Count('id')).order_by('-n'))
        co_total = sum(r['n'] for r in co_rows) or 1
        companies, acc, stops = [], 0, []
        labels = dict(Company.Status.choices)
        for i, r in enumerate(co_rows):
            pct = round(r['n'] * 100 / co_total)
            color = status_colors.get(r['status'], '#64748B')
            companies.append({'label': labels.get(r['status'], r['status']), 'n': r['n'], 'pct': pct, 'color': color})
        for i, s in enumerate(companies):
            start = acc
            acc = 100 if i == len(companies) - 1 else acc + s['pct']
            stops.append(f"{s['color']} {start}% {acc}%")
        co_donut = f"conic-gradient({', '.join(stops)})" if stops else ''

        # Candidatures par semaine (8 dernières).
        monday = (now - timedelta(days=now.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
        weekly = []
        for i in range(7, -1, -1):
            ws = monday - timedelta(weeks=i)
            weekly.append({'label': ws.strftime('%d/%m'),
                           'count': apps.filter(created_at__gte=ws, created_at__lt=ws + timedelta(weeks=1)).count()})
        week_max = max((w['count'] for w in weekly), default=0) or 1

        # Offres par statut.
        job_rows = list(Job.objects.filter(company__isnull=False).values('status').annotate(n=Count('id')).order_by('-n'))
        jlabels = dict(Job.Status.choices)
        jobs_by_status = [{'label': jlabels.get(r['status'], r['status']), 'n': r['n']} for r in job_rows]
        jobs_total = sum(r['n'] for r in job_rows) or 1

        # Top entreprises par nombre d'offres.
        top_companies = list(Company.objects.annotate(jobs_count=Count('jobs', distinct=True))
                             .filter(jobs_count__gt=0).order_by('-jobs_count')[:8])
        top_max = max((c.jobs_count for c in top_companies), default=0) or 1
        top = [{'name': c.name, 'jobs': c.jobs_count, 'pct': round(c.jobs_count * 100 / top_max)} for c in top_companies]

        return render(request, self.template_name, {
            'is_console': True, 'total_apps': total_apps,
            'companies': companies, 'co_donut': co_donut, 'co_total': co_total,
            'weekly': weekly, 'week_max': week_max,
            'jobs_by_status': jobs_by_status, 'jobs_total': jobs_total,
            'top_companies': top,
        })


# ================================================================== Santé système (admin)
class HealthView(AdminMixin):
    template_name = 'console/health.html'

    def get(self, request):
        from datetime import timedelta
        from django.core.cache import cache
        from django.db import connection
        from django.utils import timezone
        checks = []
        # Base de données
        try:
            with connection.cursor() as cur:
                cur.execute('SELECT 1')
                cur.fetchone()
            checks.append({'name': 'Base de données (PostgreSQL)', 'ok': True, 'detail': 'Connexion OK'})
        except Exception as exc:
            checks.append({'name': 'Base de données (PostgreSQL)', 'ok': False, 'detail': str(exc)[:120]})
        # Cache / Redis
        try:
            cache.set('console_health', '1', 10)
            ok = cache.get('console_health') == '1'
            checks.append({'name': 'Cache (Redis)', 'ok': ok, 'detail': 'Lecture/écriture OK' if ok else 'Indisponible'})
        except Exception as exc:
            checks.append({'name': 'Cache (Redis)', 'ok': False, 'detail': str(exc)[:120]})
        # Assistant IA
        try:
            from kenno.ai.client import available
            ai = available()
            checks.append({'name': 'Assistant IA (DeepSeek)', 'ok': ai,
                           'detail': 'Configuré' if ai else 'Clé API absente'})
        except Exception as exc:
            checks.append({'name': 'Assistant IA (DeepSeek)', 'ok': False, 'detail': str(exc)[:120]})

        # Métriques
        metrics = []
        now = timezone.now()
        try:
            from kenno.ai.models import AIRequest
            errs = AIRequest.objects.filter(status='error', created_at__gte=now - timedelta(days=1)).count()
            metrics.append({'label': 'Erreurs IA (24 h)', 'value': errs, 'warn': errs > 0})
        except Exception:
            pass
        try:
            from kenno.jobs.models import Provider
            active = Provider.objects.filter(active=True).count() if hasattr(Provider, 'active') else Provider.objects.count()
            metrics.append({'label': 'Sources d’offres actives', 'value': active, 'warn': False})
        except Exception:
            pass
        try:
            from kenno.core.models import OutboxTask
            pending = OutboxTask.objects.filter(status='pending').count()
            metrics.append({'label': 'File d’envoi (outbox) en attente', 'value': pending, 'warn': pending > 20})
        except Exception:
            pass
        all_ok = all(c['ok'] for c in checks)
        return render(request, self.template_name, {
            'is_console': True, 'checks': checks, 'metrics': metrics, 'all_ok': all_ok,
        })


# ================================================================== Réglages & Paiements (lecture seule)
class ConsoleSettingsView(AdminMixin):
    template_name = 'console/settings.html'

    def get(self, request):
        from django.conf import settings
        rows = [
            ('Modèle IA', getattr(settings, 'DEEPSEEK_MODEL', '—')),
            ('Assistant IA configuré', 'Oui' if getattr(settings, 'DEEPSEEK_API_KEY', '') else 'Non'),
            ('Quota IA / utilisateur / jour', getattr(settings, 'AI_DAILY_QUOTA_PER_USER', '—')),
            ('E-mail support', getattr(settings, 'SUPPORT_EMAIL', '—')),
            ('Expéditeur e-mail', getattr(settings, 'DEFAULT_FROM_EMAIL', '—')),
            ('URL front', getattr(settings, 'FRONTEND_URL', '—')),
            ('Debug', 'Activé' if settings.DEBUG else 'Désactivé'),
        ]
        return render(request, self.template_name, {'is_console': True, 'rows': rows})


class BillingView(AdminMixin):
    template_name = 'console/billing.html'

    def get(self, request):
        from kenno.companies.models import Company
        verified = Company.objects.filter(status=Company.Status.VERIFIED).count()
        return render(request, self.template_name, {'is_console': True, 'verified_companies': verified})


# ================================================================== Analytique (vrais graphiques Chart.js)
class AnalyticsView(AdminMixin):
    """Tableau analytique complet avec vrais graphiques Chart.js alimentés par PostgreSQL."""
    template_name = 'console/analytics.html'

    def get(self, request):
        from datetime import timedelta
        from django.db.models import Count
        from django.db.models.functions import TruncDate, TruncWeek
        from django.utils import timezone
        from kenno.ai.models import AIRequest
        from kenno.applications.models import Application, Interview
        from kenno.companies.models import Company
        from kenno.jobs.models import Job

        try:
            days = int(request.GET.get('days', 90))
        except ValueError:
            days = 90
        if days not in (30, 90, 365):
            days = 90

        now = timezone.now()
        since = now - timedelta(days=days)

        # KPIs réels
        total_users = User.objects.count()
        new_users = User.objects.filter(created_at__gte=since).count()
        verified_companies = Company.objects.filter(status=Company.Status.VERIFIED).count()
        total_companies = Company.objects.count()
        published_jobs = Job.objects.filter(status=Job.Status.PUBLISHED).count()
        total_jobs = Job.objects.count()
        total_apps = Application.objects.count()
        new_apps = Application.objects.filter(created_at__gte=since).count()
        total_interviews = Interview.objects.count()
        conv_rate = round((total_interviews / total_apps) * 100, 1) if total_apps else 0.0

        kpis = {
            'total_users': total_users,
            'new_users': new_users,
            'verified_companies': verified_companies,
            'total_companies': total_companies,
            'published_jobs': published_jobs,
            'total_jobs': total_jobs,
            'total_apps': total_apps,
            'new_apps': new_apps,
            'total_interviews': total_interviews,
            'conv_rate': conv_rate,
        }

        # Série temporelle hebdomadaire (candidats, recruteurs, offres, candidatures)
        def _weekly_map(qs):
            return {
                row['bucket'].strftime('%d/%m/%Y'): row['n']
                for row in qs.filter(created_at__gte=since)
                .annotate(bucket=TruncWeek('created_at'))
                .values('bucket')
                .annotate(n=Count('id'))
                .order_by('bucket')
                if row['bucket'] is not None
            }

        cand_map = _weekly_map(User.objects.filter(role=User.Role.CANDIDATE))
        rec_map = _weekly_map(User.objects.filter(role=User.Role.RECRUITER))
        jobs_map = _weekly_map(Job.objects.all())
        apps_map = _weekly_map(Application.objects.all())

        weeks_count = max(4, min(52, days // 7))
        monday = (now - timedelta(days=now.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
        labels = []
        cand_series, rec_series, jobs_series, apps_series = [], [], [], []
        for i in range(weeks_count - 1, -1, -1):
            ws = monday - timedelta(weeks=i)
            key = ws.strftime('%d/%m/%Y')
            labels.append(ws.strftime('%d/%m'))
            cand_series.append(cand_map.get(key, 0))
            rec_series.append(rec_map.get(key, 0))
            jobs_series.append(jobs_map.get(key, 0))
            apps_series.append(apps_map.get(key, 0))

        # Répartition candidatures par statut
        app_status_labels = dict(Application.Status.choices)
        app_rows = list(Application.objects.values('status').annotate(n=Count('id')).order_by('-n'))
        app_status_chart = {
            'labels': [app_status_labels.get(r['status'], r['status']) for r in app_rows],
            'values': [r['n'] for r in app_rows],
        }

        # Répartition offres par source (entreprises Kenno vs providers externes)
        internal_jobs = Job.objects.filter(company__isnull=False).count()
        ext_rows = list(
            Job.objects.filter(company__isnull=True)
            .values('provider__name')
            .annotate(n=Count('id'))
            .order_by('-n')
        )
        source_labels = ['Entreprises Kenno'] + [r['provider__name'] or 'Externe' for r in ext_rows]
        source_values = [internal_jobs] + [r['n'] for r in ext_rows]

        # Top 10 entreprises (offres + candidatures)
        top_cos = list(
            Company.objects.annotate(
                jobs_count=Count('jobs', distinct=True),
                apps_count=Count('jobs__applications', distinct=True),
            )
            .filter(jobs_count__gt=0)
            .order_by('-jobs_count', '-apps_count')[:10]
        )
        top_companies_chart = {
            'labels': [c.name for c in top_cos],
            'jobs': [c.jobs_count for c in top_cos],
            'apps': [c.apps_count for c in top_cos],
        }

        # Activité IA sur 14 jours (succès vs erreurs)
        ai_since = now - timedelta(days=13)
        ai_ok_map = {
            row['day'].strftime('%d/%m'): row['n']
            for row in AIRequest.objects.filter(created_at__gte=ai_since).exclude(status='error')
            .annotate(day=TruncDate('created_at')).values('day').annotate(n=Count('id'))
            if row['day'] is not None
        }
        ai_err_map = {
            row['day'].strftime('%d/%m'): row['n']
            for row in AIRequest.objects.filter(created_at__gte=ai_since, status='error')
            .annotate(day=TruncDate('created_at')).values('day').annotate(n=Count('id'))
            if row['day'] is not None
        }
        ai_labels, ai_ok, ai_err = [], [], []
        for i in range(13, -1, -1):
            d = (now - timedelta(days=i)).strftime('%d/%m')
            ai_labels.append(d)
            ai_ok.append(ai_ok_map.get(d, 0))
            ai_err.append(ai_err_map.get(d, 0))

        chart_data = {
            'growth': {
                'labels': labels,
                'candidates': cand_series,
                'recruiters': rec_series,
                'jobs': jobs_series,
                'applications': apps_series,
            },
            'appStatus': app_status_chart,
            'jobSources': {'labels': source_labels, 'values': source_values},
            'topCompanies': top_companies_chart,
            'aiUsage': {'labels': ai_labels, 'ok': ai_ok, 'errors': ai_err},
        }

        return render(request, self.template_name, {
            'is_console': True,
            'days': days,
            'kpis': kpis,
            'chart_data': chart_data,
        })


# ================================================================== Candidatures (admin)
class ApplicationsConsoleView(AdminMixin):
    template_name = 'console/applications.html'

    def get(self, request):
        from django.core.paginator import Paginator
        from django.db.models import Q
        from kenno.applications.models import Application
        status_filter = request.GET.get('status', '')
        q = (request.GET.get('q') or '').strip()
        qs = Application.objects.select_related('candidate', 'job', 'job__company').order_by('-created_at')
        if status_filter in dict(Application.Status.choices):
            qs = qs.filter(status=status_filter)
        if q:
            qs = qs.filter(
                Q(candidate__email__icontains=q)
                | Q(candidate__first_name__icontains=q)
                | Q(candidate__last_name__icontains=q)
                | Q(job__title__icontains=q)
                | Q(job__company__name__icontains=q)
            )
        page_obj = Paginator(qs, 50).get_page(request.GET.get('page'))
        return render(request, self.template_name, {
            'is_console': True,
            'applications': page_obj.object_list,
            'page_obj': page_obj,
            'status_filter': status_filter,
            'statuses': Application.Status.choices,
            'q': q,
            'total': Application.objects.count(),
        })


# ================================================================== Support & Tickets (admin)
class SupportTicketsView(AdminMixin):
    template_name = 'console/support.html'

    def get(self, request):
        from django.core.paginator import Paginator
        from django.db.models import Q
        from kenno.support.models import SupportTicket
        status_filter = request.GET.get('status', '')
        q = (request.GET.get('q') or '').strip()
        counts = {s[0]: SupportTicket.objects.filter(status=s[0]).count() for s in SupportTicket.Status.choices}
        qs = SupportTicket.objects.select_related('user', 'assigned_to').prefetch_related('messages').order_by('-created_at')
        if status_filter in dict(SupportTicket.Status.choices):
            qs = qs.filter(status=status_filter)
        if q:
            qs = qs.filter(
                Q(reference__icontains=q) | Q(email__icontains=q) | Q(subject__icontains=q) | Q(name__icontains=q)
            )
        page_obj = Paginator(qs, 30).get_page(request.GET.get('page'))
        return render(request, self.template_name, {
            'is_console': True,
            'tickets': page_obj.object_list,
            'page_obj': page_obj,
            'status_filter': status_filter,
            'statuses': SupportTicket.Status.choices,
            'counts': counts,
            'total': SupportTicket.objects.count(),
            'q': q,
        })


class SupportTicketActionView(AdminMixin):
    def post(self, request, pk):
        from django.shortcuts import get_object_or_404, redirect
        from django.utils import timezone
        from kenno.support.models import SupportTicket, TicketMessage
        ticket = get_object_or_404(SupportTicket, pk=pk)
        action = request.POST.get('action')
        if action == 'reply':
            body = (request.POST.get('body') or '').strip()
            if not body:
                messages.error(request, 'Le message de réponse ne peut pas être vide.')
                return redirect('console-support')
            TicketMessage.objects.create(ticket=ticket, author=request.user, from_staff=True, body=body)
            if ticket.status == SupportTicket.Status.OPEN:
                ticket.status = SupportTicket.Status.IN_PROGRESS
            ticket.assigned_to = ticket.assigned_to or request.user
            ticket.save(update_fields=['status', 'assigned_to', 'updated_at'])
            messages.success(request, f'Réponse enregistrée sur le ticket {ticket.reference}.')
        elif action == 'set_status':
            new_status = request.POST.get('status', '')
            if new_status not in dict(SupportTicket.Status.choices):
                messages.error(request, 'Statut invalide.')
                return redirect('console-support')
            ticket.status = new_status
            ticket.assigned_to = ticket.assigned_to or request.user
            ticket.resolved_at = timezone.now() if new_status == SupportTicket.Status.RESOLVED else None
            ticket.save(update_fields=['status', 'assigned_to', 'resolved_at', 'updated_at'])
            messages.success(request, f'Ticket {ticket.reference} → {ticket.get_status_display()}.')
        else:
            messages.error(request, 'Action inconnue.')
        return redirect('console-support')


# ================================================================== Recherche globale (barre supérieure)
class GlobalSearchView(AdminMixin):
    template_name = 'console/search.html'

    def get(self, request):
        from django.db.models import Q
        from kenno.companies.models import Company
        from kenno.jobs.models import Job
        from kenno.support.models import SupportTicket
        q = (request.GET.get('q') or '').strip()
        companies, jobs, users, tickets = [], [], [], []
        if q:
            companies = list(Company.objects.filter(Q(name__icontains=q) | Q(slug__icontains=q))[:20])
            jobs = list(Job.objects.filter(Q(title__icontains=q) | Q(company__name__icontains=q)).select_related('company')[:20])
            users = list(User.objects.filter(Q(email__icontains=q) | Q(first_name__icontains=q) | Q(last_name__icontains=q))[:20])
            tickets = list(SupportTicket.objects.filter(Q(reference__icontains=q) | Q(email__icontains=q) | Q(subject__icontains=q))[:20])
        return render(request, self.template_name, {
            'is_console': True,
            'q': q,
            'companies': companies,
            'jobs': jobs,
            'users': users,
            'tickets': tickets,
        })
