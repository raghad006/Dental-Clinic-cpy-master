"""
FHIR REST serializers for Dentix.

These DRF serializers wrap the FHIR resource mapper functions and expose them
as DRF-compatible serializer classes.  They are intentionally read-only (no
write support) because FHIR resources are derived views of the existing data —
the source of truth remains the existing Django models.

Usage in a view:
    from fhir.serializers import FHIRPatientSerializer
    serializer = FHIRPatientSerializer(patient_instance)
    return Response(serializer.data)
"""

from __future__ import annotations
from typing import Any

from rest_framework import serializers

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
from fhir import validators


class _BaseFHIRSerializer(serializers.BaseSerializer):
    """
    Abstract base for all FHIR serializers.

    Subclasses must implement `_to_fhir(instance)` which returns a raw dict.
    The base class handles validation and read-only enforcement.
    """

    def _to_fhir(self, instance: Any) -> dict:
        raise NotImplementedError

    def to_representation(self, instance: Any) -> dict:
        """Convert a Django model instance to a validated FHIR resource dict."""
        resource = self._to_fhir(instance)
        # Run structural validation; raises FHIRValidationError on failure
        validators.validate(resource)
        return resource

    def to_internal_value(self, data: Any) -> Any:
        # FHIR resources are read-only in this implementation.
        raise serializers.ValidationError(
            "FHIR resources are read-only. Modify data through the existing API."
        )

    def update(self, instance: Any, validated_data: Any) -> Any:
        raise NotImplementedError("FHIR serializers are read-only.")

    def create(self, validated_data: Any) -> Any:
        raise NotImplementedError("FHIR serializers are read-only.")


class FHIRPatientSerializer(_BaseFHIRSerializer):
    """Serializes a ClinicPatient instance as a FHIR R4 Patient resource."""

    def _to_fhir(self, instance: Any) -> dict:
        return patient_mapper.to_fhir(instance)


class FHIRPractitionerSerializer(_BaseFHIRSerializer):
    """Serializes a ClinicUser instance as a FHIR R4 Practitioner resource."""

    def _to_fhir(self, instance: Any) -> dict:
        return practitioner_mapper.to_fhir(instance)


class FHIRAppointmentSerializer(_BaseFHIRSerializer):
    """Serializes an Appointment instance as a FHIR R4 Appointment resource."""

    def _to_fhir(self, instance: Any) -> dict:
        return appointment_mapper.to_fhir(instance)


class FHIREncounterSerializer(_BaseFHIRSerializer):
    """Serializes an Examination instance as a FHIR R4 Encounter resource."""

    def _to_fhir(self, instance: Any) -> dict:
        return encounter_mapper.to_fhir(instance)


class FHIRMedicationRequestSerializer(_BaseFHIRSerializer):
    """Serializes a PrescriptionItem instance as a FHIR R4 MedicationRequest."""

    def _to_fhir(self, instance: Any) -> dict:
        return med_request_mapper.to_fhir(instance)


class FHIRConditionSerializer(_BaseFHIRSerializer):
    """Serializes an Examination instance as a FHIR R4 Condition resource."""

    def _to_fhir(self, instance: Any) -> dict:
        resource = condition_mapper.to_fhir(instance)
        if resource is None:
            raise serializers.ValidationError(
                "Cannot generate a Condition resource: examination has no diagnosis."
            )
        return resource


class FHIRObservationSerializer(_BaseFHIRSerializer):
    """Serializes a ToothExamination instance as a FHIR R4 Observation resource."""

    def _to_fhir(self, instance: Any) -> dict:
        return observation_mapper.to_fhir(instance)


class FHIRProcedureSerializer(_BaseFHIRSerializer):
    """Serializes an Appointment instance as a FHIR R4 Procedure resource."""

    def _to_fhir(self, instance: Any) -> dict:
        resource = procedure_mapper.to_fhir(instance)
        if resource is None:
            raise serializers.ValidationError(
                "Cannot generate a Procedure resource: appointment has no procedure_type."
            )
        return resource


class FHIRBundleSerializer(serializers.Serializer):
    """
    Read-only serializer for a pre-built FHIR Bundle dict.

    The bundle is already a plain dict produced by bundle_builder; this
    serializer simply validates and passes it through.
    """

    def to_representation(self, bundle: dict) -> dict:
        validators.validate_bundle(bundle)
        return bundle
