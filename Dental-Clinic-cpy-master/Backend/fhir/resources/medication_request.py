"""
FHIR R4 MedicationRequest resource mapper.

Spec: https://www.hl7.org/fhir/R4/medicationrequest.html

Maps Dentix's medical_records.PrescriptionItem → FHIR MedicationRequest.

One MedicationRequest is generated per PrescriptionItem because FHIR models
each prescribed medication as a separate resource.

PrescriptionItem fields used:
  id          → id
  medicine    → medicationCodeableConcept.text + coding (if snomed_code set)
  dosage      → dosageInstruction[0].doseAndRate + text
  frequency   → dosageInstruction[0].timing.code.text
  notes       → dosageInstruction[0].additionalInstruction[0].text
  snomed_code → medicationCodeableConcept.coding[0].code  (SNOMED CT)

Parent Prescription fields used:
  patient       → subject   ("Patient/{patient_id}")
  doctor        → requester ("Practitioner/{id}") — uses full_display_name
  created_at    → authoredOn
  examination   → encounter ("Encounter/{id}")  ← R4 field, NOT deprecated "context"
  pharmacy_status → status  (mapped to FHIR MedicationRequest status codes)

Pharmacy flow is read-only here — no writes to Prescription or PrescriptionItem.
"""

from __future__ import annotations
from typing import Any


# ---------------------------------------------------------------------------
# FHIR MedicationRequest status codes (R4)
# active | on-hold | cancelled | completed | entered-in-error | stopped |
# draft | unknown
# ---------------------------------------------------------------------------
_PHARMACY_STATUS_MAP: dict[str, str] = {
    "completed": "completed",
    "cancelled": "cancelled",
    "ready":     "active",
    "preparing": "active",
    "received":  "active",
    "sent":      "active",
    "pending":   "active",
}


def to_fhir(item: Any) -> dict:
    """
    Convert a PrescriptionItem instance to a FHIR R4 MedicationRequest dict.

    Args:
        item: medical_records.models.PrescriptionItem instance

    Returns:
        dict representing a FHIR R4 MedicationRequest resource
    """
    prescription = item.prescription

    resource: dict = {
        "resourceType": "MedicationRequest",
        # Logical id — PrescriptionItem PK
        "id": str(item.id),
        "meta": {
            "profile": [
                "http://hl7.org/fhir/StructureDefinition/MedicationRequest"
            ]
        },
        # --- Status ---
        # Derived from pharmacy_status on the parent Prescription.
        # Defaults to "active" when pharmacy_status is not set.
        "status": _derive_status(prescription),
        # --- Intent ---
        # "order" = a practitioner-issued request to dispense a medication.
        "intent": "order",
        # --- medicationCodeableConcept ---
        # Inline medication concept (no separate Medication resource needed).
        # Includes SNOMED CT coding when snomed_code is stored on the item.
        "medicationCodeableConcept": _build_medication_concept(item),
        # --- Subject (Patient) ---
        # Reference format: "Patient/{patient_id}"
        # patient_id is the clinic MRN, not the Django PK.
        "subject": _build_subject(prescription),
        # --- Encounter ---
        # R4 field name is "encounter" (replaces deprecated R3 "context").
        # Points to the Examination that generated this prescription.
        "encounter": _build_encounter_ref(prescription),
        # --- Authored On ---
        "authoredOn": (
            prescription.created_at.isoformat()
            if getattr(prescription, "created_at", None)
            else None
        ),
        # --- Requester (Doctor) ---
        # Reference format: "Practitioner/{id}"
        # Display uses full_display_name (e.g. "Dr_Khalid Mansour").
        "requester": _build_requester(prescription),
        # --- Dosage Instructions ---
        "dosageInstruction": [_build_dosage(item)],
    }

    # Strip null / empty fields to keep the payload clean
    resource = {k: v for k, v in resource.items() if v not in (None, [], {}, "")}
    return resource


def medication_request_to_fhir(item: Any) -> dict:
    """
    Public entry point: convert a PrescriptionItem to a FHIR R4 MedicationRequest.

    Validates the minimum required FHIR fields before returning so callers
    always receive a structurally correct resource or a clear error.

    Required FHIR R4 fields enforced here:
        - resourceType  = "MedicationRequest"
        - status        (must be a valid FHIR code)
        - intent        = "order"
        - medicationCodeableConcept  (must have at least a text value)
        - subject       (must have a reference string)

    The pharmacy flow (Prescription.pharmacy_status, sent_to_pharmacy, etc.)
    is never modified — this function is strictly read-only.

    Args:
        item: medical_records.models.PrescriptionItem instance

    Returns:
        dict — valid FHIR R4 MedicationRequest resource ready for JSON serialisation

    Raises:
        ValueError: if ``item`` is None, has no id, or is missing a linked
                    prescription / patient
        RuntimeError: wraps any unexpected exception with context information
    """
    if item is None:
        raise ValueError(
            "medication_request_to_fhir() received None; "
            "a PrescriptionItem instance is required."
        )

    if not getattr(item, "id", None):
        raise ValueError(
            "PrescriptionItem has no id; ensure the object is saved before "
            "calling medication_request_to_fhir()."
        )

    prescription = getattr(item, "prescription", None)
    if prescription is None:
        raise ValueError(
            f"PrescriptionItem id={item.id} has no linked Prescription."
        )

    if not getattr(prescription, "patient", None):
        raise ValueError(
            f"Prescription id={prescription.id} has no linked patient."
        )

    try:
        resource = to_fhir(item)
    except Exception as exc:
        raise RuntimeError(
            f"Failed to build FHIR MedicationRequest for "
            f"PrescriptionItem id={getattr(item, 'id', '?')}: {exc}"
        ) from exc

    # --- Inline structural validation ---
    # Verify the four fields that FHIR R4 marks as required (1..1 cardinality).
    _validate(resource, item)

    return resource


# ---------------------------------------------------------------------------
# Private helpers
# ---------------------------------------------------------------------------

def _derive_status(prescription: Any) -> str:
    """
    Map Prescription.pharmacy_status → FHIR MedicationRequest status code.

    pharmacy_status choices: pending | sent | received | preparing | ready |
                             completed | cancelled
    Falls back to "active" for any unrecognised or null value.
    """
    raw: str = getattr(prescription, "pharmacy_status", None) or ""
    return _PHARMACY_STATUS_MAP.get(raw, "active")


def _build_medication_concept(item: Any) -> dict:
    """
    Build a FHIR CodeableConcept for the prescribed medication.

    When snomed_code is present on the item, a SNOMED CT coding entry is
    included alongside the free-text name.  Otherwise text-only is returned,
    which is still valid per the FHIR spec.
    """
    medicine: str = getattr(item, "medicine", "") or "Unknown medication"
    concept: dict = {"text": medicine}

    snomed: str = getattr(item, "snomed_code", None) or ""
    if snomed:
        concept["coding"] = [
            {
                "system": "http://snomed.info/sct",
                "code": snomed,
                "display": medicine,
            }
        ]
    return concept


def _build_subject(prescription: Any) -> dict:
    """
    Build the FHIR subject Reference for the patient.

    Uses patient_id (clinic MRN) as the reference value, not the Django PK,
    so the reference is consistent with the Patient resource id.
    """
    patient = prescription.patient
    return {
        # "Patient/{patient_id}" — matches the id used in patient.py mapper
        "reference": f"Patient/{patient.patient_id}",
        "display": getattr(patient, "name", ""),
    }


def _build_encounter_ref(prescription: Any) -> dict | None:
    """
    Return a FHIR Reference to the linked Encounter (Examination).

    Uses the R4 field name "encounter" — the R3 field "context" is deprecated
    and must not be used in R4 resources.
    """
    exam_id = getattr(prescription, "examination_id", None)
    if exam_id:
        return {"reference": f"Encounter/{exam_id}"}
    return None


def _build_requester(prescription: Any) -> dict | None:
    """
    Build the FHIR requester Reference for the prescribing doctor.

    Uses full_display_name (e.g. "Dr_Khalid Mansour") as the display string,
    which includes the role prefix defined on ClinicUser.
    """
    doctor = getattr(prescription, "doctor", None)
    if not doctor:
        return None
    return {
        "reference": f"Practitioner/{doctor.id}",
        # full_display_name is a @property on ClinicUser: "Dr_First Last"
        "display": getattr(doctor, "full_display_name", str(doctor)),
    }


def _build_dosage(item: Any) -> dict:
    """
    Build a FHIR Dosage element from PrescriptionItem fields.

    dosage    → human-readable dose amount (e.g. "500mg")
    frequency → timing description (e.g. "Twice daily after meals")
    notes     → additionalInstruction free text
    """
    dosage_text: str = getattr(item, "dosage", "") or ""
    frequency:   str = getattr(item, "frequency", "") or ""
    notes:       str = getattr(item, "notes", "") or ""

    dosage: dict = {
        # Combined human-readable instruction shown to the dispenser
        "text": f"{dosage_text} — {frequency}".strip(" —"),
        "timing": {
            "code": {"text": frequency}
        },
        "doseAndRate": [
            {
                "type": {
                    "coding": [
                        {
                            "system": "http://terminology.hl7.org/CodeSystem/dose-rate-type",
                            "code": "ordered",
                            "display": "Ordered",
                        }
                    ]
                },
                # Free-text dose; a full implementation would parse into
                # a Quantity with numeric value + UCUM unit code.
                "doseQuantity": {"unit": dosage_text},
            }
        ],
    }

    if notes:
        dosage["additionalInstruction"] = [{"text": notes}]

    return dosage


def _validate(resource: dict, item: Any) -> None:
    """
    Lightweight structural validation of the generated MedicationRequest.

    Checks the four FHIR R4 required fields (cardinality 1..1):
      - status
      - intent
      - medicationCodeableConcept (must have text)
      - subject.reference

    Raises:
        ValueError: with a descriptive message if any required field is missing
    """
    item_id = getattr(item, "id", "?")

    if not resource.get("status"):
        raise ValueError(f"MedicationRequest id={item_id}: missing 'status'.")

    if resource.get("intent") != "order":
        raise ValueError(
            f"MedicationRequest id={item_id}: 'intent' must be 'order', "
            f"got '{resource.get('intent')}'."
        )

    med = resource.get("medicationCodeableConcept", {})
    if not med.get("text"):
        raise ValueError(
            f"MedicationRequest id={item_id}: "
            "'medicationCodeableConcept.text' is required."
        )

    subject_ref = resource.get("subject", {}).get("reference", "")
    if not subject_ref.startswith("Patient/"):
        raise ValueError(
            f"MedicationRequest id={item_id}: "
            f"'subject.reference' must start with 'Patient/', got '{subject_ref}'."
        )
