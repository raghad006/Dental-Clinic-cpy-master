# medical_record/urls.py
from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import ExaminationViewSet # You'll need a simple ViewSet in views.py

router = DefaultRouter()
router.register(r'examinations', ExaminationViewSet)

urlpatterns = [
    path('', include(router.urls)),
] 