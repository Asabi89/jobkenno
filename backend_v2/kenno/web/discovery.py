"""Server-rendered public discovery surfaces for search engines and agents."""

import json
from html import escape, unescape
from urllib.parse import urlsplit

from django.conf import settings
from django.core.paginator import InvalidPage, Paginator
from django.db.models import Avg, Count
from django.http import Http404, HttpResponse
from django.shortcuts import get_object_or_404, render
from django.urls import reverse
from django.utils.html import strip_tags, strip_spaces_between_tags
from django.views.decorators.http import require_safe

from kenno.companies.models import Company, CompanyReview
from kenno.jobs.models import Job
from kenno.jobs.search import visible_jobs

PUBLIC_PAGES = (
    'entreprises-home', 'entreprises-features', 'entreprises-pricing',
    'entreprises-guides', 'entreprises-blog', 'entreprises-help', 'entreprises-contact',
    'public-jobs', 'public-companies',
)
INDEXABLE_VIEWS = frozenset((*PUBLIC_PAGES, 'public-job', 'public-company'))
SITEMAP_VIEWS = frozenset({
    'discovery-sitemap', 'discovery-sitemap-pages', 'discovery-sitemap-jobs', 'discovery-sitemap-companies',
})
SITEMAP_SIZE = 2000


def public_url(request, name, args=()):
    path = reverse(name, args=args)
    return f'{settings.SEO_PUBLIC_ORIGIN}{path}' if settings.SEO_PUBLIC_ORIGIN else request.build_absolute_uri(path)


def indexing_enabled():
    if not settings.SEO_INDEXING_ENABLED:
        return False
    try:
        origin = urlsplit(settings.SEO_PUBLIC_ORIGIN)
    except ValueError:
        return False
    return bool(origin.scheme == 'https' and origin.hostname and not (
        origin.username or origin.password or origin.path or origin.query or origin.fragment
    ))


def discovery_headers(get_response):
    def middleware(request):
        response = get_response(request)
        name = request.resolver_match.url_name if request.resolver_match else None
        if not indexing_enabled() or name not in (INDEXABLE_VIEWS | SITEMAP_VIEWS) or response.status_code >= 400:
            response.headers.setdefault('X-Robots-Tag', 'noindex')
        elif name in PUBLIC_PAGES and not request.GET:
            response.headers.setdefault('Link', f'<{public_url(request, name)}>; rel="canonical"')
        return response

    return middleware


def _jobs():
    return visible_jobs().order_by('-published_at', 'pk')


def _companies():
    return Company.objects.filter(status=Company.Status.VERIFIED).order_by('name', 'pk')


def _page(queryset, number, size):
    try:
        return Paginator(queryset, size).page(number)
    except InvalidPage as exc:
        raise Http404 from exc


def _page_url(request, name, page, args=()):
    canonical = public_url(request, name, args)
    return f'{canonical}?page={page.number}' if page.number > 1 else canonical


@require_safe
def jobs_directory(request):
    page = _page(_jobs(), request.GET.get('page', 1), 40)
    canonical = _page_url(request, 'public-jobs', page)
    return render(request, 'web/public_jobs.html', {'page': page, 'canonical': canonical})


@require_safe
def companies_directory(request):
    page = _page(_companies(), request.GET.get('page', 1), 40)
    return render(request, 'web/public_companies.html', {
        'page': page,
        'canonical': _page_url(request, 'public-companies', page),
    })


@require_safe
def company_detail(request, slug):
    company = get_object_or_404(_companies().select_related('city'), slug=slug)
    page = _page(_jobs().filter(company=company), request.GET.get('page', 1), 40)
    reviews = company.reviews.filter(status=CompanyReview.Status.VISIBLE)
    review_stats = reviews.aggregate(average=Avg('stars'), total=Count('pk'))
    return render(request, 'web/public_company.html', {
        'company': company,
        'page': page,
        'canonical': _page_url(request, 'public-company', page, (company.slug,)),
        'website': _http_url(company.website),
        'review_stats': review_stats,
        'reviews': reviews.values('stars', 'title', 'body', 'role', 'verified_applicant', 'created_at')[:12]
        if page.number == 1 else (),
    })


def _http_url(url):
    try:
        target = urlsplit(url)
    except ValueError:
        return ''
    return url if target.scheme in ('http', 'https') and target.hostname and not (
        target.username or target.password or any(character.isspace() for character in url)
    ) else ''


def _posting(job, description, canonical, apply_url):
    # Only emit JobPosting when the stored data supports Google's required fields.
    locality = job.city.name if job.city_id else job.location_label
    if not all((job.title, job.company_name, description, job.published_at, locality, job.country, apply_url)):
        return None
    if job.work_mode == 'remote':
        return None
    data = {
        '@context': 'https://schema.org',
        '@type': 'JobPosting',
        'title': job.title,
        'description': escape(description).replace('\n', '<br>'),
        'datePosted': job.published_at.date().isoformat(),
        'hiringOrganization': {'@type': 'Organization', 'name': job.company_name},
        'jobLocation': {
            '@type': 'Place',
            'address': {'@type': 'PostalAddress', 'addressLocality': locality, 'addressCountry': job.country},
        },
        'url': canonical,
        'identifier': {'@type': 'PropertyValue', 'name': job.company_name, 'value': str(job.pk)},
    }
    if job.expires_at:
        data['validThrough'] = job.expires_at.isoformat()
    return json.dumps(data, ensure_ascii=False).translate({60: r'\u003c', 62: r'\u003e', 38: r'\u0026'})


@require_safe
def job_detail(request, pk):
    job = get_object_or_404(_jobs(), pk=pk)
    description = job.description_text or unescape(strip_tags(strip_spaces_between_tags(job.description_html))) or job.summary
    canonical = public_url(request, 'public-job', (job.pk,))
    apply_url = _http_url(
        f'{settings.FRONTEND_URL.rstrip("/")}/offre/{job.pk}'
        if job.apply_method == Job.ApplyMethod.INTERNAL else job.apply_url
    )
    return render(request, 'web/public_job.html', {
        'job': job,
        'description': description,
        'canonical': canonical,
        'apply_url': apply_url,
        'source_url': _http_url(job.provider.attribution_url) if job.provider_id else '',
        'posting': _posting(job, description, canonical, apply_url),
    })


@require_safe
def robots(request):
    if not indexing_enabled():
        return HttpResponse('User-agent: *\nDisallow: /\n', content_type='text/plain; charset=utf-8')
    return HttpResponse(
        f"User-agent: *\nAllow: /\nSitemap: {public_url(request, 'discovery-sitemap')}\n",
        content_type='text/plain; charset=utf-8',
    )


@require_safe
def agents(request):
    lines = ['# Kenno', '', '> Plateforme de recherche d’emploi et de recrutement.', '', '## Pages publiques', '']
    for label, name in (('Offres publiques', 'public-jobs'), ('Entreprises qui recrutent', 'public-companies'),
                        ('Espace entreprises', 'entreprises-home'),
                        ('Centre d’aide', 'entreprises-help')):
        lines.append(f'- [{label}]({public_url(request, name)})')
    lines.extend(('', f"Sitemap XML : {public_url(request, 'discovery-sitemap')}", ''))
    return HttpResponse('\n'.join(lines), content_type='text/plain; charset=utf-8')


@require_safe
def sitemap(request):
    maps = [public_url(request, 'discovery-sitemap-pages')]
    for queryset, name in ((_jobs(), 'discovery-sitemap-jobs'), (_companies(), 'discovery-sitemap-companies')):
        pages = Paginator(queryset, SITEMAP_SIZE, allow_empty_first_page=False).page_range
        maps.extend(public_url(request, name, (page,)) for page in pages)
    return render(request, 'web/sitemap_index.xml', {'maps': maps}, content_type='application/xml')


@require_safe
def sitemap_pages(request):
    urls = [{'loc': public_url(request, name)} for name in PUBLIC_PAGES]
    return render(request, 'web/sitemap_urls.xml', {'urls': urls}, content_type='application/xml')


@require_safe
def sitemap_jobs(request, page):
    jobs = _jobs().select_related(None).only('pk', 'updated_at')
    records = _page(jobs, page, SITEMAP_SIZE)
    urls = [{'loc': public_url(request, 'public-job', (job.pk,)), 'lastmod': job.updated_at.isoformat()}
            for job in records]
    return render(request, 'web/sitemap_urls.xml', {'urls': urls}, content_type='application/xml')


@require_safe
def sitemap_companies(request, page):
    records = _page(_companies().only('slug'), page, SITEMAP_SIZE)
    # Changes to an offer can update the employer page without changing Company.updated_at.
    urls = [{'loc': public_url(request, 'public-company', (company.slug,))} for company in records]
    return render(request, 'web/sitemap_urls.xml', {'urls': urls}, content_type='application/xml')
