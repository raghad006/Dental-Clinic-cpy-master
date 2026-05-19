"""
FHIR R4 Encounter resource mapper.

Spec: https://www.hl7.org/fhir/R4/encounter.html

Maps Dentix's medical_records.Examination model → FHIR Encounter resource.

An Encounter represents a clinical interaction between a patient and a
healthcare provider.  In Dentix, an Examination is the closest equivalent —
it records the clinical visit linked to an Appointment.

Examination fields used:
  id               → id
  patient          → subject (Reference to Patient)
  doctor           → participant[0].individual (Reference to Practitioner)
  appointment      → appointment[0] (Reference to Appointment)
  notes            → reasonCode[0].text
  diagnosis        → diagnosis[0].condition.display
  treatment_plan   → extension (treatment-plan)
  created_at       → period.start
  updated_at       → period.end (approximation)
"""

from __future__ import annotations
from typing import Any

EXT_BASE = "https://dentix.do/fhir/StructureDefinition"

# FHIR Encounter.status codes:
# planned | arrived | triaged | in-progress | onleave | finished | cancelled
# Dentix Examination has no explicit status field; we derive it from timestamps.


def to_fhir(examination: Any) -> dict:
    """
    Convert a medical_records.Examination instance to a FHIR R4 Encounter resource.

    Args:
        examination: medical_records.models.Examination instance

    Returns:
        dict representing a FHIR R4 Encounter resource
    """
    resource: dict = {
        "resourceType": "Encounter",
        "id": str(examination.id),
        "meta": {
            "profile": ["http://hl7.org/fhir/StructureDefinition/Encounter"]
        },
        # --- Status ---
        # Examinations are considered finished once they exist in the database.
        "status": "finished",
        # --- Class ---
        # AMB = ambulatory (outpatient clinic visit) — standard for dental clinics.
        "class": {
            "system": "http://terminology.hl7.org/CodeSystem/v3-ActCode",
            "code": "AMB",
            "display": "Ambulatory",
        },
        # --- Type ---
        # Dental consultation / examination (SNOMED CT 35394009)
        "type": [
            {
                "coding": [
                    {
                        "system": "http://snomed.info/sct",
                        "code": "35394009",
                        "display": "Dental Examination",
                    }
                ],
                "text": "Dental Examination",
            }
        ],
        # --- Subject (Patient) ---
        "subject": {
            "reference": f"Patient/{examination.patient.patient_id}",
            "display": examination.patient.name,
        },
        # --- Appointment reference ---
        "appointment": [
            {"reference": f"Appointment/{examination.appointment.id}"}
        ] if examination.appointment_id else [],
        # --- Participant (Doctor) ---
        "participant": _build_participants(examination),
        # --- Period ---
        # created_at → period.start; updated_at → period.end (best approximation)
        "period": {
            "start": examination.created_at.isoformat() if examination.created_at else None,
            "end": examination.updated_at.isoformat() if examination.updated_at else None,
        },
        # --- Reason Code ---
        # Clinical notes are surfaced as the reason for the encounter.
        "reasonCode": _build_reason_codes(examination),
        # --- Diagnosis ---
        "diagnosis": _build_diagnosis(examination),
        # --- Extensions ---
        "extension": _build_extensions(examination),
    }

    # Clean up empty/null values
    resource["period"] = {k: v for k, v in resource["period"].items() if v}
    resource = {k: v for k, v in resource.items() if v not in ([], None, {}, "")}
    return resource


def encounter_to_fhir(visit: Any) -> dict:
    """
    Public entry point: convert a clinic visit (Examination) instance to a
    FHIR R4 Encounter resource.

    In Dentix, a clinical visit is represented by medical_records.Examination.
    This function accepts that instance as ``visit`` and maps it to the FHIR
    Encounter resource type, which is the HL7 standard representation of any
    interaction between a patient and a healthcare provider.

    Fields mapped:
        - status      → "finished" (examinations are complete records)
        - class       → AMB (ambulatory / outpatient dental visit)
        - subject     → ``Patient/{patient_id}`` reference with display name
        - participant → ``Practitioner/{doctor.id}`` reference (if doctor set),
                        typed as ATND (Attender)
        - period      → start from created_at, end from updated_at
        - appointment → back-reference to the linked Appointment (if set)
        - reasonCode  → examination notes
        - diagnosis   → free-text diagnosis field
        - extension   → treatment_plan (no standard Encounter field for this)

    Args:
        visit: medical_records.models.Examination instance representing the
               clinic visit to convert

    Returns:
        dict — valid FHIR R4 Encounter resource ready for JSON serialisation

    Raises:
        ValueError: if ``visit`` is None, has no ``id``, or has no linked patient
        RuntimeError: wraps any unexpected exception with context information
    """
    if visit is None:
        raise ValueError(
            "encounter_to_fhir() received None; an Examination instance is required."
        )

    if not getattr(visit, "id", None):
        raise ValueError(
            "Examination instance has no id; ensure the object is saved before "
            "calling encounter_to_fhir()."
        )

    # subject is a required FHIR Encounter field
    if not getattr(visit, "patient", None):
        raise ValueError(
            f"Examination id={visit.id} has no linked patient."
        )

    try:
        return to_fhir(visit)
    except Exception as exc:
        raise RuntimeError(
            f"Failed to build FHIR Encounter resource for "
            f"Examination id={getattr(visit, 'id', '?')}: {exc}"
        ) from exc


# ---------------------------------------------------------------------------
# Private helpers
# ---------------------------------------------------------------------------

def _build_participants(examination: Any) -> list[dict]:
    """Build FHIR Encounter.participant list from the attending doctor."""
    if not examination.doctor:
        return []
    return [
        {
            "type": [
                {
                    "coding": [
                        {
                            "system": "http://terminology.hl7.org/CodeSystem/v3-ParticipationType",
                            "code": "ATND",
                            "display": "Attender",
                        }
                    ]
                }
            ],
            "individual": {
                "reference": f"Practitioner/{examination.doctor.id}",
                "display": examination.doctor.full_display_name,
            },
        }
    ]


def _build_reason_codes(examination: Any) -> list[dict]:
    """Map examination notes to FHIR Encounter.reasonCode."""
    if not examination.notes:
        return []
    return [{"text": examination.notes}]


def _build_diagnosis(examination: Any) -> list[dict]:
    """
    Map the free-text diagnosis field to a FHIR Encounter.diagnosis entry.

    In a full implementation this would reference a Condition resource.
    Here we use a contained display string as a lightweight representation.
    """
    if not examination.diagnosis:
        return []
    return [
        {
            "condition": {
                # Ideally this would be a Reference to a Condition resource.
                # We use a display string since Condition is generated separately.
                "display": examination.diagnosis
            },
            "use": {
                "coding": [
                    {
                        "system": "http://terminology.hl7.org/CodeSystem/diagnosis-role",
                        "code": "AD",
                        "display": "Admission Diagnosis",
                    }
                ]
            },
            "rank": 1,
        }
    ]


def _build_extensions(examination: Any) -> list[dict]:
    """Build extensions for treatment_plan which has no standard Encounter mapping."""
    extensions = []
    if examination.treatment_plan:
        extensions.append({
            "url": f"{EXT_BASE}/encounter-treatment-plan",
            "valueString": examination.treatment_plan,
        })
    return extensions
