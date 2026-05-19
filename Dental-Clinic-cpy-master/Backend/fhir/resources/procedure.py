"""
FHIR R4 Procedure resource mapper.

Spec: https://www.hl7.org/fhir/R4/procedure.html

Maps Dentix's api.Appointment.procedure_type → FHIR Procedure resource.

A Procedure represents an action that was or is being performed on a patient.
In Dentix, the procedure type is stored on the Appointment model.

Appointment fields used:
  id             → id  (prefixed "proc-" to avoid collision with Appointment id)
  patient        → subject   ("Patient/{patient_id}")
  doctor         → performer[0].actor  ("Practitioner/{id}")
  procedure_type → code  (SNOMED CT lookup)
  date + time    → performedDateTime  (UTC ISO 8601)
  status         → status  (mapped to FHIR Procedure status codes)
  notes          → note[0].text

SNOMED CT codes cover all Dentix procedure_type choices plus common dental
procedures: root canal, extraction, filling, crown, scaling, implant, etc.
"""

from __future__ import annotations
from datetime import datetime, timezone as dt_timezone
from typing import Any

# ---------------------------------------------------------------------------
# FHIR Procedure.status codes (R4)
# preparation | in-progress | not-done | on-hold | stopped |
# completed   | entered-in-error | unknown
# ---------------------------------------------------------------------------
_STATUS_MAP: dict[str, str] = {
    "Checked In": "completed",
    "Awaiting":   "preparation",
    "Cancelled":  "not-done",
}

# ---------------------------------------------------------------------------
# Dental procedure → SNOMED CT lookup table
#
# Covers all Dentix procedure_type choices plus common dental procedures.
# Keys are matched case-insensitively as substrings so free-text descriptions
# also resolve (used by procedure_from_parts).
# ---------------------------------------------------------------------------
_PROCEDURE_SNOMED: list[tuple[str, str, str]] = [
    # (keyword_substring, snomed_code, display)
    # --- Endodontics ---
    ("root canal",          "34043003",  "Root Canal Treatment"),
    ("pulpectomy",          "173160004", "Pulpectomy"),
    ("pulpotomy",           "173159009", "Pulpotomy"),
    # --- Oral Surgery ---
    ("extraction",          "65801008",  "Tooth Extraction"),
    ("surgical extraction", "173171007", "Surgical Tooth Extraction"),
    ("implant",             "173171007", "Dental Implant Placement"),
    ("surgery",             "699253003", "Oral Surgery"),
    ("alveoloplasty",       "173183004", "Alveoloplasty"),
    # --- Restorative ---
    ("filling",             "35946000",  "Dental Filling"),
    ("composite",           "35946000",  "Composite Resin Restoration"),
    ("amalgam",             "173171007", "Amalgam Restoration"),
    ("crown",               "73903008",  "Dental Crown"),
    ("inlay",               "173171007", "Dental Inlay"),
    ("onlay",               "173171007", "Dental Onlay"),
    ("veneer",              "173165009", "Dental Veneer"),
    # --- Periodontics ---
    ("scaling",             "34043003",  "Dental Scaling"),
    ("root planing",        "34043003",  "Root Planing"),
    ("teeth cleaning",      "29676007",  "Dental Prophylaxis"),
    ("prophylaxis",         "29676007",  "Dental Prophylaxis"),
    ("deep cleaning",       "29676007",  "Periodontal Debridement"),
    # --- Orthodontics ---
    ("braces adj",          "182813001", "Orthodontic Adjustment"),
    ("braces",              "182813001", "Orthodontic Brace Fitting"),
    ("ortho consult",       "11429006",  "Orthodontic Consultation"),
    ("orthodontic",         "182813001", "Orthodontic Treatment"),
    # --- Prosthodontics ---
    ("denture",             "173171007", "Denture Fitting"),
    ("bridge",              "173171007", "Dental Bridge"),
    # --- Diagnostics / Preventive ---
    ("checkup",             "35394009",  "Dental Checkup"),
    ("consultation",        "11429006",  "Dental Consultation"),
    ("x-ray",               "363680008", "Dental Radiograph"),
    ("radiograph",          "363680008", "Dental Radiograph"),
    ("fluoride",            "234723000", "Fluoride Treatment"),
    ("sealant",             "234723000", "Dental Sealant Application"),
    # --- Whitening / Cosmetic ---
    ("whitening",           "173165009", "Tooth Whitening"),
    ("bleaching",           "173165009", "Tooth Bleaching"),
]

# Pre-built exact-match dict for the Dentix procedure_type field choices
# (faster lookup for the known set)
_EXACT_CODING: dict[str, dict] = {
    "Teeth Cleaning":      {"code": "29676007",  "display": "Dental Prophylaxis"},
    "Filling":             {"code": "35946000",  "display": "Dental Filling"},
    "Implant":             {"code": "173171007", "display": "Dental Implant Placement"},
    "Consultation":        {"code": "11429006",  "display": "Dental Consultation"},
    "Root Canal Treatment":{"code": "34043003",  "display": "Root Canal Treatment"},
    "Checkup":             {"code": "35394009",  "display": "Dental Checkup"},
    "Veneers":             {"code": "173165009", "display": "Dental Veneer"},
    "Ortho Consult":       {"code": "11429006",  "display": "Orthodontic Consultation"},
    "Braces Adj.":         {"code": "182813001", "display": "Orthodontic Adjustment"},
    "Surgery":             {"code": "699253003", "display": "Oral Surgery"},
}


def to_fhir(appointment: Any) -> dict | None:
    """
    Convert an api.Appointment instance to a FHIR R4 Procedure resource dict.

    Returns None if the appointment has no procedure_type set.

    Args:
        appointment: api.models.Appointment instance

    Returns:
        dict representing a FHIR R4 Procedure resource, or None
    """
    procedure_type: str = getattr(appointment, "procedure_type", None) or ""
    if not procedure_type:
        return None

    performed_dt = datetime.combine(
        appointment.date, appointment.time
    ).replace(tzinfo=dt_timezone.utc)

    resource: dict = {
        "resourceType": "Procedure",
        # Prefix id to avoid collision with Appointment id
        "id": f"proc-{appointment.id}",
        "meta": {
            "profile": ["http://hl7.org/fhir/StructureDefinition/Procedure"]
        },
        # --- Status ---
        # Derived from appointment status; defaults to "unknown" for unmapped values.
        "status": _STATUS_MAP.get(getattr(appointment, "status", ""), "unknown"),
        # --- Code ---
        # SNOMED CT code for the dental procedure.
        "code": _build_code(procedure_type),
        # --- Subject (Patient) ---
        "subject": {
            "reference": f"Patient/{appointment.patient.patient_id}",
            "display": getattr(appointment.patient, "name", ""),
        },
        # --- Encounter ---
        # Points to the Encounter (Examination) linked to this appointment.
        # Uses Encounter/ prefix per FHIR R4 spec (not Appointment/).
        "encounter": {"reference": f"Encounter/{appointment.id}"},
        # --- Performed Date/Time ---
        "performedDateTime": performed_dt.isoformat(),
        # --- Performer (Doctor) ---
        "performer": _build_performers(appointment),
        # --- Notes ---
        "note": [{"text": appointment.notes}] if getattr(appointment, "notes", None) else [],
    }

    resource = {k: v for k, v in resource.items() if v not in (None, [], {}, "")}
    return resource


def procedure_to_fhir(appointment: Any) -> dict:
    """
    Public entry point: convert an Appointment to a FHIR R4 Procedure resource.

    Fields mapped:
        - status           → FHIR Procedure status (completed / preparation / not-done)
        - code             → SNOMED CT code for the procedure type
        - subject          → "Patient/{patient_id}"
        - encounter        → "Encounter/{appointment.id}"
        - performedDateTime → appointment date + time (UTC)
        - performer        → "Practitioner/{doctor.id}" with full_display_name

    Args:
        appointment: api.models.Appointment instance

    Returns:
        dict — valid FHIR R4 Procedure resource

    Raises:
        ValueError: if appointment is None, has no id, no patient, or no
                    procedure_type
        RuntimeError: wraps unexpected exceptions with context
    """
    if appointment is None:
        raise ValueError(
            "procedure_to_fhir() received None; an Appointment instance is required."
        )
    if not getattr(appointment, "id", None):
        raise ValueError(
            "Appointment has no id; ensure the object is saved before "
            "calling procedure_to_fhir()."
        )
    if not getattr(appointment, "patient", None):
        raise ValueError(f"Appointment id={appointment.id} has no linked patient.")
    if not getattr(appointment, "procedure_type", None):
        raise ValueError(
            f"Appointment id={appointment.id} has no procedure_type; "
            "cannot generate a Procedure resource."
        )

    try:
        return to_fhir(appointment)
    except Exception as exc:
        raise RuntimeError(
            f"Failed to build FHIR Procedure for "
            f"Appointment id={getattr(appointment, 'id', '?')}: {exc}"
        ) from exc


def procedure_from_parts(
    patient: Any,
    procedure_name: str,
    encounter_id: Any,
    doctor: Any = None,
    status: str = "completed",
    performed_datetime: datetime | None = None,
    notes: str | None = None,
    procedure_id: str | None = None,
) -> dict:
    """
    Build a FHIR R4 Procedure resource from individual parts.

    Use this when you have a patient, a procedure name, and an encounter id
    but no saved Appointment instance — for example when calling from a view
    or the Django shell.

    Args:
        patient:            api.models.ClinicPatient instance
        procedure_name:     free-text procedure name (e.g. "Root canal",
                            "Extraction", "Filling", "Crown", "Scaling")
        encounter_id:       id of the related Encounter
        doctor:             optional api.models.ClinicUser instance (performer)
        status:             FHIR Procedure status code (default "completed")
        performed_datetime: when the procedure was performed (default: now UTC)
        notes:              optional free-text note
        procedure_id:       optional explicit FHIR id

    Returns:
        dict — valid FHIR R4 Procedure resource

    Raises:
        ValueError: if patient or procedure_name are missing
    """
    if patient is None:
        raise ValueError("procedure_from_parts() requires a patient instance.")
    if not procedure_name or not procedure_name.strip():
        raise ValueError("procedure_from_parts() requires a non-empty procedure_name.")

    fhir_id = procedure_id or f"proc-{encounter_id}"
    performed = (performed_datetime or datetime.now(dt_timezone.utc)).isoformat()

    resource: dict = {
        "resourceType": "Procedure",
        "id": str(fhir_id),
        "meta": {
            "profile": ["http://hl7.org/fhir/StructureDefinition/Procedure"]
        },
        "status": status,
        "code": _build_code(procedure_name),
        "subject": {
            "reference": f"Patient/{patient.patient_id}",
            "display": getattr(patient, "name", ""),
        },
        "encounter": {"reference": f"Encounter/{encounter_id}"},
        "performedDateTime": performed,
        "performer": _build_performer_from_user(doctor),
        "note": [{"text": notes}] if notes else [],
    }

    resource = {k: v for k, v in resource.items() if v not in (None, [], {}, "")}
    return resource


# ---------------------------------------------------------------------------
# Private helpers
# ---------------------------------------------------------------------------

def _build_code(procedure_name: str) -> dict:
    """
    Build a FHIR CodeableConcept for a dental procedure.

    Tries an exact match against the Dentix procedure_type choices first,
    then falls back to a case-insensitive substring scan of the SNOMED table.
    Unknown procedures get a text-only concept (still valid FHIR R4).
    """
    # 1. Exact match (Dentix procedure_type field values)
    exact = _EXACT_CODING.get(procedure_name)
    if exact:
        return {
            "coding": [{"system": "http://snomed.info/sct", **exact}],
            "text": procedure_name,
        }

    # 2. Substring match for free-text procedure names
    lower = procedure_name.lower()
    for keyword, code, display in _PROCEDURE_SNOMED:
        if keyword in lower:
            return {
                "coding": [
                    {
                        "system": "http://snomed.info/sct",
                        "code": code,
                        "display": display,
                    }
                ],
                "text": procedure_name,
            }

    # 3. Text-only fallback
    return {"text": procedure_name}


def _build_performers(appointment: Any) -> list[dict]:
    """Build FHIR Procedure.performer list from the appointment's doctor."""
    doctor = getattr(appointment, "doctor", None)
    if not doctor:
        return []
    return [
        {
            "actor": {
                "reference": f"Practitioner/{doctor.id}",
                "display": getattr(doctor, "full_display_name", str(doctor)),
            }
        }
    ]


def _build_performer_from_user(doctor: Any) -> list[dict]:
    """Build FHIR Procedure.performer list from a ClinicUser instance."""
    if not doctor:
        return []
    return [
        {
            "actor": {
                "reference": f"Practitioner/{doctor.id}",
                "display": getattr(doctor, "full_display_name", str(doctor)),
            }
        }
    ]
