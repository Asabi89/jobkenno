import json
from datetime import timedelta

import pytest
from defusedxml import ElementTree
from django.urls import reverse
from django.utils import timezone

from kenno.companies.models import Company, CompanyReview
from kenno.jobs.models import Job, Provider

pytestmark = pytest.mark.django_db


def test_public_offers_use_same_visibility_rules_in_html_and_sitemap(client, settings):
    settings.SEO_PUBLIC_ORIGIN = 'https://jobs.example.test'
    settings.SEO_INDEXING_ENABLED = True
    provider = Provider.objects.create(code='discovery-test', name='Publication test', family='remote')
    base = {
        'provider': provider,
        'external_company_name': 'Entreprise exemple',
        'description_text': 'Mission </script><script>alert(1)</script>',
        'location_label': 'Lyon',
        'country': 'FR',
        'status': Job.Status.PUBLISHED,
        'published_at': timezone.now(),
        'apply_url': 'https://example.test/postuler',
        'apply_method': Job.ApplyMethod.EXTERNAL,
    }

    def create(title, **overrides):
        return Job.objects.create(**(base | {'title': title, 'external_id': title} | overrides))

    public = create('Offre publique')
    excluded = [
        create('Offre privée', visibility=Job.Visibility.PRIVATE),
        create('Offre carrière', visibility=Job.Visibility.CAREER_PAGE),
        create('Offre expirée', expires_at=timezone.now() - timedelta(days=1)),
        create('Offre brouillon', status=Job.Status.DRAFT),
        create('Offre doublon', canonical=public),
    ]
    detail_path = reverse('public-job', args=[public.pk])
    result = client.get(detail_path)
    assert result.status_code == 200
    assert 'X-Robots-Tag' not in result
    html = result.content.decode()
    markup = html.split('<script type="application/ld+json">')[1].split('</script>')[0]
    assert '<script>' not in markup
    assert json.loads(markup)['url'] == f'https://jobs.example.test{detail_path}'
    assert '&lt;script&gt;alert(1)&lt;/script&gt;' in html

    directory = client.get(reverse('public-jobs'))
    assert directory.status_code == 200
    assert detail_path in directory.content.decode()
    xml = ElementTree.fromstring(client.get(reverse('discovery-sitemap-jobs', args=[1])).content)
    assert [item.text for item in xml.findall('.//{*}loc')] == [f'https://jobs.example.test{detail_path}']
    for job in excluded:
        path = reverse('public-job', args=[job.pk])
        assert path not in directory.content.decode()
        assert client.get(path).status_code == 404


def test_indexing_is_opt_in_and_private_routes_keep_noindex(client, settings):
    settings.SEO_PUBLIC_ORIGIN = 'https://jobs.example.test'
    settings.SEO_INDEXING_ENABLED = False
    assert b'Disallow: /' in client.get(reverse('discovery-robots')).content
    assert client.get(reverse('public-jobs'))['X-Robots-Tag'] == 'noindex'
    settings.SEO_INDEXING_ENABLED = True
    assert b'Sitemap: https://jobs.example.test/sitemap.xml' in client.get(reverse('discovery-robots')).content
    for name in ('discovery-sitemap', 'discovery-sitemap-pages'):
        response = client.get(reverse(name))
        assert response.status_code == 200
        assert 'X-Robots-Tag' not in response
    index = client.get(reverse('discovery-sitemap'))
    assert b'sitemap-employeurs-1.xml' not in index.content
    for name in ('console-login', 'recruit-login', 'health'):
        assert client.head(reverse(name))['X-Robots-Tag'] == 'noindex'


def test_public_employer_links_only_its_indexable_offers(client, settings, make_user):
    settings.SEO_PUBLIC_ORIGIN = 'https://jobs.example.test'
    settings.SEO_INDEXING_ENABLED = True
    employer = Company.objects.create(name='Atelier Exemple', slug='atelier-exemple', status=Company.Status.VERIFIED)
    other = Company.objects.create(name='Autre Groupe', slug='autre-groupe', status=Company.Status.PENDING)
    public = Job.objects.create(company=employer, title='Comptable', status=Job.Status.PUBLISHED)
    private = Job.objects.create(company=employer, title='Poste privé', status=Job.Status.PUBLISHED,
                                 visibility=Job.Visibility.PRIVATE)
    Job.objects.create(company=other, title='Offre en validation', status=Job.Status.PUBLISHED)
    author = make_user(first_name='Prénom privé', last_name='Nom privé')
    CompanyReview.objects.create(company=employer, author=author, stars=5,
                                 title='Entretien structuré', body='Retour public.', verified_applicant=True)
    CompanyReview.objects.create(company=employer, author=make_user(email='other@example.test'), stars=1,
                                 title='Avis masqué', status=CompanyReview.Status.HIDDEN)
    company_path = reverse('public-company', args=[employer.slug])
    response = client.get(company_path)
    assert response.status_code == 200
    assert 'X-Robots-Tag' not in response
    assert 'Atelier Exemple recrute' in response.content.decode()
    assert 'Entretien structuré' in response.content.decode()
    assert '1 avis' in response.content.decode()
    assert 'Avis masqué' not in response.content.decode()
    assert 'Prénom privé' not in response.content.decode()
    assert reverse('public-job', args=[public.pk]) in response.content.decode()
    assert reverse('public-job', args=[private.pk]) not in response.content.decode()
    assert company_path in client.get(reverse('public-job', args=[public.pk])).content.decode()
    assert client.get(reverse('public-company', args=[other.slug])).status_code == 404
    xml = ElementTree.fromstring(client.get(reverse('discovery-sitemap-companies', args=[1])).content)
    assert [item.text for item in xml.findall('.//{*}loc')] == [f'https://jobs.example.test{company_path}']

    public.status = Job.Status.CLOSED
    public.save(update_fields=['status'])
    closed = client.get(company_path)
    assert closed.status_code == 200
    assert reverse('public-job', args=[public.pk]) not in closed.content.decode()
    assert 'Entretien structuré' in closed.content.decode()
