"""
FHIR R4 Condition resource mapper.

Spec: https://www.hl7.org/fhir/R4/condition.html

Maps Dentix's medical_records.Examination.diagnosis field → FHIR Condition.

A Condition represents a clinical condition, problem, diagnosis, or other
event that has a bearing on the patient's health.  In Dentix, the diagnosis
is stored as free text on the Examination model.

Examination fields used:
  id          → id  (prefixed "cond-" to avoid collision with Encounter id)
  patient     → subject    ("Patient/{patient_id}")
  doctor      → asserter   ("Practitioner/{id}")
  diagnosis   → code.text + optional SNOMED CT coding (matched by keyword)
  created_at  → recordedDate
  id          → encounter  ("Encounter/{id}")

Dental SNOMED CT codes included for common diagnoses:
  tooth decay / caries, pulpitis, gingivitis, periodontitis, abscess,
  fracture, sensitivity, malocclusion, bruxism, dry socket.
"""

from __future__ import annotations
from typing import Any

# ---------------------------------------------------------------------------
# Dental diagnosis → SNOMED CT code lookup table
#
# Keys are lowercase substrings to match against the free-text diagnosis.
# First match wins, so order from most-specific to least-specific.
# SNOMED CT codes sourced from the SNOMED International browser.
# ---------------------------------------------------------------------------
_DENTAL_SNOMED: list[tuple[str, str, str]] = [
    # (keyword_substring, snomed_code, display)
    ("irreversible pulpitis",  "109600005", "Irreversible pulpitis"),
    ("reversible pulpitis",    "109599009", "Reversible pulpitis"),
    ("pulpitis",               "109600005", "Pulpitis"),
    ("periapical abscess",     "73170009",  "Periapical abscess"),
    ("periodontal abscess",    "83412009",  "Periodontal abscess"),
    ("abscess",                "73170009",  "Dental abscess"),
    ("dental caries",          "80967001",  "Dental caries"),
    ("tooth decay",            "80967001",  "Dental caries"),
    ("caries",                 "80967001",  "Dental caries"),
    ("gingivitis",             "66383009",  "Gingivitis"),
    ("periodontitis",          "41565005",  "Periodontitis"),
    ("periodontal disease",    "41565005",  "Periodontal disease"),
    ("tooth fracture",         "82403002",  "Fracture of tooth"),
    ("fractured tooth",        "82403002",  "Fracture of tooth"),
    ("fracture",               "82403002",  "Fracture of tooth"),
    ("hypersensitivity",       "109600005", "Dentinal hypersensitivity"),
    ("sensitivity",            "37084007",  "Sensitive teeth"),
    ("malocclusion",           "47944004",  "Malocclusion"),
    ("bruxism",                "72218008",  "Bruxism"),
    ("dry socket",             "276434005", "Dry socket"),
    ("alveolar osteitis",      "276434005", "Alveolar osteitis"),
    ("impacted",               "109609006", "Impacted tooth"),
    ("eruption",               "234947006", "Abnormal tooth eruption"),
    ("root resorption",        "109609006", "Root resorption"),
    ("pulp necrosis",          "109601009", "Pulp necrosis"),
    ("necrosis",               "109601009", "Pulp necrosis"),
]


def to_fhir(examination: Any) -> dict | None:
    """
    Convert a medical_records.Examination instance to a FHIR R4 Condition resource.

    Returns None if the examination has no diagnosis text, since a Condition
    resource without a code is not meaningful.

    Args:
        examination: medical_records.models.Examination instance

    Returns:
        dict representing a FHIR R4 Condition resource, or None
    """
    diagnosis: str = getattr(examination, "diagnosis", None) or ""
    if not diagnosis:
        return None

    resource: dict = {
        "resourceType": "Condition",
        # Prefix id to avoid collision with Encounter resources (both use exam id)
        "id": f"cond-{examination.id}",
        "meta": {
            "profile": ["http://hl7.org/fhir/StructureDefinition/Condition"]
        },
        # --- Clinical Status ---
        # Defaults to "active" — Dentix does not track condition resolution.
        # CodeSystem: http://terminology.hl7.org/CodeSystem/condition-clinical
        # Allowed: active | recurrence | relapse | inactive | remission | resolved
        "clinicalStatus": {
            "coding": [
                {
                    "system": "http://terminology.hl7.org/CodeSystem/condition-clinical",
                    "code": "active",
                    "display": "Active",
                }
            ]
        },
        # --- Verification Status ---
        # "confirmed" — diagnosis was recorded by a licensed clinician.
        # CodeSystem: http://terminology.hl7.org/CodeSystem/condition-ver-status
        "verificationStatus": {
            "coding": [
                {
                    "system": "http://terminology.hl7.org/CodeSystem/condition-ver-status",
                    "code": "confirmed",
                    "display": "Confirmed",
                }
            ]
        },
        # --- Category ---
        # "encounter-diagnosis" = condition identified during a clinical encounter.
        "category": [
            {
                "coding": [
                    {
                        "system": "http://terminology.hl7.org/CodeSystem/condition-category",
                        "code": "encounter-diagnosis",
                        "display": "Encounter Diagnosis",
                    }
                ]
            }
        ],
        # --- Code ---
        # Free-text diagnosis with optional SNOMED CT coding when a known
        # dental condition keyword is detected in the diagnosis string.
        "code": _build_code(diagnosis),
        # --- Subject (Patient) ---
        # Reference format: "Patient/{patient_id}" (clinic MRN)
        "subject": {
            "reference": f"Patient/{examination.patient.patient_id}",
            "display": examination.patient.name,
        },
        # --- Encounter ---
        # Links back to the Encounter (Examination) where this was diagnosed.
        "encounter": {"reference": f"Encounter/{examination.id}"},
        # --- Recorded Date ---
        "recordedDate": (
            examination.created_at.isoformat()
            if getattr(examination, "created_at", None)
            else None
        ),
        # --- Asserter (clinician who recorded the diagnosis) ---
        "asserter": _build_asserter(examination),
    }

    # Strip null / empty fields
    resource = {k: v for k, v in resource.items() if v not in (None, [], {}, "")}
    return resource


def condition_from_parts(
    patient: Any,
    encounter_id: Any,
    diagnosis: str,
    doctor: Any = None,
    condition_id: str | None = None,
) -> dict:
    """
    Build a FHIR R4 Condition resource directly from individual parts.

    Use this when you have a patient, an encounter id, and a diagnosis string
    but no saved Examination instance — for example when calling from a view
    or the Django shell with appointment/encounter data.

    Args:
        patient:      api.models.ClinicPatient instance
        encounter_id: id of the related Encounter (Examination pk or Appointment pk)
        diagnosis:    free-text diagnosis string (e.g. "Dental caries")
        doctor:       optional api.models.ClinicUser instance (asserter)
        condition_id: optional explicit FHIR id; defaults to "cond-{encounter_id}"

    Returns:
        dict — valid FHIR R4 Condition resource

    Raises:
        ValueError: if patient or diagnosis are missing
    """
    if patient is None:
        raise ValueError("condition_from_parts() requires a patient instance.")
    if not diagnosis or not diagnosis.strip():
        raise ValueError("condition_from_parts() requires a non-empty diagnosis string.")

    fhir_id = condition_id or f"cond-{encounter_id}"

    resource: dict = {
        "resourceType": "Condition",
        "id": str(fhir_id),
        "meta": {
            "profile": ["http://hl7.org/fhir/StructureDefinition/Condition"]
        },
        "clinicalStatus": {
            "coding": [
                {
                    "system": "http://terminology.hl7.org/CodeSystem/condition-clinical",
                    "code": "active",
                    "display": "Active",
                }
            ]
        },
        "verificationStatus": {
            "coding": [
                {
                    "system": "http://terminology.hl7.org/CodeSystem/condition-ver-status",
                    "code": "confirmed",
                    "display": "Confirmed",
                }
            ]
        },
        "category": [
            {
                "coding": [
                    {
                        "system": "http://terminology.hl7.org/CodeSystem/condition-category",
                        "code": "encounter-diagnosis",
                        "display": "Encounter Diagnosis",
                    }
                ]
            }
        ],
        # Free-text + optional SNOMED CT coding via keyword match
        "code": _build_code(diagnosis),
        "subject": {
            "reference": f"Patient/{patient.patient_id}",
            "display": getattr(patient, "name", ""),
        },
        "encounter": {"reference": f"Encounter/{encounter_id}"},
        "asserter": _build_asserter_from_user(doctor),
    }

    resource = {k: v for k, v in resource.items() if v not in (None, [], {}, "")}
    return resource


def condition_to_fhir(examination: Any) -> dict:
    """
    Public entry point: convert an Examination instance to a FHIR R4 Condition.

    Attempts to match the free-text diagnosis against a built-in table of
    common dental SNOMED CT codes (tooth decay, pulpitis, gingivitis, etc.).
    When a match is found, the resource includes a proper SNOMED CT coding
    entry alongside the free-text value.  Unrecognised diagnoses fall back
    to text-only, which is still valid FHIR R4.

    Fields mapped:
        - clinicalStatus      → "active" (Dentix has no resolution tracking)
        - verificationStatus  → "confirmed" (recorded by a clinician)
        - code                → free-text + optional SNOMED CT coding
        - subject             → "Patient/{patient_id}"
        - encounter           → "Encounter/{examination.id}"
        - recordedDate        → examination.created_at
        - asserter            → "Practitioner/{doctor.id}"

    Args:
        examination: medical_records.models.Examination instance

    Returns:
        dict — valid FHIR R4 Condition resource ready for JSON serialisation

    Raises:
        ValueError: if ``examination`` is None, has no id, no patient, or
                    no diagnosis text
        RuntimeError: wraps any unexpected exception with context information
    """
    if examination is None:
        raise ValueError(
            "condition_to_fhir() received None; an Examination instance is required."
        )

    if not getattr(examination, "id", None):
        raise ValueError(
            "Examination instance has no id; ensure the object is saved before "
            "calling condition_to_fhir()."
        )

    if not getattr(examination, "patient", None):
        raise ValueError(
            f"Examination id={examination.id} has no linked patient."
        )

    diagnosis: str = getattr(examination, "diagnosis", None) or ""
    if not diagnosis.strip():
        raise ValueError(
            f"Examination id={examination.id} has no diagnosis text; "
            "cannot generate a Condition resource."
        )

    try:
        resource = to_fhir(examination)
    except Exception as exc:
        raise RuntimeError(
            f"Failed to build FHIR Condition for "
            f"Examination id={getattr(examination, 'id', '?')}: {exc}"
        ) from exc

    # to_fhir returns None only when diagnosis is empty — already guarded above
    if resource is None:
        raise ValueError(
            f"Examination id={examination.id} produced no Condition resource."
        )

    return resource


# ---------------------------------------------------------------------------
# Private helpers
# ---------------------------------------------------------------------------

def _build_code(diagnosis: str) -> dict:
    """
    Build a FHIR CodeableConcept for the diagnosis.

    Scans the free-text diagnosis string for known dental condition keywords
    and adds a SNOMED CT coding entry when a match is found.  The original
    free-text is always preserved in ``text`` regardless of match outcome.

    Examples:
        "tooth decay in lower molar"  → SNOMED 80967001 (Dental caries)
        "pulpitis tooth 36"           → SNOMED 109600005 (Pulpitis)
        "gingivitis"                  → SNOMED 66383009  (Gingivitis)
        "unknown condition"           → text-only (no coding)
    """
    concept: dict = {"text": diagnosis}

    lower = diagnosis.lower()
    for keyword, code, display in _DENTAL_SNOMED:
        if keyword in lower:
            concept["coding"] = [
                {
                    "system": "http://snomed.info/sct",
                    "code": code,
                    "display": display,
                }
            ]
            break  # first match wins

    return concept


def _build_asserter(examination: Any) -> dict | None:
    """Return a FHIR Reference to the clinician who recorded the diagnosis."""
    doctor = getattr(examination, "doctor", None)
    if not doctor:
        return None
    return {
        "reference": f"Practitioner/{doctor.id}",
        # full_display_name includes role prefix: "Dr_First Last"
        "display": getattr(doctor, "full_display_name", str(doctor)),
    }


def _build_asserter_from_user(doctor: Any) -> dict | None:
    """Return a FHIR Reference to a ClinicUser instance, or None if not provided."""
    if not doctor:
        return None
    return {
        "reference": f"Practitioner/{doctor.id}",
        "display": getattr(doctor, "full_display_name", str(doctor)),
    }
