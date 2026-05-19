"""
FHIR R4 URL configuration for Dentix.

All routes are prefixed with /api/fhir/ in the root urls.py.
Resource type names follow FHIR R4 conventions (PascalCase).

Individual resources
--------------------
GET /api/fhir/Patient/{patient_id}/
GET /api/fhir/Practitioner/{user_id}/
GET /api/fhir/Appointment/{appointment_id}/
GET /api/fhir/Encounter/{examination_id}/
GET /api/fhir/Condition/{examination_id}/
GET /api/fhir/Procedure/{appointment_id}/
GET /api/fhir/Observation/{tooth_exam_id}/
GET /api/fhir/MedicationRequest/{item_id}/

Bundles
-------
GET /api/fhir/Bundle/Patient/{patient_id}/
GET /api/fhir/Bundle/Appointment/{appointment_id}/
"""

from django.urls import path
from fhir import views

urlpatterns = [
    # --- Individual FHIR resources ---
    path(
        "Patient/<str:patient_id>/",
        views.patient_view,
        name="fhir-patient",
    ),
    path(
        "Practitioner/<int:user_id>/",
        views.practitioner_view,
        name="fhir-practitioner",
    ),
    path(
        "Appointment/<int:appointment_id>/",
        views.appointment_view,
        name="fhir-appointment",
    ),
    path(
        "Encounter/<int:examination_id>/",
        views.encounter_view,
        name="fhir-encounter",
    ),
    path(
        "Condition/<int:examination_id>/",
        views.condition_view,
        name="fhir-condition",
    ),
    path(
        "Procedure/<int:appointment_id>/",
        views.procedure_view,
        name="fhir-procedure",
    ),
    path(
        "Observation/<int:tooth_exam_id>/",
        views.observation_view,
        name="fhir-observation",
    ),
    path(
        "MedicationRequest/<int:item_id>/",
        views.medication_request_view,
        name="fhir-medication-request",
    ),

    # --- Bundle endpoints ---
    path(
        "Bundle/Patient/<str:patient_id>/",
        views.bundle_patient_view,
        name="fhir-bundle-patient",
    ),
    path(
        "Bundle/Appointment/<int:appointment_id>/",
        views.bundle_appointment_view,
        name="fhir-bundle-appointment",
    ),
]
