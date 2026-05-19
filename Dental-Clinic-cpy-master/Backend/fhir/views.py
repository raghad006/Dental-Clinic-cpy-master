"""
FHIR R4 API views for Dentix.

All endpoints are read-only (GET).  They delegate to fhir.services which
handles DB queries, mapping, and validation.  Existing API endpoints are
completely unaffected — these live under /api/fhir/ only.

Endpoints
---------
GET /api/fhir/Patient/{patient_id}/
GET /api/fhir/Practitioner/{user_id}/
GET /api/fhir/Appointment/{appointment_id}/
GET /api/fhir/Encounter/{examination_id}/
GET /api/fhir/Condition/{examination_id}/
GET /api/fhir/Procedure/{appointment_id}/
GET /api/fhir/Observation/{tooth_exam_id}/
GET /api/fhir/MedicationRequest/{item_id}/
GET /api/fhir/Bundle/Patient/{patient_id}/
GET /api/fhir/Bundle/Appointment/{appointment_id}/

All responses use Content-Type: application/fhir+json (FHIR R4 media type).
"""

from __future__ import annotations

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework import status

from fhir import validators
from fhir.validators import FHIRValidationError
from fhir.services import (
    FHIRServiceError,
    get_patient_resource,
    get_practitioner_resource,
    get_appointment_resource,
    get_encounter_resource,
    get_condition_resource,
    get_procedure_resource,
    get_observation_resource,
    get_medication_request_resource,
    get_patient_bundle,
    get_appointment_bundle,
)

# FHIR R4 media type — returned in Content-Type header on all responses
FHIR_CONTENT_TYPE = "application/fhir+json"


# ---------------------------------------------------------------------------
# Helper
# ---------------------------------------------------------------------------

def _fhir_response(data: dict, http_status: int = status.HTTP_200_OK) -> Response:
    """Validate and return a DRF Response with the FHIR content type header."""
    if status.HTTP_200_OK <= http_status < status.HTTP_300_MULTIPLE_CHOICES:
        try:
            _validate_fhir_payload(data)
        except FHIRValidationError as exc:
            return _validation_error_response(exc)

    response = Response(data, status=http_status)
    response["Content-Type"] = FHIR_CONTENT_TYPE
    return response


def _validate_fhir_payload(data: dict) -> None:
    """Validate generated FHIR resources immediately before the API response."""
    if data.get("resourceType") == "Bundle":
        validators.validate_bundle(data)
    else:
        validators.validate(data)


def _validation_error_response(exc: FHIRValidationError) -> Response:
    """Return validation details as a FHIR OperationOutcome with HTTP 400."""
    outcome = {
        "resourceType": "OperationOutcome",
        "issue": [
            {
                "severity": "error",
                "code": "invalid",
                "diagnostics": str(exc),
            }
        ],
    }
    response = Response(outcome, status=status.HTTP_400_BAD_REQUEST)
    response["Content-Type"] = FHIR_CONTENT_TYPE
    return response


def _error_response(message: str, http_status: int) -> Response:
    """
    Return a FHIR-style OperationOutcome error response.

    OperationOutcome is the standard FHIR error envelope.
    """
    outcome = {
        "resourceType": "OperationOutcome",
        "issue": [
            {
                "severity": "error",
                "code": "processing",
                "diagnostics": message,
            }
        ],
    }
    response = Response(outcome, status=http_status)
    response["Content-Type"] = FHIR_CONTENT_TYPE
    return response


# ---------------------------------------------------------------------------
# Individual resource endpoints
# ---------------------------------------------------------------------------

@api_view(["GET"])
@permission_classes([AllowAny])
def patient_view(request: Request, patient_id: str) -> Response:
    """
    GET /api/fhir/Patient/{patient_id}/

    Returns a FHIR R4 Patient resource for the given clinic patient_id (MRN).
    """
    try:
        resource = get_patient_resource(patient_id)
    except FHIRServiceError as exc:
        code = status.HTTP_404_NOT_FOUND if "not found" in str(exc).lower() else status.HTTP_400_BAD_REQUEST
        return _error_response(str(exc), code)
    except Exception as exc:
        return _error_response(f"Internal error: {exc}", status.HTTP_500_INTERNAL_SERVER_ERROR)

    return _fhir_response(resource)


@api_view(["GET"])
@permission_classes([AllowAny])
def practitioner_view(request: Request, user_id: int) -> Response:
    """
    GET /api/fhir/Practitioner/{user_id}/

    Returns a FHIR R4 Practitioner resource for the given ClinicUser id.
    """
    try:
        resource = get_practitioner_resource(user_id)
    except FHIRServiceError as exc:
        code = status.HTTP_404_NOT_FOUND if "not found" in str(exc).lower() else status.HTTP_400_BAD_REQUEST
        return _error_response(str(exc), code)
    except Exception as exc:
        return _error_response(f"Internal error: {exc}", status.HTTP_500_INTERNAL_SERVER_ERROR)

    return _fhir_response(resource)


@api_view(["GET"])
@permission_classes([AllowAny])
def appointment_view(request: Request, appointment_id: int) -> Response:
    """
    GET /api/fhir/Appointment/{appointment_id}/

    Returns a FHIR R4 Appointment resource for the given Appointment id.
    """
    try:
        resource = get_appointment_resource(appointment_id)
    except FHIRServiceError as exc:
        code = status.HTTP_404_NOT_FOUND if "not found" in str(exc).lower() else status.HTTP_400_BAD_REQUEST
        return _error_response(str(exc), code)
    except Exception as exc:
        return _error_response(f"Internal error: {exc}", status.HTTP_500_INTERNAL_SERVER_ERROR)

    return _fhir_response(resource)


@api_view(["GET"])
@permission_classes([AllowAny])
def encounter_view(request: Request, examination_id: int) -> Response:
    """
    GET /api/fhir/Encounter/{examination_id}/

    Returns a FHIR R4 Encounter resource for the given Examination id.
    """
    try:
        resource = get_encounter_resource(examination_id)
    except FHIRServiceError as exc:
        code = status.HTTP_404_NOT_FOUND if "not found" in str(exc).lower() else status.HTTP_400_BAD_REQUEST
        return _error_response(str(exc), code)
    except Exception as exc:
        return _error_response(f"Internal error: {exc}", status.HTTP_500_INTERNAL_SERVER_ERROR)

    return _fhir_response(resource)


@api_view(["GET"])
@permission_classes([AllowAny])
def condition_view(request: Request, examination_id: int) -> Response:
    """
    GET /api/fhir/Condition/{examination_id}/

    Returns a FHIR R4 Condition resource derived from the Examination diagnosis.
    """
    try:
        resource = get_condition_resource(examination_id)
    except FHIRServiceError as exc:
        code = status.HTTP_404_NOT_FOUND if "not found" in str(exc).lower() else status.HTTP_400_BAD_REQUEST
        return _error_response(str(exc), code)
    except Exception as exc:
        return _error_response(f"Internal error: {exc}", status.HTTP_500_INTERNAL_SERVER_ERROR)

    return _fhir_response(resource)


@api_view(["GET"])
@permission_classes([AllowAny])
def procedure_view(request: Request, appointment_id: int) -> Response:
    """
    GET /api/fhir/Procedure/{appointment_id}/

    Returns a FHIR R4 Procedure resource derived from the Appointment procedure_type.
    """
    try:
        resource = get_procedure_resource(appointment_id)
    except FHIRServiceError as exc:
        code = status.HTTP_404_NOT_FOUND if "not found" in str(exc).lower() else status.HTTP_400_BAD_REQUEST
        return _error_response(str(exc), code)
    except Exception as exc:
        return _error_response(f"Internal error: {exc}", status.HTTP_500_INTERNAL_SERVER_ERROR)

    return _fhir_response(resource)


@api_view(["GET"])
@permission_classes([AllowAny])
def observation_view(request: Request, tooth_exam_id: int) -> Response:
    """
    GET /api/fhir/Observation/{tooth_exam_id}/

    Returns a FHIR R4 Observation resource for the given ToothExamination id.
    """
    try:
        resource = get_observation_resource(tooth_exam_id)
    except FHIRServiceError as exc:
        code = status.HTTP_404_NOT_FOUND if "not found" in str(exc).lower() else status.HTTP_400_BAD_REQUEST
        return _error_response(str(exc), code)
    except Exception as exc:
        return _error_response(f"Internal error: {exc}", status.HTTP_500_INTERNAL_SERVER_ERROR)

    return _fhir_response(resource)


@api_view(["GET"])
@permission_classes([AllowAny])
def medication_request_view(request: Request, item_id: int) -> Response:
    """
    GET /api/fhir/MedicationRequest/{item_id}/

    Returns a FHIR R4 MedicationRequest resource for the given PrescriptionItem id.
    """
    try:
        resource = get_medication_request_resource(item_id)
    except FHIRServiceError as exc:
        code = status.HTTP_404_NOT_FOUND if "not found" in str(exc).lower() else status.HTTP_400_BAD_REQUEST
        return _error_response(str(exc), code)
    except Exception as exc:
        return _error_response(f"Internal error: {exc}", status.HTTP_500_INTERNAL_SERVER_ERROR)

    return _fhir_response(resource)


# ---------------------------------------------------------------------------
# Bundle endpoints
# ---------------------------------------------------------------------------

@api_view(["GET"])
@permission_classes([AllowAny])
def bundle_patient_view(request: Request, patient_id: str) -> Response:
    """
    GET /api/fhir/Bundle/Patient/{patient_id}/

    Returns a FHIR R4 collection Bundle with all clinical resources for a patient.

    Optional query params (all default to true):
      ?appointments=false
      ?encounters=false
      ?conditions=false
      ?observations=false
      ?medications=false
      ?procedures=false
    """
    def _bool(param: str) -> bool:
        return request.query_params.get(param, "true").lower() != "false"

    try:
        bundle = get_patient_bundle(
            patient_id,
            include_appointments=_bool("appointments"),
            include_encounters=_bool("encounters"),
            include_conditions=_bool("conditions"),
            include_observations=_bool("observations"),
            include_medications=_bool("medications"),
            include_procedures=_bool("procedures"),
        )
    except FHIRServiceError as exc:
        code = status.HTTP_404_NOT_FOUND if "not found" in str(exc).lower() else status.HTTP_400_BAD_REQUEST
        return _error_response(str(exc), code)
    except Exception as exc:
        return _error_response(f"Internal error: {exc}", status.HTTP_500_INTERNAL_SERVER_ERROR)

    return _fhir_response(bundle)


@api_view(["GET"])
@permission_classes([AllowAny])
def bundle_appointment_view(request: Request, appointment_id: int) -> Response:
    """
    GET /api/fhir/Bundle/Appointment/{appointment_id}/

    Returns a focused FHIR R4 Bundle for a single appointment visit.
    Includes: Patient, Practitioner, Appointment, Procedure.
    """
    try:
        bundle = get_appointment_bundle(appointment_id)
    except FHIRServiceError as exc:
        code = status.HTTP_404_NOT_FOUND if "not found" in str(exc).lower() else status.HTTP_400_BAD_REQUEST
        return _error_response(str(exc), code)
    except Exception as exc:
        return _error_response(f"Internal error: {exc}", status.HTTP_500_INTERNAL_SERVER_ERROR)

    return _fhir_response(bundle)
