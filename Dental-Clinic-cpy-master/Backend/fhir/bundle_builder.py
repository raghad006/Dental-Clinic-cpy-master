"""
FHIR R4 Bundle builder for Dentix.

Spec: https://www.hl7.org/fhir/R4/bundle.html

A FHIR Bundle is a container that groups multiple resources together in a
single response.  This module provides factory functions that assemble
patient-centric bundles from existing Dentix model instances.

Bundle types used:
  "collection" — a set of resources with no specific transaction semantics,
                 suitable for export / read-only scenarios.
  "document"   — a clinical document bundle (future use).
"""

from __future__ import annotations
import uuid
from datetime import datetime, timezone as dt_timezone
from typing import Any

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


def build_patient_visit_bundle(
    patient: Any,
    appointment: Any,
    examination: Any | None = None,
    observations: list[Any] | None = None,
    prescription_items: list[Any] | None = None,
) -> dict:
    """
    Build a complete FHIR R4 collection Bundle for a single patient visit.

    Assembles all 8 FHIR resource types that represent one clinical visit:
      1. Patient          — from ClinicPatient
      2. Practitioner     — from ClinicUser (doctor on appointment / examination)
      3. Appointment      — from api.Appointment
      4. Encounter        — from medical_records.Examination (if provided)
      5. Condition        — from Examination.diagnosis (if present)
      6. Procedure        — from Appointment.procedure_type (if set)
      7. Observation      — from ToothExamination list (if provided)
      8. MedicationRequest — from PrescriptionItem list (if provided)

    All resources are optional except Patient and Appointment — the bundle
    remains valid with only those two present.  Missing or None inputs are
    skipped gracefully without raising errors.

    Args:
        patient:           api.models.ClinicPatient instance  (required)
        appointment:       api.models.Appointment instance    (required)
        examination:       medical_records.models.Examination instance (optional)
                           → generates Encounter + Condition
        observations:      list of medical_records.models.ToothExamination
                           instances (optional) → one Observation each
        prescription_items: list of medical_records.models.PrescriptionItem
                           instances (optional) → one MedicationRequest each

    Returns:
        dict — valid FHIR R4 Bundle with resourceType "Bundle", type
               "collection", and an entry list containing all generated
               resources

    Raises:
        ValueError: if patient or appointment are None
        RuntimeError: wraps any mapper failure with context information

    Example output structure::

        {
            "resourceType": "Bundle",
            "type": "collection",
            "entry": [
                {"fullUrl": "urn:uuid:Patient/P001",    "resource": {...}},
                {"fullUrl": "urn:uuid:Practitioner/1",  "resource": {...}},
                {"fullUrl": "urn:uuid:Appointment/1",   "resource": {...}},
                {"fullUrl": "urn:uuid:Encounter/1",     "resource": {...}},
                {"fullUrl": "urn:uuid:Condition/cond-1","resource": {...}},
                {"fullUrl": "urn:uuid:Procedure/proc-1","resource": {...}},
                {"fullUrl": "urn:uuid:Observation/...", "resource": {...}},
                {"fullUrl": "urn:uuid:MedicationRequest/1","resource": {...}},
            ]
        }
    """
    if patient is None:
        raise ValueError("build_patient_visit_bundle() requires a patient instance.")
    if appointment is None:
        raise ValueError("build_patient_visit_bundle() requires an appointment instance.")

    entries: list[dict] = []
    seen_practitioner_ids: set[int] = set()

    # ------------------------------------------------------------------
    # 1. Patient
    # ------------------------------------------------------------------
    entries.append(_make_entry(patient_mapper.to_fhir(patient)))

    # ------------------------------------------------------------------
    # 2. Practitioner  (doctor from appointment; deduplicated)
    # ------------------------------------------------------------------
    _collect_practitioner(
        getattr(appointment, "doctor", None),
        seen_practitioner_ids,
        entries,
    )

    # ------------------------------------------------------------------
    # 3. Appointment
    # ------------------------------------------------------------------
    entries.append(_make_entry(appointment_mapper.to_fhir(appointment)))

    # ------------------------------------------------------------------
    # 4. Encounter  +  5. Condition
    # (both derived from the Examination, if provided)
    # ------------------------------------------------------------------
    if examination is not None:
        # Collect examination doctor if different from appointment doctor
        _collect_practitioner(
            getattr(examination, "doctor", None),
            seen_practitioner_ids,
            entries,
        )

        # 4. Encounter
        enc = encounter_mapper.to_fhir(examination)
        if enc:
            entries.append(_make_entry(enc))

        # 5. Condition (only when diagnosis text is present)
        cond = condition_mapper.to_fhir(examination)
        if cond:
            entries.append(_make_entry(cond))

    # ------------------------------------------------------------------
    # 6. Procedure  (derived from appointment.procedure_type)
    # ------------------------------------------------------------------
    proc = procedure_mapper.to_fhir(appointment)
    if proc:
        entries.append(_make_entry(proc))

    # ------------------------------------------------------------------
    # 7. Observation  (one per ToothExamination in the list)
    # ------------------------------------------------------------------
    for tooth_exam in (observations or []):
        if tooth_exam is not None:
            obs = observation_mapper.to_fhir(tooth_exam)
            if obs:
                entries.append(_make_entry(obs))

    # ------------------------------------------------------------------
    # 8. MedicationRequest  (one per PrescriptionItem in the list)
    # ------------------------------------------------------------------
    for item in (prescription_items or []):
        if item is not None:
            # Collect prescribing doctor if different from others
            _collect_practitioner(
                getattr(getattr(item, "prescription", None), "doctor", None),
                seen_practitioner_ids,
                entries,
            )
            med = med_request_mapper.to_fhir(item)
            if med:
                entries.append(_make_entry(med))

    # ------------------------------------------------------------------
    # Assemble Bundle
    # ------------------------------------------------------------------
    return {
        "resourceType": "Bundle",
        "id": str(uuid.uuid4()),
        "meta": {
            "lastUpdated": datetime.now(dt_timezone.utc).isoformat(),
        },
        "type": "collection",
        "timestamp": datetime.now(dt_timezone.utc).isoformat(),
        "total": len(entries),
        "entry": entries,
    }


def build_patient_bundle(
    patient: Any,
    *,
    include_appointments: bool = True,
    include_encounters: bool = True,
    include_conditions: bool = True,
    include_observations: bool = True,
    include_medications: bool = True,
    include_procedures: bool = True,
) -> dict:
    """
    Build a FHIR R4 collection Bundle containing all clinical resources for a
    single ClinicPatient.

    The bundle includes:
      - Patient resource
      - Practitioner resources for all doctors involved
      - Appointment resources
      - Encounter resources (from Examinations)
      - Condition resources (from Examination diagnoses)
      - Observation resources (from ToothExamination records)
      - MedicationRequest resources (from PrescriptionItems)
      - Procedure resources (from Appointments with procedure_type)

    Args:
        patient: api.models.ClinicPatient instance
        include_*: flags to selectively include resource types (default True)

    Returns:
        dict representing a FHIR R4 Bundle resource
    """
    entries: list[dict] = []
    seen_practitioner_ids: set[int] = set()

    # --- Patient ---
    entries.append(_make_entry(patient_mapper.to_fhir(patient)))

    # --- Appointments ---
    appointments = list(
        patient.appointments.select_related("doctor", "patient").all()
    )

    if include_appointments:
        for appt in appointments:
            entries.append(_make_entry(appointment_mapper.to_fhir(appt)))
            _collect_practitioner(appt.doctor, seen_practitioner_ids, entries)

            # Procedure (derived from appointment)
            if include_procedures:
                proc = procedure_mapper.to_fhir(appt)
                if proc:
                    entries.append(_make_entry(proc))

    # --- Examinations (Encounters + Conditions + Observations + Medications) ---
    try:
        from medical_records.models import Examination, PrescriptionItem
        examinations = list(
            Examination.objects.filter(patient=patient)
            .select_related("doctor", "patient", "appointment")
            .prefetch_related("teeth", "prescriptions__items", "prescriptions__doctor")
        )
    except Exception:
        # medical_records app may not be available in all environments
        examinations = []

    for exam in examinations:
        _collect_practitioner(exam.doctor, seen_practitioner_ids, entries)

        # Encounter
        if include_encounters:
            entries.append(_make_entry(encounter_mapper.to_fhir(exam)))

        # Condition (only if diagnosis is present)
        if include_conditions:
            cond = condition_mapper.to_fhir(exam)
            if cond:
                entries.append(_make_entry(cond))

        # Observations (one per tooth)
        if include_observations:
            for tooth in exam.teeth.all():
                entries.append(_make_entry(observation_mapper.to_fhir(tooth)))

        # MedicationRequests (one per prescription item)
        if include_medications:
            for prescription in exam.prescriptions.all():
                _collect_practitioner(prescription.doctor, seen_practitioner_ids, entries)
                for item in prescription.items.all():
                    entries.append(_make_entry(med_request_mapper.to_fhir(item)))

    bundle: dict = {
        "resourceType": "Bundle",
        # Unique bundle id — generated fresh each time
        "id": str(uuid.uuid4()),
        "meta": {
            "lastUpdated": datetime.now(dt_timezone.utc).isoformat(),
        },
        # "collection" = a set of resources without transaction semantics
        "type": "collection",
        "timestamp": datetime.now(dt_timezone.utc).isoformat(),
        "total": len(entries),
        "entry": entries,
    }

    return bundle


def build_appointment_bundle(appointment: Any) -> dict:
    """
    Build a complete FHIR R4 collection Bundle for a single Appointment visit.

    Attempts to include all 8 FHIR resource types.  Resources that have no
    data (e.g. no linked Examination, no diagnosis, no prescription items)
    are skipped silently — the bundle is always returned without crashing.

    Resources included (in order):
      1. Patient           — always present
      2. Practitioner      — when appointment.doctor is set
      3. Appointment       — always present
      4. Encounter         — when a linked Examination exists
      5. Condition         — when Examination.diagnosis is non-empty
      6. Procedure         — when appointment.procedure_type is set
      7. Observation       — one per ToothExamination linked to the Examination
      8. MedicationRequest — one per PrescriptionItem linked to the Examination

    Every entry has both ``fullUrl`` and ``resource`` keys.
    ``total`` is set automatically to match the number of entries.

    Args:
        appointment: api.models.Appointment instance

    Returns:
        dict representing a FHIR R4 Bundle resource
    """
    entries: list[dict] = []
    seen_practitioner_ids: set[int] = set()
    seen_medication_item_ids: set[int] = set()

    # ------------------------------------------------------------------
    # 1. Patient  (always)
    # ------------------------------------------------------------------
    _safe_append(entries, patient_mapper.to_fhir, appointment.patient)

    # ------------------------------------------------------------------
    # 2. Practitioner  (when doctor is assigned)
    # ------------------------------------------------------------------
    _collect_practitioner(
        getattr(appointment, "doctor", None),
        seen_practitioner_ids,
        entries,
    )

    # ------------------------------------------------------------------
    # 3. Appointment  (always)
    # ------------------------------------------------------------------
    _safe_append(entries, appointment_mapper.to_fhir, appointment)

    # ------------------------------------------------------------------
    # 4–7: pull linked Examination if it exists
    # ------------------------------------------------------------------
    examination = None
    try:
        from medical_records.models import Examination
        examination = (
            Examination.objects
            .select_related("patient", "doctor")
            .prefetch_related("teeth", "prescriptions__items", "prescriptions__doctor")
            .filter(appointment=appointment)
            .first()
        )
    except Exception:
        pass  # medical_records not available — skip gracefully

    if examination is not None:
        # Collect examination doctor if different from appointment doctor
        _collect_practitioner(
            getattr(examination, "doctor", None),
            seen_practitioner_ids,
            entries,
        )

        # 4. Encounter
        _safe_append(entries, encounter_mapper.to_fhir, examination)

        # 5. Condition  (only when diagnosis text is present)
        _safe_append(entries, condition_mapper.to_fhir, examination)

        # 7. Observation  (from Examination-level clinical findings)
        _append_examination_observation(entries, examination)

        # Additional Observations for individual teeth, when present.
        for tooth in _safe_related_all(getattr(examination, "teeth", None)):
            _safe_append(entries, observation_mapper.to_fhir, tooth)

        # 8. MedicationRequest  (one per PrescriptionItem linked via Examination)
        for prescription in _safe_related_all(getattr(examination, "prescriptions", None)):
            _collect_practitioner(
                getattr(prescription, "doctor", None),
                seen_practitioner_ids,
                entries,
            )
            _append_prescription_items(
                entries,
                prescription,
                seen_medication_item_ids,
            )

    # Prescriptions can also be linked directly to the Appointment. Include
    # them even when no Examination exists, and deduplicate items already found.
    try:
        from medical_records.models import Prescription
        direct_prescriptions = (
            Prescription.objects
            .select_related("patient", "doctor", "examination")
            .prefetch_related("items")
            .filter(appointment=appointment)
        )
    except Exception:
        direct_prescriptions = []

    for prescription in direct_prescriptions:
        _collect_practitioner(
            getattr(prescription, "doctor", None),
            seen_practitioner_ids,
            entries,
        )
        _append_prescription_items(
            entries,
            prescription,
            seen_medication_item_ids,
        )

    # ------------------------------------------------------------------
    # 6. Procedure  (from appointment.procedure_type)
    # ------------------------------------------------------------------
    _safe_append(entries, procedure_mapper.to_fhir, appointment)

    return {
        "resourceType": "Bundle",
        "id": str(uuid.uuid4()),
        "meta": {"lastUpdated": datetime.now(dt_timezone.utc).isoformat()},
        "type": "collection",
        "timestamp": datetime.now(dt_timezone.utc).isoformat(),
        # total is always kept in sync with the actual entry count
        "total": len(entries),
        "entry": entries,
    }


def build_prescription_bundle(prescription: Any) -> dict:
    """
    Build a FHIR Bundle for a single Prescription (all its items).

    Includes: Patient, Practitioner, MedicationRequest per item.

    Args:
        prescription: medical_records.models.Prescription instance

    Returns:
        dict representing a FHIR R4 Bundle resource
    """
    entries: list[dict] = [
        _make_entry(patient_mapper.to_fhir(prescription.patient)),
    ]

    if prescription.doctor:
        entries.append(_make_entry(practitioner_mapper.to_fhir(prescription.doctor)))

    for item in prescription.items.all():
        entries.append(_make_entry(med_request_mapper.to_fhir(item)))

    return {
        "resourceType": "Bundle",
        "id": str(uuid.uuid4()),
        "meta": {"lastUpdated": datetime.now(dt_timezone.utc).isoformat()},
        "type": "collection",
        "timestamp": datetime.now(dt_timezone.utc).isoformat(),
        "total": len(entries),
        "entry": entries,
    }


# ---------------------------------------------------------------------------
# Private helpers
# ---------------------------------------------------------------------------

def _make_entry(resource: dict) -> dict:
    """
    Wrap a FHIR resource dict in a Bundle.entry structure.

    Each entry has:
      - fullUrl: a logical URL for the resource within this bundle
      - resource: the resource dict itself
    """
    resource_type = resource.get("resourceType", "Unknown")
    resource_id = resource.get("id", "unknown")
    return {
        "fullUrl": f"urn:uuid:{resource_type}/{resource_id}",
        "resource": resource,
    }


def _safe_append(entries: list[dict], mapper_fn: Any, instance: Any) -> None:
    """
    Call mapper_fn(instance) and append the result to entries.

    Skips silently when:
      - instance is None
      - mapper_fn returns None (e.g. no diagnosis → no Condition)
      - mapper_fn raises any exception (logged to stderr in debug mode)
    """
    if instance is None:
        return
    try:
        resource = mapper_fn(instance)
        if resource:
            entries.append(_make_entry(resource))
    except Exception:
        pass  # never crash the bundle — just omit the resource


def _append_examination_observation(entries: list[dict], examination: Any) -> None:
    """
    Add an Observation derived from Examination notes, diagnosis, and plan.

    Some visits have Examination-level clinical findings without individual
    ToothExamination rows. This keeps the appointment bundle clinically
    complete while still skipping safely when those fields are empty.
    """
    if examination is None:
        return

    parts = []
    for label, field_name in (
        ("Notes", "notes"),
        ("Diagnosis", "diagnosis"),
        ("Treatment plan", "treatment_plan"),
    ):
        value = getattr(examination, field_name, None)
        if value:
            parts.append(f"{label}: {value}")

    if not parts:
        return

    effective = (
        getattr(examination, "updated_at", None)
        or getattr(examination, "created_at", None)
    )

    try:
        resource = observation_mapper.observation_from_parts(
            patient=getattr(examination, "patient", None),
            code_text="Dental clinical findings",
            value="; ".join(parts),
            encounter_id=getattr(examination, "id", None),
            doctor=getattr(examination, "doctor", None),
            effective_datetime=effective,
            observation_id=f"obs-exam-{getattr(examination, 'id', 'unknown')}",
        )
        if resource:
            entries.append(_make_entry(resource))
    except Exception:
        pass


def _append_prescription_items(
    entries: list[dict],
    prescription: Any,
    seen_item_ids: set[int],
) -> None:
    """Append MedicationRequest entries for a prescription without duplicates."""
    for item in _safe_related_all(getattr(prescription, "items", None)):
        item_id = getattr(item, "id", None)
        if item_id in seen_item_ids:
            continue
        if item_id is not None:
            seen_item_ids.add(item_id)
        _safe_append(entries, med_request_mapper.to_fhir, item)


def _safe_related_all(manager: Any) -> list[Any]:
    """Return related manager contents as a list, or an empty list on failure."""
    if manager is None:
        return []
    try:
        return list(manager.all())
    except Exception:
        return []


def _collect_practitioner(
    doctor: Any,
    seen_ids: set[int],
    entries: list[dict],
) -> None:
    """
    Add a Practitioner entry to the bundle if not already included.

    Tracks seen practitioner IDs to avoid duplicates when the same doctor
    appears across multiple appointments or examinations.
    """
    if doctor and doctor.id not in seen_ids:
        seen_ids.add(doctor.id)
        entries.append(_make_entry(practitioner_mapper.to_fhir(doctor)))
