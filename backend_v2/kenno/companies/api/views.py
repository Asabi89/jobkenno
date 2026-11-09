"""
Fiche entreprise publique (/api/v1/companies/{slug}/) : présentation, galerie, offres ouvertes, avis.
Seules les entreprises vérifiées sont visibles. Un avis par candidat, modifiable ; la note moyenne est recalculée
à chaque changement et l'avis est marqué « candidat vérifié » si son auteur a réellement postulé chez elle.
"""
from django.db import transaction
from django.db.models import Avg, Count
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from kenno.candidates.api.views import IsCandidate
from kenno.core import files
from kenno.core.api.errors import Conflict
from kenno.core.api.pagination import Pagination
from kenno.core.api.serializers import StrictModelSerializer
from kenno.jobs.api.serializers import JobListSerializer

from ..models import Company, CompanyRelation, CompanyReview


def public_company(slug):
    return get_object_or_404(Company.objects.select_related('city', 'logo', 'cover', 'career_banner'),
                             slug=slug, status=Company.Status.VERIFIED)


class CompanyOut(serializers.ModelSerializer):
    city = serializers.SerializerMethodField()
    logo_url = serializers.SerializerMethodField()
    cover_url = serializers.SerializerMethodField()
    photos = serializers.SerializerMethodField()
    open_jobs = serializers.SerializerMethodField()
    rating = serializers.FloatField(allow_null=True)
    stars_breakdown = serializers.SerializerMethodField()
    followed = serializers.SerializerMethodField()
    followers = serializers.SerializerMethodField()

    class Meta:
        model = Company
        fields = ['slug', 'name', 'website', 'industry', 'size', 'city', 'description', 'logo_url', 'cover_url',
                  'career_color', 'career_heading', 'career_intro', 'photos', 'open_jobs', 'rating',
                  'reviews_count', 'stars_breakdown', 'followed', 'followers', 'verified_at']

    def _url(self, f):
        return files.signed_url(f, self.context.get('request'), download=False) if f else None

    def get_city(self, c) -> dict | None:
        return {'insee': c.city.insee, 'name': c.city.name, 'department': c.city.department} if c.city else None

    def get_logo_url(self, c) -> str | None:
        return self._url(c.logo)

    def get_cover_url(self, c) -> str | None:
        return self._url(c.cover or c.career_banner)

    def get_photos(self, c) -> list[dict]:
        return [{'id': str(p.pk), 'url': self._url(p.file), 'caption': p.caption}
                for p in c.photos.select_related('file')]

    def get_open_jobs(self, c) -> int:
        from kenno.jobs.search import visible_jobs
        return visible_jobs().filter(company=c).count()

    def get_stars_breakdown(self, c) -> dict:
        rows = (c.reviews.filter(status=CompanyReview.Status.VISIBLE).values('stars')
                .annotate(n=Count('id')))
        out = {str(i): 0 for i in range(1, 6)}
        out.update({str(r['stars']): r['n'] for r in rows})
        return out

    def get_followed(self, c) -> bool:
        user = self.context['request'].user
        return bool(user.is_authenticated and CompanyRelation.objects.filter(
            user=user, company=c, kind=CompanyRelation.Kind.FOLLOW).exists())

    def get_followers(self, c) -> int:
        return c.relations.filter(kind=CompanyRelation.Kind.FOLLOW).count()


class ReviewSerializer(StrictModelSerializer):
    author_name = serializers.SerializerMethodField()
    mine = serializers.SerializerMethodField()

    class Meta:
        model = CompanyReview
        fields = ['id', 'stars', 'title', 'body', 'role', 'tags', 'verified_applicant', 'author_name', 'mine',
                  'created_at', 'updated_at']
        read_only_fields = ['id', 'verified_applicant', 'author_name', 'mine', 'created_at', 'updated_at']

    def get_author_name(self, r) -> str:
        """Prénom + initiale : un avis reste public sans exposer l'identité complète."""
        first, last = r.author.first_name, r.author.last_name
        return f'{first} {last[:1]}.'.strip() if first else 'Candidat'

    def get_mine(self, r) -> bool:
        return r.author_id == self.context['request'].user.pk

    def validate_stars(self, value):
        if not 1 <= value <= 5:
            raise serializers.ValidationError('Note de 1 à 5.')
        return value

    def validate_tags(self, value):
        if not isinstance(value, list) or len(value) > 8 or any(not isinstance(t, str) or len(t) > 40
                                                                 for t in value):
            raise serializers.ValidationError('8 étiquettes au plus, 40 caractères chacune.')
        return value


def refresh_rating(company):
    agg = company.reviews.filter(status=CompanyReview.Status.VISIBLE).aggregate(avg=Avg('stars'), n=Count('id'))
    company.rating = round(agg['avg'], 1) if agg['avg'] is not None else None
    company.reviews_count = agg['n']
    company.save(update_fields=['rating', 'reviews_count', 'updated_at'])


def has_applied(user, company):
    from kenno.applications.models import Application
    return Application.objects.filter(candidate=user, job__company=company).exists()


class CompanyView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(responses={200: CompanyOut})
    def get(self, request, slug):
        return Response(CompanyOut(public_company(slug), context={'request': request}).data)


class CompanyJobsView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(responses={200: JobListSerializer(many=True)})
    def get(self, request, slug):
        from kenno.jobs.api.views import list_context
        from kenno.jobs.search import search
        company = public_company(slug)
        qs, _ = search(request.user, {'company': company.slug, 'sort': 'recent'})
        pager = Pagination()
        page = pager.paginate_queryset(qs.prefetch_related('skills'), request, view=self)
        return pager.get_paginated_response(JobListSerializer(page, many=True,
                                                              context=list_context(request, page)).data)


class ReviewsView(APIView):
    def get_permissions(self):
        return [AllowAny()] if self.request.method == 'GET' else [IsCandidate()]

    @extend_schema(responses={200: ReviewSerializer(many=True)})
    def get(self, request, slug):
        company = public_company(slug)
        qs = company.reviews.filter(status=CompanyReview.Status.VISIBLE).select_related('author')
        pager = Pagination()
        page = pager.paginate_queryset(qs, request, view=self)
        return pager.get_paginated_response(ReviewSerializer(page, many=True, context={'request': request}).data)

    @extend_schema(request=ReviewSerializer, responses={201: ReviewSerializer})
    def post(self, request, slug):
        company = public_company(slug)
        data = ReviewSerializer(data=request.data, context={'request': request})
        data.is_valid(raise_exception=True)
        if CompanyReview.objects.filter(company=company, author=request.user).exists():
            raise Conflict('Vous avez déjà donné votre avis ; modifiez-le.')
        with transaction.atomic():
            review = data.save(company=company, author=request.user,
                               verified_applicant=has_applied(request.user, company))
            refresh_rating(company)
        return Response(ReviewSerializer(review, context={'request': request}).data,
                        status=status.HTTP_201_CREATED)


class MyReviewView(APIView):
    """Mon avis sur cette entreprise : lire, modifier, supprimer."""
    permission_classes = [IsCandidate]

    def _review(self, request, slug):
        return get_object_or_404(CompanyReview, company=public_company(slug), author=request.user)

    @extend_schema(responses={200: ReviewSerializer})
    def get(self, request, slug):
        return Response(ReviewSerializer(self._review(request, slug), context={'request': request}).data)

    @extend_schema(request=ReviewSerializer, responses={200: ReviewSerializer})
    def patch(self, request, slug):
        review = self._review(request, slug)
        data = ReviewSerializer(review, data=request.data, partial=True, context={'request': request})
        data.is_valid(raise_exception=True)
        with transaction.atomic():
            data.save()
            refresh_rating(review.company)
        return Response(data.data)

    @extend_schema(responses={204: None})
    def delete(self, request, slug):
        review = self._review(request, slug)
        with transaction.atomic():
            company = review.company
            review.delete()
            refresh_rating(company)
        return Response(status=status.HTTP_204_NO_CONTENT)
