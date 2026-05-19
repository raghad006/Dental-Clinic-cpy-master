"""
FHIR R4 Patient resource mapper.

Spec: https://www.hl7.org/fhir/R4/patient.html

Maps Dentix's ClinicPatient model → FHIR Patient resource.

ClinicPatient fields used:
  patient_id        → identifier[0].value  (clinic MRN)
  name              → name[0].text / family+given split
  age               → extension (age-in-years) — DOB not stored on ClinicPatient
  gender            → gender  (mapped to FHIR AdministrativeGender codes)
  phone             → telecom[0]
  email             → telecom[1]
  address           → address[0].text
  blood_type        → extension (blood-type)
  allergies         → extension (allergy-summary)
  medical_history   → extension (medical-history-json)
  emergency_contact → contact[0].name.text
"""

from __future__ import annotations
from typing import Any

# FHIR system URIs
SYSTEM_MRN = "https://dentix.do/fhir/identifier/mrn"
SYSTEM_PHONE = "phone"
SYSTEM_EMAIL = "email"
EXT_BASE = "https://dentix.do/fhir/StructureDefinition"

# Mapping from Dentix free-text gender values to FHIR AdministrativeGender codes
# FHIR allowed values: male | female | other | unknown
_GENDER_MAP: dict[str, str] = {
    "male": "male",
    "m": "male",
    "female": "female",
    "f": "female",
    "other": "other",
}


def to_fhir(patient: Any) -> dict:
    """
    Convert a ClinicPatient instance to a FHIR R4 Patient resource dict.

    Args:
        patient: api.models.ClinicPatient instance

    Returns:
        dict representing a FHIR R4 Patient resource (not yet serialised to JSON)
    """
    resource: dict = {
        "resourceType": "Patient",
        # Logical id — uses the clinic's own patient_id as the FHIR id
        "id": str(patient.patient_id),
        "meta": {
            "profile": ["http://hl7.org/fhir/StructureDefinition/Patient"]
        },
        # --- Identifier ---
        # The clinic's internal MRN (Medical Record Number) is surfaced as an
        # identifier so external systems can correlate records.
        "identifier": [
            {
                "use": "official",
                "system": SYSTEM_MRN,
                "value": str(patient.patient_id),
            }
        ],
        # --- Name ---
        # ClinicPatient stores a single full-name string.  We split on the first
        # space to produce family/given; if splitting is not possible we fall back
        # to HumanName.text only.
        "name": [_build_name(patient.name)],
        # --- Gender ---
        "gender": _map_gender(patient.gender),
        # --- Birth Date ---
        # ClinicPatient does not store a date_of_birth; we use getattr so this
        # works gracefully if the field is ever added or a different model is passed.
        "birthDate": _build_birth_date(patient),
        # --- Telecom ---
        "telecom": _build_telecom(patient),
        # --- Address ---
        "address": _build_address(patient),
        # --- Contact (emergency) ---
        "contact": _build_contacts(patient),
        # --- Extensions (non-standard fields) ---
        "extension": _build_extensions(patient),
    }

    # Remove empty lists/None/empty dicts to keep the payload clean
    resource = {k: v for k, v in resource.items() if v not in ([], None, {})}
    return resource


def patient_to_fhir(patient: Any) -> dict:
    """
    Public entry point: convert a ClinicPatient instance to a FHIR R4 Patient resource.

    This is the canonical function name expected by external callers and views.
    It delegates to ``to_fhir()`` and wraps any unexpected errors with a clear
    message so callers never receive a raw traceback.

    Fields mapped (skipped gracefully if absent on the model):
        - id          → FHIR logical id + identifier MRN
        - name        → HumanName (text, given, family)
        - gender      → AdministrativeGender code
        - birthDate   → ISO 8601 date string (if date_of_birth is present)
        - telecom     → phone (mobile) and email (home)
        - address     → free-text physical address

    Args:
        patient: api.models.ClinicPatient instance (or any object with
                 compatible attributes)

    Returns:
        dict — valid FHIR R4 Patient resource ready for JSON serialisation

    Raises:
        ValueError: if ``patient`` is None or missing the required ``patient_id``
                    or ``name`` fields
        RuntimeError: wraps any unexpected exception with context information
    """
    if patient is None:
        raise ValueError("patient_to_fhir() received None; a ClinicPatient instance is required.")

    # Guard the two fields that are always required for a meaningful resource
    if not getattr(patient, "patient_id", None):
        raise ValueError(
            f"ClinicPatient instance is missing 'patient_id' (pk={getattr(patient, 'pk', '?')})."
        )
    if not getattr(patient, "name", None):
        raise ValueError(
            f"ClinicPatient '{patient.patient_id}' is missing 'name'."
        )

    try:
        return to_fhir(patient)
    except Exception as exc:
        raise RuntimeError(
            f"Failed to build FHIR Patient resource for patient_id='{getattr(patient, 'patient_id', '?')}': {exc}"
        ) from exc


# ---------------------------------------------------------------------------
# Private helpers
# ---------------------------------------------------------------------------

def _build_name(full_name: str) -> dict:
    """Split a full name string into FHIR HumanName components."""
    parts = full_name.strip().split(" ", 1)
    name_obj: dict = {"use": "official", "text": full_name}
    if len(parts) == 2:
        name_obj["given"] = [parts[0]]
        name_obj["family"] = parts[1]
    else:
        name_obj["family"] = full_name
    return name_obj


def _map_gender(gender_str: str | None) -> str:
    """Map Dentix gender string to a FHIR AdministrativeGender code."""
    if not gender_str:
        return "unknown"
    return _GENDER_MAP.get(gender_str.lower(), "other")


def _build_birth_date(patient: Any) -> str | None:
    """
    Return an ISO 8601 date string for FHIR birthDate, or None if not available.

    ClinicPatient stores age (integer) rather than date_of_birth.  We use
    getattr so this works gracefully for any model that does carry the field
    (e.g. api.models.Patient which has date_of_birth).
    """
    dob = getattr(patient, "date_of_birth", None)
    if dob is None:
        return None
    # date objects have isoformat(); strings are passed through as-is
    return dob.isoformat() if hasattr(dob, "isoformat") else str(dob)


def _build_telecom(patient: Any) -> list[dict]:
    """Build FHIR ContactPoint list from phone and email fields."""
    telecom = []
    if patient.phone:
        telecom.append({
            "system": SYSTEM_PHONE,
            "value": patient.phone,
            "use": "mobile",
            "rank": 1,
        })
    if patient.email:
        telecom.append({
            "system": SYSTEM_EMAIL,
            "value": patient.email,
            "use": "home",
            "rank": 2,
        })
    return telecom


def _build_address(patient: Any) -> list[dict]:
    """Build FHIR Address list from the free-text address field."""
    if not patient.address:
        return []
    return [{"use": "home", "type": "physical", "text": patient.address}]


def _build_contacts(patient: Any) -> list[dict]:
    """Build FHIR Patient.contact list from emergency_contact field."""
    if not patient.emergency_contact:
        return []
    return [
        {
            "relationship": [
                {
                    "coding": [
                        {
                            "system": "http://terminology.hl7.org/CodeSystem/v2-0131",
                            "code": "C",
                            "display": "Emergency Contact",
                        }
                    ]
                }
            ],
            "name": {"text": patient.emergency_contact},
        }
    ]


def _build_extensions(patient: Any) -> list[dict]:
    """
    Build FHIR extensions for fields that have no standard Patient mapping:
      - age (integer, since DOB is not stored on ClinicPatient)
      - blood_type
      - allergies (free-text summary)
      - medical_history (raw JSON snapshot)
    """
    extensions = []

    # Age extension — FHIR Patient normally uses birthDate; since ClinicPatient
    # only stores age as an integer we surface it as a custom extension.
    if patient.age is not None:
        extensions.append({
            "url": f"{EXT_BASE}/patient-age-years",
            "valueInteger": patient.age,
        })

    # Blood type extension
    if patient.blood_type:
        extensions.append({
            "url": f"{EXT_BASE}/patient-blood-type",
            "valueString": patient.blood_type,
        })

    # Allergy summary extension (free-text; for structured allergies use
    # AllergyIntolerance resources instead)
    if patient.allergies:
        extensions.append({
            "url": f"{EXT_BASE}/patient-allergy-summary",
            "valueString": patient.allergies,
        })

    # Medical history JSON snapshot extension
    if patient.medical_history:
        extensions.append({
            "url": f"{EXT_BASE}/patient-medical-history",
            "valueString": str(patient.medical_history),
        })

    return extensions
