"""Routes du profil candidat, montées sous /api/v1/me/ (avec celles du compte)."""
from django.urls import path
from rest_framework.routers import SimpleRouter

from . import views as v

router = SimpleRouter(trailing_slash=True)
router.register('experiences', v.ExperienceViewSet, basename='me-experience')
router.register('education', v.EducationViewSet, basename='me-education')
router.register('skills', v.SkillViewSet, basename='me-skill')
router.register('cvs', v.CVViewSet, basename='me-cv')
router.register('cv-extractions', v.ExtractionViewSet, basename='me-cv-extraction')
router.register('letters', v.LetterViewSet, basename='me-letter')

urlpatterns = [
    path('profile/', v.ProfileView.as_view(), name='me-profile'),
    path('onboarding/', v.OnboardingView.as_view(), name='me-onboarding'),
    path('preferences/', v.PreferencesView.as_view(), name='me-preferences'),
    path('skills/analysis/', v.SkillAnalysisView.as_view(), name='me-skills-analysis'),
    path('share-links/<str:token>/', v.ShareLinkRevokeView.as_view(), name='me-share-link'),
] + router.urls
