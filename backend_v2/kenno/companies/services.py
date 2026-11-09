"""Services entreprise utilisés dès l'inscription (le reste de l'espace recruteur vit dans ce domaine)."""
from django.db import transaction
from django.utils.text import slugify

from .models import Company, Membership, RecruiterSettings, TeamActivity


def unique_slug(name):
    base = slugify(name)[:160] or 'entreprise'
    slug, i = base, 2
    while Company.objects.filter(slug=slug).exists():
        slug, i = f'{base}-{i}', i + 1
    return slug


@transaction.atomic
def create_company_for_owner(owner, name, *, siren='', siret='', phone='', website='', size='', industry='',
                             city=None, verification_document=None, attested_at=None):
    """
    Entreprise créée à l'inscription d'un recruteur : statut « en attente de vérification ».
    Ses offres ne seront visibles des candidats qu'après vérification par un admin.
    """
    computed_siren = siren or (siret[:9] if siret else '')
    domain = owner.email.rsplit('@', 1)[-1].lower() if (owner.email and '@' in owner.email) else ''
    company = Company.objects.create(
        name=name.strip(), slug=unique_slug(name), siren=computed_siren, siret=siret,
        phone=phone, website=website, size=size, industry=industry, city=city,
        verification_document=verification_document, attested_at=attested_at,
        email_domain=domain)
    Membership.objects.create(company=company, user=owner, role=Membership.Role.OWNER)
    RecruiterSettings.objects.create(company=company)
    TeamActivity.objects.create(company=company, actor=owner, action='Entreprise créée', detail=company.name)
    return company


def active_membership(user):
    if not (user and user.is_authenticated):
        return None
    return (Membership.objects.select_related('company')
            .filter(user=user, status=Membership.Status.ACTIVE).first())
