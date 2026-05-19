"""
FHIR service layer for Dentix.

This module provides the public API for the FHIR module.  All views and
external callers should go through these service functions rather than
calling mappers or bundle_builder directly.

Design principles:
  - Each function accepts a Django model instance (or PK) and returns a
    validated FHIR resource dict or raises a descriptive exception.
  - Database queries are kept here (not in mappers) to keep mappers pure.
  - Errors are surfaced as FHIRServiceError with a human-readable message.
"""

from __future__ import annotations
from typing import Any

from fhir import validators
from fhir import bundle_builder
from fhir.validators import FHIRValidationError
from fhir.resources import (
    patient as patient_mapper,
    practitioner as practitioner_mapper,
    appointment as appointment_mapper,
    encounter as encounter_mapper,
    medication_request as med_request_mapper,
    condition as condition_mapper,
    observation as observation_mapper,
    procedure as procedure_mapper,
)


class FHIRServiceError(Exception):
    """Raised when a FHIR service operation cannot be completed."""
    pass


# ---------------------------------------------------------------------------
# Individual resource getters
# ---------------------------------------------------------------------------

def get_patient_resource(patient_id: str) -> dict:
    """
    Fetch a ClinicPatient by patient_id and return its FHIR Patient resource.

    Args:
        patient_id: the clinic's patient_id string (e.g. "P001")

    Returns:
        Validated FHIR R4 Patient resource dict

    Raises:
        FHIRServiceError: if the patient does not exist or validation fails
    """
    from api.models import ClinicPatient
    try:
        patient = ClinicPatient.objects.get(patient_id=patient_id)
    except ClinicPatient.DoesNotExist:
        raise FHIRServiceError(f"Patient '{patient_id}' not found.")

    return _validated(patient_mapper.to_fhir(patient))


def get_practitioner_resource(user_id: int) -> dict:
    """
    Fetch a ClinicUser by PK and return its FHIR Practitioner resource.

    Args:
        user_id: Django PK of the ClinicUser

    Returns:
        Validated FHIR R4 Practitioner resource dict

    Raises:
        FHIRServiceError: if the user does not exist or validation fails
    """
    from api.models import ClinicUser
    try:
        user = ClinicUser.objects.get(pk=user_id)
    except ClinicUser.DoesNotExist:
        raise FHIRServiceError(f"Practitioner with id={user_id} not found.")

    return _validated(practitioner_mapper.to_fhir(user))


def get_appointment_resource(appointment_id: int) -> dict:
    """
    Fetch an Appointment by PK and return its FHIR Appointment resource.

    Args:
        appointment_id: Django PK of the Appointment

    Returns:
        Validated FHIR R4 Appointment resource dict

    Raises:
        FHIRServiceError: if the appointment does not exist or validation fails
    """
    from api.models import Appointment
    try:
        appt = Appointment.objects.select_related("patient", "doctor").get(
            pk=appointment_id
        )
    except Appointment.DoesNotExist:
        raise FHIRServiceError(f"Appointment with id={appointment_id} not found.")

    return _validated(appointment_mapper.to_fhir(appt))


def get_encounter_resource(examination_id: int) -> dict:
    """
    Fetch an Examination by PK and return its FHIR Encounter resource.

    Args:
        examination_id: Django PK of the medical_records.Examination

    Returns:
        Validated FHIR R4 Encounter resource dict

    Raises:
        FHIRServiceError: if the examination does not exist or validation fails
    """
    from medical_records.models import Examination
    try:
        exam = Examination.objects.select_related(
            "patient", "doctor", "appointment"
        ).get(pk=examination_id)
    except Examination.DoesNotExist:
        raise FHIRServiceError(f"Examination with id={examination_id} not found.")

    return _validated(encounter_mapper.to_fhir(exam))


def get_condition_resource(examination_id: int) -> dict:
    """
    Fetch an Examination by PK and return its FHIR Condition resource.

    Args:
        examination_id: Django PK of the medical_records.Examination

    Returns:
        Validated FHIR R4 Condition resource dict

    Raises:
        FHIRServiceError: if the examination has no diagnosis or does not exist
    """
    from medical_records.models import Examination
    try:
        exam = Examination.objects.select_related("patient", "doctor").get(
            pk=examination_id
        )
    except Examination.DoesNotExist:
        raise FHIRServiceError(f"Examination with id={examination_id} not found.")

    resource = condition_mapper.to_fhir(exam)
    if resource is None:
        raise FHIRServiceError(
            f"Examination {examination_id} has no diagnosis; "
            "cannot generate a Condition resource."
        )
    return _validated(resource)


def get_observation_resource(tooth_exam_id: int) -> dict:
    """
    Fetch a ToothExamination by PK and return its FHIR Observation resource.

    Args:
        tooth_exam_id: Django PK of the medical_records.ToothExamination

    Returns:
        Validated FHIR R4 Observation resource dict

    Raises:
        FHIRServiceError: if the tooth examination does not exist
    """
    from medical_records.models import ToothExamination
    try:
        tooth = ToothExamination.objects.select_related(
            "examination__patient", "examination__doctor"
        ).get(pk=tooth_exam_id)
    except ToothExamination.DoesNotExist:
        raise FHIRServiceError(
            f"ToothExamination with id={tooth_exam_id} not found."
        )

    return _validated(observation_mapper.to_fhir(tooth))


def get_medication_request_resource(prescription_item_id: int) -> dict:
    """
    Fetch a PrescriptionItem by PK and return its FHIR MedicationRequest resource.

    Args:
        prescription_item_id: Django PK of the medical_records.PrescriptionItem

    Returns:
        Validated FHIR R4 MedicationRequest resource dict

    Raises:
        FHIRServiceError: if the item does not exist
    """
    from medical_records.models import PrescriptionItem
    try:
        item = PrescriptionItem.objects.select_related(
            "prescription__patient",
            "prescription__doctor",
            "prescription__examination",
        ).get(pk=prescription_item_id)
    except PrescriptionItem.DoesNotExist:
        raise FHIRServiceError(
            f"PrescriptionItem with id={prescription_item_id} not found."
        )

    return _validated(med_request_mapper.to_fhir(item))


def get_procedure_resource(appointment_id: int) -> dict:
    """
    Fetch an Appointment by PK and return its FHIR Procedure resource.

    Args:
        appointment_id: Django PK of the Appointment

    Returns:
        Validated FHIR R4 Procedure resource dict

    Raises:
        FHIRServiceError: if the appointment has no procedure_type or does not exist
    """
    from api.models import Appointment
    try:
        appt = Appointment.objects.select_related("patient", "doctor").get(
            pk=appointment_id
        )
    except Appointment.DoesNotExist:
        raise FHIRServiceError(f"Appointment with id={appointment_id} not found.")

    resource = procedure_mapper.to_fhir(appt)
    if resource is None:
        raise FHIRServiceError(
            f"Appointment {appointment_id} has no procedure_type; "
            "cannot generate a Procedure resource."
        )
    return _validated(resource)


# ---------------------------------------------------------------------------
# Bundle getters
# ---------------------------------------------------------------------------

def get_patient_bundle(patient_id: str, **kwargs: Any) -> dict:
    """
    Build and return a complete FHIR Bundle for a patient.

    Args:
        patient_id: the clinic's patient_id string
        **kwargs: forwarded to bundle_builder.build_patient_bundle()
                  (include_appointments, include_encounters, etc.)

    Returns:
        Validated FHIR R4 Bundle dict

    Raises:
        FHIRServiceError: if the patient does not exist or bundle validation fails
    """
    from api.models import ClinicPatient
    try:
        patient = ClinicPatient.objects.prefetch_related(
            "appointments__doctor"
        ).get(patient_id=patient_id)
    except ClinicPatient.DoesNotExist:
        raise FHIRServiceError(f"Patient '{patient_id}' not found.")

    bundle = bundle_builder.build_patient_bundle(patient, **kwargs)

    try:
        validators.validate_bundle(bundle)
    except FHIRValidationError as exc:
        raise FHIRServiceError(f"Bundle validation failed: {exc}") from exc

    return bundle


def get_appointment_bundle(appointment_id: int) -> dict:
    """
    Build and return a focused FHIR Bundle for a single Appointment.

    Args:
        appointment_id: Django PK of the Appointment

    Returns:
        Validated FHIR R4 Bundle dict

    Raises:
        FHIRServiceError: if the appointment does not exist
    """
    from api.models import Appointment
    try:
        appt = Appointment.objects.select_related("patient", "doctor").get(
            pk=appointment_id
        )
    except Appointment.DoesNotExist:
        raise FHIRServiceError(f"Appointment with id={appointment_id} not found.")

    bundle = bundle_builder.build_appointment_bundle(appt)

    try:
        validators.validate_bundle(bundle)
    except FHIRValidationError as exc:
        raise FHIRServiceError(f"Bundle validation failed: {exc}") from exc

    return bundle


def get_prescription_bundle(prescription_id: int) -> dict:
    """
    Build and return a FHIR Bundle for a single Prescription.

    Args:
        prescription_id: Django PK of the medical_records.Prescription

    Returns:
        Validated FHIR R4 Bundle dict

    Raises:
        FHIRServiceError: if the prescription does not exist
    """
    from medical_records.models import Prescription
    try:
        prescription = Prescription.objects.select_related(
            "patient", "doctor"
        ).prefetch_related("items").get(pk=prescription_id)
    except Prescription.DoesNotExist:
        raise FHIRServiceError(f"Prescription with id={prescription_id} not found.")

    bundle = bundle_builder.build_prescription_bundle(prescription)

    try:
        validators.validate_bundle(bundle)
    except FHIRValidationError as exc:
        raise FHIRServiceError(f"Bundle validation failed: {exc}") from exc

    return bundle


# ---------------------------------------------------------------------------
# Private helpers
# ---------------------------------------------------------------------------

def _validated(resource: dict) -> dict:
    """Run structural validation and re-raise as FHIRServiceError on failure."""
    try:
        validators.validate(resource)
    except FHIRValidationError as exc:
        raise FHIRServiceError(f"FHIR validation failed: {exc}") from exc
    return resource
