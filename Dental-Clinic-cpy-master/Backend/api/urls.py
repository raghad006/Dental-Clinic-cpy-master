# api/urls.py
from django.urls import path, include
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenRefreshView
from .views import (
    ClinicUserRegisterView,
    PatientRegisterView,
    StaffTokenObtainPairView,
    PatientTokenObtainPairView,
    PatientTokenRefreshView,
    ClinicPatientListView,
    ClinicPatientCreateView,
    ClinicPatientRetrieveUpdateView,
    DoctorListView,
    AppointmentViewSet,
    ClinicPatientMedicalRecordView,
    PrescriptionCreateView,
    get_available_time_slots,
    check_time_slot_availability,
    get_doctor_availability,
    PrescriptionSendWhatsAppView,
    PrescriptionApprovalDetailView,
    PrescriptionApproveView,
    PrescriptionInventoryCheckView,
    PrescriptionAlternativesView,
)   
from . import views
from .views import StartExaminationView , DentalExaminationListView , SaveDentalChartView
from examinations.views import DentalExaminationViewSet 
# ---------------- Router for appointments ----------------
router = DefaultRouter()
router.register(r"appointments", AppointmentViewSet, basename="appointments")

router.register(r"dental-examinations", DentalExaminationViewSet, basename="dental-examinations")


urlpatterns = [
    path('examinations/dental-examinations/<int:examination_id>/save-chart/', SaveDentalChartView.as_view(), name='save-dental-chart'),
    path('examinations/start-examination/', StartExaminationView.as_view(), name='start-examination'),
    path('examinations/dental-examinations/<int:examination_id>/', DentalExaminationListView.as_view(), name='dental-examinations-detail'),
    # ---------------- Staff Registration & Login ----------------
    path("register/staff/", ClinicUserRegisterView.as_view(), name="register-staff"),
    path("login/staff/", StaffTokenObtainPairView.as_view(), name="login-staff"),
    path("login/staff/refresh/", TokenRefreshView.as_view(), name="login-staff-refresh"),

    # ---------------- Patient Registration & Login ----------------
    path("register/patient/", PatientRegisterView.as_view(), name="register-patient"),
    path("login/patient/", PatientTokenObtainPairView.as_view(), name="login-patient"),
    path("login/patient/refresh/", PatientTokenRefreshView.as_view(), name="login-patient-refresh"),

    # ---------------- Clinic Patients ----------------
    path("clinic-patients/", ClinicPatientListView.as_view(), name="clinic-patient-list"),
    path("clinic-patient/add/", ClinicPatientCreateView.as_view(), name="clinic-patient-add"),
    path("clinic-patient/<str:patient_id>/",ClinicPatientRetrieveUpdateView.as_view(),name="clinic-patient-detail",
    ),
    path('clinic-patient/<str:patient_id>/medical-record/', ClinicPatientMedicalRecordView.as_view(), name='clinic-patient-medical-record'),
    path('clinic-patient/<str:patient_id>/prescriptions/', PrescriptionCreateView.as_view(), name='prescription-create'),
    path('prescriptions/<int:pk>/send-to-pharmacy/', views.PrescriptionSendToPharmacyView.as_view(), name='prescription-send-to-pharmacy'),
    path('prescriptions/<int:pk>/sync-pharmacy-status/', views.PrescriptionSyncPharmacyStatusView.as_view(), name='prescription-sync-pharmacy-status'),
    path('prescriptions/<int:pk>/dispense/', views.PrescriptionDispenseView.as_view(), name='prescription-dispense'),
    path('prescriptions/<int:pk>/send-whatsapp/', PrescriptionSendWhatsAppView.as_view(), name='prescription-send-whatsapp'),
    path('prescriptions/<int:pk>/', views.PrescriptionDetailView.as_view()),  # detail/update/delete
    # WhatsApp approval (public — no auth)
    path('prescriptions/approve/<uuid:token>/', PrescriptionApprovalDetailView.as_view(), name='prescription-approval-detail'),
    path('prescriptions/approve/<uuid:token>/action/', PrescriptionApproveView.as_view(), name='prescription-approve-action'),
    # Inventory check
    path('prescriptions/check-inventory/', PrescriptionInventoryCheckView.as_view(), name='prescription-check-inventory'),
    # SNOMED alternatives (used by pharmacy substitute modal)
    path('prescriptions/alternatives/', PrescriptionAlternativesView.as_view(), name='prescription-alternatives'),
    # ---------------- Doctors ----------------

    path("staff/", DoctorListView.as_view(), name="doctor-list"),

    # ---------------- Time Slot Endpoints ----------------
    path("time-slots/available/", get_available_time_slots, name="time-slots-available"),
    path("time-slots/check/", check_time_slot_availability, name="check-time-slot"),
    path("doctors/<int:doctor_id>/availability/", get_doctor_availability, name="doctor-availability"),

    path("", include(router.urls)),


]
