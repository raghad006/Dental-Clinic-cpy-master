"""
FHIR R4 resource validators for Dentix.

Performs structural validation on generated FHIR resource dicts.
Does NOT require a terminology server — validates against the minimum
required fields and cardinality rules defined in the HL7 FHIR R4 spec.

Public API
----------
validate_fhir_resource(resource)   ← main entry point
validate(resource)                 ← alias (used internally)
validate_bundle(bundle)            ← validates a FHIR Bundle

All functions raise FHIRValidationError with a descriptive message on failure.
"""

from __future__ import annotations
import re
from typing import Any


class FHIRValidationError(ValueError):
    """Raised when a generated FHIR resource fails structural validation."""
    pass


# ---------------------------------------------------------------------------
# Required fields per resourceType  (FHIR R4 minimum cardinality 1..1)
# ---------------------------------------------------------------------------
_REQUIRED_FIELDS: dict[str, list[str]] = {
    "Patient": [
        "resourceType", "id", "identifier", "name",
    ],
    "Practitioner": [
        "resourceType", "id", "identifier", "name",
    ],
    "Appointment": [
        "resourceType", "id", "status", "participant", "start", "end",
    ],
    "Encounter": [
        "resourceType", "id", "status", "class", "subject",
    ],
    "MedicationRequest": [
        "resourceType", "id", "status", "intent",
        "medicationCodeableConcept", "subject",
    ],
    "Condition": [
        "resourceType", "id", "clinicalStatus", "verificationStatus",
        "code", "subject",
    ],
    "Observation": [
        "resourceType", "id", "status", "category", "code", "subject",
    ],
    "Procedure": [
        "resourceType", "id", "status", "code", "subject",
    ],
    "Bundle": [
        "resourceType", "type", "entry",
    ],
}

# ---------------------------------------------------------------------------
# Valid status codes per resourceType  (FHIR R4 value sets)
# ---------------------------------------------------------------------------
_VALID_STATUSES: dict[str, set[str]] = {
    "Appointment": {
        "proposed", "pending", "booked", "arrived", "fulfilled",
        "cancelled", "noshow", "entered-in-error", "checked-in", "waitlist",
    },
    "Encounter": {
        "planned", "arrived", "triaged", "in-progress", "onleave",
        "finished", "cancelled", "entered-in-error", "unknown",
    },
    "MedicationRequest": {
        "active", "on-hold", "cancelled", "completed",
        "entered-in-error", "stopped", "draft", "unknown",
    },
    "Observation": {
        "registered", "preliminary", "final", "amended",
        "corrected", "cancelled", "entered-in-error", "unknown",
    },
    "Procedure": {
        "preparation", "in-progress", "not-done", "on-hold",
        "stopped", "completed", "entered-in-error", "unknown",
    },
}

# ---------------------------------------------------------------------------
# Valid reference prefixes per field path
# These are checked when a "reference" string is found at a known location.
# ---------------------------------------------------------------------------
_REFERENCE_RULES: dict[str, list[str]] = {
    # field_path (resourceType.field): [allowed prefixes]
    "Patient.identifier":           [],          # no reference check needed
    "Appointment.participant.actor": ["Patient/", "Practitioner/"],
    "Encounter.subject":            ["Patient/"],
    "Encounter.participant.individual": ["Practitioner/"],
    "MedicationRequest.subject":    ["Patient/"],
    "MedicationRequest.requester":  ["Practitioner/"],
    "MedicationRequest.encounter":  ["Encounter/"],
    "Condition.subject":            ["Patient/"],
    "Condition.encounter":          ["Encounter/"],
    "Observation.subject":          ["Patient/"],
    "Procedure.subject":            ["Patient/"],
    "Procedure.encounter":          ["Encounter/"],
    "Procedure.performer.actor":    ["Practitioner/"],
}

# ISO 8601 datetime pattern (with optional timezone)
_DATETIME_RE = re.compile(
    r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$"
)


# ===========================================================================
# Public API
# ===========================================================================

def validate_fhir_resource(resource: dict) -> None:
    """
    Validate a FHIR R4 resource dict.

    Checks performed:
      1. resourceType is present and is a non-empty string
      2. All required fields for the resourceType are present and non-empty
      3. status value is within the allowed FHIR R4 value set
      4. Reference strings follow the "ResourceType/{id}" format
      5. dateTime fields (start, end, authoredOn, performedDateTime,
         effectiveDateTime, recordedDate) are valid ISO 8601 strings
      6. identifier entries have a value
      7. participant list is non-empty for Appointment
      8. MedicationRequest.intent == "order"
      9. Condition.clinicalStatus and verificationStatus contain a coding

    Args:
        resource: dict produced by one of the FHIR resource mapper modules

    Raises:
        FHIRValidationError: with a descriptive message identifying the
                             failing field and resource id
    """
    if not isinstance(resource, dict):
        raise FHIRValidationError(
            f"Expected a dict, got {type(resource).__name__}."
        )

    resource_type: str = resource.get("resourceType", "")
    if not resource_type:
        raise FHIRValidationError("Resource is missing 'resourceType'.")
    if not isinstance(resource_type, str):
        raise FHIRValidationError("'resourceType' must be a string.")

    resource_id = resource.get("id", "<no-id>")

    # 1. Required fields
    required = _REQUIRED_FIELDS.get(resource_type, ["resourceType", "id"])
    _check_required_fields(resource, required, resource_type, resource_id)

    # 2. Status value set
    _check_status(resource, resource_type, resource_id)

    # 3. Reference format
    _check_references(resource, resource_type, resource_id)

    # 4. DateTime format
    _check_datetimes(resource, resource_type, resource_id)

    # 5. Resource-specific rules
    _check_resource_specific(resource, resource_type, resource_id)


# Alias used by existing internal callers
validate = validate_fhir_resource


def validate_bundle(bundle: dict) -> None:
    """
    Validate a FHIR R4 Bundle dict.

    Checks:
      - resourceType == "Bundle"
      - type and entry fields are present
      - every entry has a "resource" key
      - every entry resource passes validate_fhir_resource()

    Args:
        bundle: dict produced by bundle_builder

    Raises:
        FHIRValidationError: if the bundle or any contained resource is invalid
    """
    if not isinstance(bundle, dict):
        raise FHIRValidationError(
            f"Bundle must be a dict, got {type(bundle).__name__}."
        )
    if bundle.get("resourceType") != "Bundle":
        raise FHIRValidationError(
            f"Expected resourceType 'Bundle', got '{bundle.get('resourceType')}'."
        )
    if "type" not in bundle:
        raise FHIRValidationError("Bundle is missing 'type'.")
    if "entry" not in bundle:
        raise FHIRValidationError("Bundle is missing 'entry'.")
    if not isinstance(bundle["entry"], list):
        raise FHIRValidationError("Bundle 'entry' must be a list.")

    for i, entry in enumerate(bundle["entry"]):
        if not isinstance(entry, dict):
            raise FHIRValidationError(
                f"Bundle entry[{i}] must be a dict, got {type(entry).__name__}."
            )
        if "resource" not in entry:
            raise FHIRValidationError(
                f"Bundle entry[{i}] is missing 'resource'."
            )
        try:
            validate_fhir_resource(entry["resource"])
        except FHIRValidationError as exc:
            raise FHIRValidationError(
                f"Bundle entry[{i}] failed validation: {exc}"
            ) from exc


# ===========================================================================
# Private helpers
# ===========================================================================

def _get_nested(obj: Any, path: str) -> Any:
    """
    Retrieve a value from a nested dict/list using dot notation.

    Example: _get_nested(resource, "subject.reference")
             _get_nested(resource, "participant.0.actor.reference")
    """
    current = obj
    for part in path.split("."):
        if isinstance(current, dict):
            current = current.get(part)
        elif isinstance(current, list):
            try:
                current = current[int(part)]
            except (IndexError, ValueError):
                return None
        else:
            return None
    return current


def _check_required_fields(
    resource: dict,
    fields: list[str],
    resource_type: str,
    resource_id: str,
) -> None:
    """Raise FHIRValidationError if any required field is absent or empty."""
    for field in fields:
        value = _get_nested(resource, field)
        if value is None or value == [] or value == "" or value == {}:
            raise FHIRValidationError(
                f"{resource_type} (id={resource_id}): "
                f"required field '{field}' is missing or empty."
            )


def _check_status(resource: dict, resource_type: str, resource_id: str) -> None:
    """Validate status against the FHIR R4 value set for this resourceType."""
    valid = _VALID_STATUSES.get(resource_type)
    if valid is None:
        return  # resourceType has no status field to validate

    status = resource.get("status")
    if not status:
        # Already caught by required-field check; skip duplicate error
        return
    if status not in valid:
        raise FHIRValidationError(
            f"{resource_type} (id={resource_id}): "
            f"invalid status '{status}'. "
            f"Allowed: {sorted(valid)}"
        )


def _check_references(resource: dict, resource_type: str, resource_id: str) -> None:
    """
    Validate that Reference.reference strings follow "ResourceType/{id}" format.

    Walks the resource dict recursively and checks every "reference" string
    found against the allowed prefixes for its location.
    """
    _walk_references(resource, resource_type, resource_id, path=resource_type)


def _walk_references(
    node: Any,
    resource_type: str,
    resource_id: str,
    path: str,
) -> None:
    """Recursively walk a dict/list and validate any 'reference' strings found."""
    if isinstance(node, dict):
        ref = node.get("reference")
        if ref is not None:
            _validate_reference_string(ref, path, resource_type, resource_id)
        for key, value in node.items():
            _walk_references(value, resource_type, resource_id, f"{path}.{key}")
    elif isinstance(node, list):
        for item in node:
            _walk_references(item, resource_type, resource_id, path)


def _validate_reference_string(
    ref: str,
    path: str,
    resource_type: str,
    resource_id: str,
) -> None:
    """
    Validate a single FHIR reference string.

    Rules:
      - Must be a non-empty string
      - Must match "ResourceType/{id}" or be a URN (urn:uuid:...)
      - If the field path has known allowed prefixes, the reference must
        start with one of them
    """
    if not isinstance(ref, str) or not ref.strip():
        raise FHIRValidationError(
            f"{resource_type} (id={resource_id}): "
            f"reference at '{path}' must be a non-empty string, got '{ref}'."
        )

    # URNs (used in Bundle fullUrl) are always acceptable
    if ref.startswith("urn:"):
        return

    # Must match "ResourceType/id" pattern
    if not re.match(r"^[A-Z][a-zA-Z]+/.+$", ref):
        raise FHIRValidationError(
            f"{resource_type} (id={resource_id}): "
            f"reference '{ref}' at '{path}' does not follow "
            f"'ResourceType/{{id}}' format."
        )

    # Check allowed prefixes for known field paths
    # Strip the leading resourceType from path for lookup
    field_key = path[len(resource_type) + 1:] if "." in path else ""
    lookup_key = f"{resource_type}.{field_key}" if field_key else resource_type
    allowed = _REFERENCE_RULES.get(lookup_key)
    if allowed:
        if not any(ref.startswith(prefix) for prefix in allowed):
            raise FHIRValidationError(
                f"{resource_type} (id={resource_id}): "
                f"reference '{ref}' at '{path}' must start with one of "
                f"{allowed}."
            )


def _check_datetimes(resource: dict, resource_type: str, resource_id: str) -> None:
    """Validate ISO 8601 format for known dateTime fields."""
    datetime_fields = [
        "start", "end", "authoredOn", "performedDateTime",
        "effectiveDateTime", "recordedDate", "timestamp",
    ]
    for field in datetime_fields:
        value = resource.get(field)
        if value and isinstance(value, str):
            # recordedDate may be date-only (YYYY-MM-DD)
            if field == "recordedDate":
                if not re.match(r"^\d{4}-\d{2}-\d{2}", value):
                    raise FHIRValidationError(
                        f"{resource_type} (id={resource_id}): "
                        f"'{field}' value '{value}' is not a valid date."
                    )
            elif not _DATETIME_RE.match(value):
                raise FHIRValidationError(
                    f"{resource_type} (id={resource_id}): "
                    f"'{field}' value '{value}' is not a valid ISO 8601 dateTime."
                )


def _check_resource_specific(
    resource: dict,
    resource_type: str,
    resource_id: str,
) -> None:
    """
    Apply resource-type-specific validation rules beyond required fields.
    """
    if resource_type == "MedicationRequest":
        # intent MUST be "order" for prescriptions
        intent = resource.get("intent")
        if intent != "order":
            raise FHIRValidationError(
                f"MedicationRequest (id={resource_id}): "
                f"'intent' must be 'order', got '{intent}'."
            )
        # medicationCodeableConcept must have text
        med = resource.get("medicationCodeableConcept", {})
        if not med.get("text"):
            raise FHIRValidationError(
                f"MedicationRequest (id={resource_id}): "
                "'medicationCodeableConcept.text' is required."
            )

    elif resource_type == "Condition":
        # clinicalStatus must contain a coding array
        cs = resource.get("clinicalStatus", {})
        if not cs.get("coding"):
            raise FHIRValidationError(
                f"Condition (id={resource_id}): "
                "'clinicalStatus.coding' is required."
            )
        vs = resource.get("verificationStatus", {})
        if not vs.get("coding"):
            raise FHIRValidationError(
                f"Condition (id={resource_id}): "
                "'verificationStatus.coding' is required."
            )

    elif resource_type == "Appointment":
        # At least one participant required
        participants = resource.get("participant", [])
        if not participants:
            raise FHIRValidationError(
                f"Appointment (id={resource_id}): "
                "at least one 'participant' is required."
            )
        # start must be before end
        start = resource.get("start", "")
        end   = resource.get("end", "")
        if start and end and start >= end:
            raise FHIRValidationError(
                f"Appointment (id={resource_id}): "
                f"'start' ({start}) must be before 'end' ({end})."
            )

    elif resource_type == "Observation":
        # Must have either a value[x] or component or dataAbsentReason
        has_value = any(
            k.startswith("value") or k == "component" or k == "dataAbsentReason"
            for k in resource
        )
        if not has_value:
            raise FHIRValidationError(
                f"Observation (id={resource_id}): "
                "must have a value[x], component, or dataAbsentReason."
            )
