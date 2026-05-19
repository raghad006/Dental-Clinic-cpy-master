"""
FHIR R4 Practitioner resource mapper.

Spec: https://www.hl7.org/fhir/R4/practitioner.html

Maps Dentix's ClinicUser model → FHIR Practitioner resource.

ClinicUser fields used:
  id            → id / identifier[0].value
  first_name    → name[0].given
  last_name     → name[0].family
  email         → telecom[0]
  role          → qualification[0].code  (doctor | nurse | admin)
"""

from __future__ import annotations
from typing import Any

SYSTEM_STAFF_ID = "https://dentix.do/fhir/identifier/staff-id"
SYSTEM_EMAIL = "email"

# Map Dentix roles to SNOMED CT practitioner role codes
# SNOMED CT: 158965000 = Doctor, 224535009 = Registered Nurse, 308050009 = Admin
_ROLE_CODING: dict[str, dict] = {
    "doctor": {
        "system": "http://snomed.info/sct",
        "code": "158965000",
        "display": "Doctor",
    },
    "nurse": {
        "system": "http://snomed.info/sct",
        "code": "224535009",
        "display": "Registered Nurse",
    },
    "admin": {
        "system": "http://snomed.info/sct",
        "code": "308050009",
        "display": "Administrative Staff",
    },
}


def to_fhir(user: Any) -> dict:
    """
    Convert a ClinicUser instance to a FHIR R4 Practitioner resource dict.

    Args:
        user: api.models.ClinicUser instance

    Returns:
        dict representing a FHIR R4 Practitioner resource
    """
    # full_display_name is a @property on ClinicUser that prepends the role
    # prefix (Dr_, Nrs_, Admn_) — we use getattr so this degrades gracefully
    # if the method is ever renamed or the model is swapped.
    display_name: str = getattr(user, "full_display_name", None) or _fallback_name(user)

    resource: dict = {
        "resourceType": "Practitioner",
        # FHIR logical id — uses Django PK
        "id": str(user.id),
        "meta": {
            "profile": ["http://hl7.org/fhir/StructureDefinition/Practitioner"]
        },
        # --- Identifier ---
        # Internal staff ID so external systems can reference this practitioner.
        "identifier": [
            {
                "use": "official",
                "system": SYSTEM_STAFF_ID,
                "value": str(user.id),
            }
        ],
        # --- Active flag ---
        # ClinicUser inherits AbstractUser.is_active; defaults to True if absent.
        "active": getattr(user, "is_active", True),
        # --- Name ---
        # full_display_name is used as the canonical text representation.
        # first_name / last_name are included as given / family when present.
        "name": [_build_name(user, display_name)],
        # --- Telecom ---
        # Only email is stored on ClinicUser; skipped if blank.
        "telecom": _build_telecom(user),
        # --- Qualification ---
        # Maps the Dentix role to a SNOMED CT code inside a qualification block.
        "qualification": [_build_qualification(getattr(user, "role", ""))],
    }

    # Strip empty lists so the payload stays clean
    resource = {k: v for k, v in resource.items() if v not in ([], None, {})}
    return resource


def practitioner_to_fhir(doctor: Any) -> dict:
    """
    Public entry point: convert a ClinicUser instance to a FHIR R4 Practitioner resource.

    Uses ``full_display_name`` (a @property on ClinicUser) as the canonical
    name text, with role-based prefix (Dr., Nrs., Admn.).  All fields are
    read via ``getattr`` so missing attributes are skipped gracefully without
    raising AttributeError.

    Fields mapped:
        - id           → FHIR logical id + identifier (staff-id system)
        - name         → HumanName using full_display_name as text,
                         first_name as given, last_name as family
        - telecom      → work email (skipped if blank)
        - qualification → SNOMED CT code derived from role
        - active       → from AbstractUser.is_active

    Args:
        doctor: api.models.ClinicUser instance (any role — doctor, nurse, admin)

    Returns:
        dict — valid FHIR R4 Practitioner resource ready for JSON serialisation

    Raises:
        ValueError: if ``doctor`` is None or has no ``id`` (unsaved instance)
        RuntimeError: wraps any unexpected exception with context information
    """
    if doctor is None:
        raise ValueError(
            "practitioner_to_fhir() received None; a ClinicUser instance is required."
        )

    # An unsaved Django model has pk=None — we can't build a meaningful resource
    if not getattr(doctor, "id", None):
        raise ValueError(
            "ClinicUser instance has no id; ensure the object is saved before "
            "calling practitioner_to_fhir()."
        )

    try:
        return to_fhir(doctor)
    except Exception as exc:
        raise RuntimeError(
            f"Failed to build FHIR Practitioner resource for "
            f"ClinicUser id={getattr(doctor, 'id', '?')}: {exc}"
        ) from exc


# ---------------------------------------------------------------------------
# Private helpers
# ---------------------------------------------------------------------------

def _fallback_name(user: Any) -> str:
    """
    Build a display name from first_name / last_name when full_display_name
    is unavailable.  Returns the email address as a last resort.
    """
    first: str = getattr(user, "first_name", "") or ""
    last: str = getattr(user, "last_name", "") or ""
    full = f"{first} {last}".strip()
    return full or getattr(user, "email", f"user-{getattr(user, 'id', '?')}")


def _build_name(user: Any, display_name: str) -> dict:
    """
    Build a FHIR HumanName element for a ClinicUser.

    Uses full_display_name as the canonical ``text`` value.
    first_name → given, last_name → family (both optional).
    Role prefix (Dr., Nrs., Admn.) is included when the role is set.
    """
    name: dict = {
        "use": "official",
        # full_display_name is the authoritative human-readable string
        "text": display_name,
    }

    first: str = getattr(user, "first_name", "") or ""
    last: str = getattr(user, "last_name", "") or ""
    role: str = getattr(user, "role", "") or ""

    if first:
        name["given"] = [first]
    if last:
        name["family"] = last

    prefix = _role_prefix(role)
    if prefix:
        name["prefix"] = [prefix]

    return name


def _build_telecom(user: Any) -> list[dict]:
    """
    Build FHIR ContactPoint list from the ClinicUser email field.
    Returns an empty list if email is blank so the field is omitted cleanly.
    """
    email: str = getattr(user, "email", "") or ""
    if not email:
        return []
    return [
        {
            "system": SYSTEM_EMAIL,
            "value": email,
            "use": "work",
            "rank": 1,
        }
    ]


def _role_prefix(role: str) -> str:
    """Return a human-readable name prefix for the given Dentix role."""
    return {"doctor": "Dr.", "nurse": "Nrs.", "admin": "Admn."}.get(role, "")


def _build_qualification(role: str) -> dict:
    """
    Build a FHIR Practitioner.qualification block from a Dentix role string.

    The qualification.code uses SNOMED CT codes that best represent each role:
      158965000 = Doctor
      224535009 = Registered Nurse
      308050009 = Administrative Staff
    """
    coding = _ROLE_CODING.get(role, {
        "system": "http://snomed.info/sct",
        "code": "unknown",
        "display": role.capitalize() if role else "Unknown",
    })
    return {
        "code": {
            "coding": [coding],
            "text": coding.get("display", role),
        }
    }
