"""
FHIR R4 Observation resource mapper.

Spec: https://www.hl7.org/fhir/R4/observation.html

Two entry points are provided:

1. observation_to_fhir(tooth_exam)
   Maps a medical_records.ToothExamination instance → FHIR Observation.
   Produces a structured panel with periodontal components (pocket depth,
   bleeding, mobility, status, shade, last cleaned).

2. observation_from_parts(patient, code_text, value, ...)
   Builds a FHIR Observation from loose clinical data — use this for
   subjective/objective findings like tooth pain severity, swelling,
   or infection signs that are not stored as ToothExamination rows.

LOINC codes used:
  32693-4  Tooth pocket depth panel
  38341003 Pain severity (SNOMED)
  65124004 Swelling (SNOMED)
  40733004 Infection (SNOMED)

SNOMED CT codes used:
  38199008  Tooth structure
  16962008  Bleeding on probing
  425403007 Tooth mobility
"""

from __future__ import annotations
from datetime import datetime, timezone as dt_timezone
from typing import Any

# ---------------------------------------------------------------------------
# FHIR Observation.status codes (R4)
# registered | preliminary | final | amended | corrected |
# cancelled   | entered-in-error | unknown
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# Clinical observation type → LOINC / SNOMED lookup
# Used by observation_from_parts to auto-assign a coded concept.
# ---------------------------------------------------------------------------
_OBS_CODING: list[tuple[str, str, str, str]] = [
    # (keyword, system, code, display)
    # --- Pain ---
    ("pain severity",  "http://loinc.org",        "72514-3", "Pain severity - 0-10 verbal numeric rating"),
    ("tooth pain",     "http://snomed.info/sct",   "38341003","Toothache"),
    ("pain",           "http://snomed.info/sct",   "22253000","Pain"),
    # --- Swelling ---
    ("swelling",       "http://snomed.info/sct",   "65124004","Swelling"),
    ("oedema",         "http://snomed.info/sct",   "65124004","Oedema"),
    ("edema",          "http://snomed.info/sct",   "65124004","Oedema"),
    # --- Infection ---
    ("infection",      "http://snomed.info/sct",   "40733004","Infection"),
    ("abscess",        "http://snomed.info/sct",   "73170009","Dental abscess"),
    ("pus",            "http://snomed.info/sct",   "11311000","Purulent discharge"),
    # --- Bleeding ---
    ("bleeding",       "http://snomed.info/sct",   "16962008","Bleeding on probing"),
    ("haemorrhage",    "http://snomed.info/sct",   "50960005","Haemorrhage"),
    # --- Mobility ---
    ("mobility",       "http://snomed.info/sct",   "425403007","Tooth mobility"),
    # --- Sensitivity ---
    ("sensitivity",    "http://snomed.info/sct",   "37084007","Sensitive teeth"),
    ("hypersensitivity","http://snomed.info/sct",  "37084007","Dentinal hypersensitivity"),
    # --- General ---
    ("tenderness",     "http://snomed.info/sct",   "247348008","Tenderness"),
    ("discomfort",     "http://snomed.info/sct",   "22253000","Discomfort"),
    ("halitosis",      "http://snomed.info/sct",   "79879001","Halitosis"),
    ("trismus",        "http://snomed.info/sct",   "246636008","Trismus"),
    ("xerostomia",     "http://snomed.info/sct",   "56893005","Xerostomia"),
]

# Interpretation code → FHIR ObservationInterpretation coding
# System: http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation
_INTERPRETATION_CODING: dict[str, dict] = {
    "normal":   {"code": "N",  "display": "Normal"},
    "abnormal": {"code": "A",  "display": "Abnormal"},
    "high":     {"code": "H",  "display": "High"},
    "low":      {"code": "L",  "display": "Low"},
    "critical": {"code": "AA", "display": "Critical"},
    "positive": {"code": "POS","display": "Positive"},
    "negative": {"code": "NEG","display": "Negative"},
}

# LOINC tooth exam panel code
_LOINC_TOOTH_EXAM   = "32693-4"
_LOINC_TOOTH_DISPLAY = "Tooth examination panel"
_SNOMED_TOOTH        = "38199008"


# ===========================================================================
# Public entry points
# ===========================================================================

def observation_to_fhir(tooth_exam: Any) -> dict:
    """
    Convert a medical_records.ToothExamination instance to a FHIR R4 Observation.

    Produces a structured panel Observation with periodontal measurement
    components (pocket depth, bleeding on probing, mobility, tooth status,
    shade, last cleaned date).

    Args:
        tooth_exam: medical_records.models.ToothExamination instance

    Returns:
        dict — valid FHIR R4 Observation resource

    Raises:
        ValueError: if tooth_exam is None or has no id / linked examination
        RuntimeError: wraps unexpected exceptions
    """
    if tooth_exam is None:
        raise ValueError(
            "observation_to_fhir() received None; "
            "a ToothExamination instance is required."
        )
    if not getattr(tooth_exam, "id", None):
        raise ValueError(
            "ToothExamination has no id; ensure the object is saved before "
            "calling observation_to_fhir()."
        )
    if not getattr(tooth_exam, "examination", None):
        raise ValueError(
            f"ToothExamination id={tooth_exam.id} has no linked Examination."
        )

    try:
        return to_fhir(tooth_exam)
    except Exception as exc:
        raise RuntimeError(
            f"Failed to build FHIR Observation for "
            f"ToothExamination id={getattr(tooth_exam, 'id', '?')}: {exc}"
        ) from exc


def observation_from_parts(
    patient: Any,
    code_text: str,
    value: str,
    encounter_id: Any = None,
    doctor: Any = None,
    status: str = "final",
    interpretation: str | None = None,
    effective_datetime: datetime | None = None,
    observation_id: str | None = None,
) -> dict:
    """
    Build a FHIR R4 Observation from individual clinical data points.

    Use this for subjective/objective findings that are not stored as
    ToothExamination rows — e.g. tooth pain severity, swelling, infection
    signs recorded during a consultation.

    Examples:
        observation_from_parts(patient, "tooth pain severity", "7/10", ...)
        observation_from_parts(patient, "swelling", "Mild buccal swelling", ...)
        observation_from_parts(patient, "infection signs", "Purulent discharge present", ...)

    Args:
        patient:            api.models.ClinicPatient instance
        code_text:          human-readable observation name; also used for
                            SNOMED/LOINC keyword matching
        value:              the observed value as a string (valueString)
        encounter_id:       optional id of the related Encounter
        doctor:             optional api.models.ClinicUser instance (performer)
        status:             FHIR Observation status (default "final")
        interpretation:     optional clinical interpretation keyword:
                            normal | abnormal | high | low | critical |
                            positive | negative
        effective_datetime: when the observation was made (default: now UTC)
        observation_id:     optional explicit FHIR id

    Returns:
        dict — valid FHIR R4 Observation resource

    Raises:
        ValueError: if patient or code_text or value are missing
    """
    if patient is None:
        raise ValueError("observation_from_parts() requires a patient instance.")
    if not code_text or not code_text.strip():
        raise ValueError("observation_from_parts() requires a non-empty code_text.")
    if not value or not value.strip():
        raise ValueError("observation_from_parts() requires a non-empty value.")

    fhir_id = observation_id or (
        f"obs-{encounter_id}-{code_text[:8].replace(' ', '-').lower()}"
        if encounter_id else f"obs-{code_text[:8].replace(' ', '-').lower()}"
    )
    effective = (effective_datetime or datetime.now(dt_timezone.utc)).isoformat()

    resource: dict = {
        "resourceType": "Observation",
        "id": fhir_id,
        "meta": {
            "profile": ["http://hl7.org/fhir/StructureDefinition/Observation"]
        },
        # --- Status ---
        # "final" = observation is complete and results are available.
        "status": status,
        # --- Category ---
        # "exam" = findings observed during a physical examination.
        "category": [
            {
                "coding": [
                    {
                        "system": "http://terminology.hl7.org/CodeSystem/observation-category",
                        "code": "exam",
                        "display": "Exam",
                    }
                ]
            }
        ],
        # --- Code ---
        # Auto-matched to SNOMED CT / LOINC via keyword scan; falls back to
        # text-only when no match is found (still valid FHIR R4).
        "code": _build_obs_code(code_text),
        # --- Subject (Patient) ---
        "subject": {
            "reference": f"Patient/{patient.patient_id}",
            "display": getattr(patient, "name", ""),
        },
        # --- Encounter ---
        "encounter": (
            {"reference": f"Encounter/{encounter_id}"}
            if encounter_id else None
        ),
        # --- Effective Date/Time ---
        "effectiveDateTime": effective,
        # --- Performer (Doctor) ---
        "performer": _build_performer_from_user(doctor),
        # --- Value ---
        # Stored as valueString — appropriate for qualitative clinical findings.
        # A numeric pain score would use valueQuantity in a full implementation.
        "valueString": value,
        # --- Interpretation ---
        # Optional clinical interpretation (normal / abnormal / high / etc.)
        "interpretation": _build_interpretation(interpretation),
    }

    resource = {k: v for k, v in resource.items() if v not in (None, [], {}, "")}
    return resource


# ===========================================================================
# Internal mapper (used by observation_to_fhir)
# ===========================================================================

def to_fhir(tooth_exam: Any) -> dict:
    """
    Convert a ToothExamination instance to a FHIR R4 Observation resource dict.

    Args:
        tooth_exam: medical_records.models.ToothExamination instance

    Returns:
        dict representing a FHIR R4 Observation resource
    """
    examination = tooth_exam.examination

    resource: dict = {
        "resourceType": "Observation",
        "id": f"obs-{tooth_exam.id}",
        "meta": {
            "profile": ["http://hl7.org/fhir/StructureDefinition/Observation"]
        },
        # --- Status ---
        "status": "final",
        # --- Category: exam ---
        "category": [
            {
                "coding": [
                    {
                        "system": "http://terminology.hl7.org/CodeSystem/observation-category",
                        "code": "exam",
                        "display": "Exam",
                    }
                ]
            }
        ],
        # --- Code ---
        # LOINC 32693-4 (tooth pocket depth panel) + SNOMED tooth structure
        "code": {
            "coding": [
                {
                    "system": "http://loinc.org",
                    "code": _LOINC_TOOTH_EXAM,
                    "display": _LOINC_TOOTH_DISPLAY,
                },
                {
                    "system": "http://snomed.info/sct",
                    "code": _SNOMED_TOOTH,
                    "display": f"Tooth {tooth_exam.tooth_number}",
                },
            ],
            "text": f"Tooth {tooth_exam.tooth_number} Examination",
        },
        # --- Subject ---
        "subject": {
            "reference": f"Patient/{examination.patient.patient_id}",
            "display": examination.patient.name,
        },
        # --- Effective Date ---
        "effectiveDateTime": (
            tooth_exam.updated_at.isoformat()
            if getattr(tooth_exam, "updated_at", None) else None
        ),
        # --- Performer ---
        "performer": _build_performers(examination),
        # --- Derived From (Encounter) ---
        "derivedFrom": [{"reference": f"Encounter/{examination.id}"}],
        # --- Components (one per clinical measurement) ---
        "component": _build_components(tooth_exam),
        # --- Notes ---
        "note": (
            [{"text": tooth_exam.clinical_note}]
            if getattr(tooth_exam, "clinical_note", None) else []
        ),
    }

    resource = {k: v for k, v in resource.items() if v not in (None, [], {}, "")}
    return resource


# ===========================================================================
# Private helpers
# ===========================================================================

def _build_obs_code(code_text: str) -> dict:
    """
    Build a FHIR CodeableConcept for a clinical observation.

    Scans code_text for known dental/clinical keywords and adds a SNOMED CT
    or LOINC coding entry when a match is found.  Falls back to text-only.
    """
    concept: dict = {"text": code_text}
    lower = code_text.lower()
    for keyword, system, code, display in _OBS_CODING:
        if keyword in lower:
            concept["coding"] = [{"system": system, "code": code, "display": display}]
            break
    return concept


def _build_interpretation(interpretation: str | None) -> list[dict]:
    """
    Build a FHIR interpretation CodeableConcept list.

    Accepts a plain keyword (normal, abnormal, high, low, critical,
    positive, negative) and maps it to the standard HL7 v3 coding.
    Returns an empty list when interpretation is None or unrecognised.
    """
    if not interpretation:
        return []
    coding = _INTERPRETATION_CODING.get(interpretation.lower())
    if not coding:
        return []
    return [
        {
            "coding": [
                {
                    "system": "http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation",
                    **coding,
                }
            ],
            "text": coding["display"],
        }
    ]


def _build_performers(examination: Any) -> list[dict]:
    """Return a FHIR Reference list for the performing practitioner."""
    doctor = getattr(examination, "doctor", None)
    if not doctor:
        return []
    return [
        {
            "reference": f"Practitioner/{doctor.id}",
            "display": getattr(doctor, "full_display_name", str(doctor)),
        }
    ]


def _build_performer_from_user(doctor: Any) -> list[dict]:
    """Return a FHIR Reference list from a ClinicUser instance."""
    if not doctor:
        return []
    return [
        {
            "reference": f"Practitioner/{doctor.id}",
            "display": getattr(doctor, "full_display_name", str(doctor)),
        }
    ]


def _build_components(tooth_exam: Any) -> list[dict]:
    """
    Build FHIR Observation.component entries for each periodontal measurement.

    1. Pocket depth  — JSON array of mm values per surface
    2. Bleeding      — JSON array of booleans per surface
    3. Mobility      — integer 0–3 (none / slight / moderate / severe)
    4. Tooth status  — clinical status string
    5. Tooth shade   — shade guide code (e.g. A2, B1)
    6. Last cleaned  — ISO 8601 date
    """
    components = []

    # 1. Pocket depth (LOINC 32693-4)
    if getattr(tooth_exam, "pocket_depth", None):
        components.append({
            "code": {
                "coding": [{"system": "http://loinc.org",
                             "code": "32693-4", "display": "Pocket depth"}],
                "text": "Pocket Depth (mm)",
            },
            "valueString": str(tooth_exam.pocket_depth),
        })

    # 2. Bleeding on probing (SNOMED 16962008)
    if getattr(tooth_exam, "bleeding", None):
        components.append({
            "code": {
                "coding": [{"system": "http://snomed.info/sct",
                             "code": "16962008", "display": "Bleeding on probing"}],
                "text": "Bleeding on Probing",
            },
            "valueString": str(tooth_exam.bleeding),
        })

    # 3. Mobility score (SNOMED 425403007)
    if getattr(tooth_exam, "mobility", None) is not None:
        components.append({
            "code": {
                "coding": [{"system": "http://snomed.info/sct",
                             "code": "425403007", "display": "Tooth mobility"}],
                "text": "Tooth Mobility",
            },
            "valueInteger": tooth_exam.mobility,
        })

    # 4. Tooth status
    if getattr(tooth_exam, "status", None):
        components.append({
            "code": {"text": "Tooth Status"},
            "valueString": tooth_exam.status,
        })

    # 5. Tooth shade
    if getattr(tooth_exam, "tooth_shade", None):
        components.append({
            "code": {"text": "Tooth Shade"},
            "valueString": tooth_exam.tooth_shade,
        })

    # 6. Last cleaned
    if getattr(tooth_exam, "last_cleaned", None):
        components.append({
            "code": {"text": "Last Cleaned"},
            "valueDate": tooth_exam.last_cleaned.isoformat(),
        })

    return components
