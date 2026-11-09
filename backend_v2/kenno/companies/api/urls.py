from django.urls import path

from . import views as v

urlpatterns = [
    path('<slug:slug>/', v.CompanyView.as_view(), name='company'),
    path('<slug:slug>/jobs/', v.CompanyJobsView.as_view(), name='company-jobs'),
    path('<slug:slug>/reviews/', v.ReviewsView.as_view(), name='company-reviews'),
    path('<slug:slug>/reviews/mine/', v.MyReviewView.as_view(), name='company-review-mine'),
]
