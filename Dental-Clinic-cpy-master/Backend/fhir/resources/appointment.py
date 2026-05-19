"""
FHIR R4 Appointment resource mapper.

Spec: https://www.hl7.org/fhir/R4/appointment.html

Maps Dentix's api.Appointment model → FHIR Appointment resource.

Appointment fields used:
  id               → id
  patient          → participant[0] (subject, required)
  doctor           → participant[1] (practitioner)
  date + time      → start / end  (end = start + 60 min default)
  status           → status  (mapped to FHIR AppointmentStatus codes)
  procedure_type   → serviceType[0].coding
  notes            → comment
  phone_number     → extension (contact-phone)
"""

from __future__ import annotations
from datetime import datetime, timedelta, timezone as dt_timezone
from typing import Any

FHIR_BASE = "https://dentix.do/fhir"
EXT_BASE = f"{FHIR_BASE}/StructureDefinition"

# Map Dentix appointment statuses → FHIR AppointmentStatus codes
# FHIR codes: proposed | pending | booked | arrived | fulfilled | cancelled |
#             noshow | entered-in-error | checked-in | waitlist
_STATUS_MAP: dict[str, str] = {
    "Awaiting": "booked",
    "Checked In": "arrived",
    "Cancelled": "cancelled",
}

# Map Dentix procedure types → SNOMED CT codes for dental procedures
# These are approximate SNOMED CT codes; adjust to your jurisdiction's value set.
_PROCEDURE_CODING: dict[str, dict] = {
    "Teeth Cleaning": {"code": "29676007", "display": "Teeth Cleaning"},
    "Filling": {"code": "35946000", "display": "Dental Filling"},
    "Implant": {"code": "173171007", "display": "Dental Implant"},
    "Consultation": {"code": "11429006", "display": "Consultation"},
    "Root Canal Treatment": {"code": "34043003", "display": "Root Canal Treatment"},
    "Checkup": {"code": "35394009", "display": "Dental Checkup"},
    "Veneers": {"code": "173165009", "display": "Dental Veneers"},
    "Ortho Consult": {"code": "11429006", "display": "Orthodontic Consultation"},
    "Braces Adj.": {"code": "182813001", "display": "Orthodontic Adjustment"},
    "Surgery": {"code": "699253003", "display": "Oral Surgery"},
}

# Default appointment duration in minutes (no duration stored on the model)
DEFAULT_DURATION_MINUTES = 60


def to_fhir(appointment: Any) -> dict:
    """
    Convert an api.Appointment instance to a FHIR R4 Appointment resource dict.

    Args:
        appointment: api.models.Appointment instance

    Returns:
        dict representing a FHIR R4 Appointment resource
    """
    start_dt = _combine_datetime(appointment.date, appointment.time)
    end_dt = start_dt + timedelta(minutes=DEFAULT_DURATION_MINUTES)

    resource: dict = {
        "resourceType": "Appointment",
        "id": str(appointment.id),
        "meta": {
            "profile": ["http://hl7.org/fhir/StructureDefinition/Appointment"]
        },
        # --- Status ---
        # FHIR requires a status; we map Dentix statuses to the closest FHIR code.
        "status": _STATUS_MAP.get(appointment.status, "booked"),
        # --- Service Type ---
        # The dental procedure type is mapped to a SNOMED CT code.
        "serviceType": _build_service_type(appointment.procedure_type),
        # --- Start / End ---
        # FHIR Appointment.start and .end are ISO 8601 dateTime strings with timezone.
        "start": start_dt.isoformat(),
        "end": end_dt.isoformat(),
        # --- Participants ---
        # FHIR requires at least one participant.  We include the patient and,
        # if present, the attending doctor.
        "participant": _build_participants(appointment),
        # --- Comment ---
        # Free-text notes from the appointment.
        "comment": appointment.notes or "",
        # --- Extensions ---
        "extension": _build_extensions(appointment),
    }

    # Drop empty/null fields
    resource = {k: v for k, v in resource.items() if v not in ([], None, "", {})}
    return resource


def appointment_to_fhir(appointment: Any) -> dict:
    """
    Public entry point: convert an api.Appointment instance to a FHIR R4
    Appointment resource.

    Participants are built as FHIR References using the standard formats:
      - Patient   → ``"Patient/{patient_id}"``
      - Practitioner → ``"Practitioner/{doctor.id}"``

    The doctor participant is optional — if the appointment has no assigned
    doctor the participant list will contain only the patient, which is still
    FHIR-valid (at least one participant is required).

    start / end are derived from appointment.date + appointment.time.
    end = start + 60 minutes (default duration; not stored on the model).

    Fields mapped:
        - id          → FHIR logical id
        - status      → mapped to FHIR AppointmentStatus code
        - start / end → UTC ISO 8601 dateTime strings
        - participant → Patient + optional Practitioner references
        - serviceType → SNOMED CT code for procedure_type (if set)
        - comment     → appointment notes (if set)

    Args:
        appointment: api.models.Appointment instance

    Returns:
        dict — valid FHIR R4 Appointment resource ready for JSON serialisation

    Raises:
        ValueError: if ``appointment`` is None, has no ``id``, or has no
                    linked patient
        RuntimeError: wraps any unexpected exception with context information
    """
    if appointment is None:
        raise ValueError(
            "appointment_to_fhir() received None; an Appointment instance is required."
        )

    if not getattr(appointment, "id", None):
        raise ValueError(
            "Appointment instance has no id; ensure the object is saved before "
            "calling appointment_to_fhir()."
        )

    # A patient is required to build a valid participant list
    if not getattr(appointment, "patient", None):
        raise ValueError(
            f"Appointment id={appointment.id} has no linked patient."
        )

    try:
        return to_fhir(appointment)
    except Exception as exc:
        raise RuntimeError(
            f"Failed to build FHIR Appointment resource for "
            f"Appointment id={getattr(appointment, 'id', '?')}: {exc}"
        ) from exc


# ---------------------------------------------------------------------------
# Private helpers
# ---------------------------------------------------------------------------

def _combine_datetime(date: Any, time: Any) -> datetime:
    """Combine a date and time object into a UTC-aware datetime."""
    naive = datetime.combine(date, time)
    return naive.replace(tzinfo=dt_timezone.utc)


def _build_service_type(procedure_type: str | None) -> list[dict]:
    """Map a Dentix procedure type string to a FHIR serviceType CodeableConcept."""
    if not procedure_type:
        return []
    coding = _PROCEDURE_CODING.get(procedure_type, {
        "code": "unknown",
        "display": procedure_type,
    })
    return [
        {
            "coding": [
                {
                    "system": "http://snomed.info/sct",
                    **coding,
                }
            ],
            "text": procedure_type,
        }
    ]


def _build_participants(appointment: Any) -> list[dict]:
    """
    Build FHIR Appointment.participant list.

    Each participant entry contains:
      - actor: Reference to Patient or Practitioner
      - status: accepted | declined | tentative | needs-action
    """
    participants = []

    # Patient participant (always present)
    participants.append({
        "actor": {
            "reference": f"Patient/{appointment.patient.patient_id}",
            "display": appointment.patient.name,
        },
        "required": "required",
        "status": "accepted",
    })

    # Doctor participant (optional — doctor may be null)
    if appointment.doctor:
        participants.append({
            "actor": {
                "reference": f"Practitioner/{appointment.doctor.id}",
                "display": appointment.doctor.full_display_name,
            },
            "required": "required",
            "status": "accepted",
        })

    return participants


def _build_extensions(appointment: Any) -> list[dict]:
    """Build extensions for fields without a standard FHIR Appointment mapping."""
    extensions = []
    if appointment.phone_number:
        extensions.append({
            "url": f"{EXT_BASE}/appointment-contact-phone",
            "valueString": appointment.phone_number,
        })
    return extensions
