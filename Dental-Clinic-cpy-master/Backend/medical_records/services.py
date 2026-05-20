"""
FHIR Interoperability Service for Pharmacy Integration
Translates Django Prescription to FHIR MedicationRequest
"""
import requests
import json
import os
import uuid
from datetime import datetime, timezone as dt_timezone

# Firebase Configuration
FIREBASE_CONFIG = {
    "apiKey": "AIzaSyCdtYyhuuT0NbaiyjzeEwxJQzmC6yR50Zg",
    "authDomain": "pharmacy-system-e185c.firebaseapp.com",
    "projectId": "pharmacy-system-e185c",
    "storageBucket": "pharmacy-system-e185c.firebasestorage.app",
    "messagingSenderId": "453559889899",
    "appId": "1:453559889899:web:615017563cabf9954e33ae",
    "measurementId": "G-XKCLZNSY53"
}

# Firebase Cloud Function URL (FHIR Receiver)
FIREBASE_URL = os.environ.get(
    "PHARMACY_FHIR_RECEIVER_URL",
    f"https://us-central1-{FIREBASE_CONFIG['projectId']}.cloudfunctions.net/fhirReceiver",
)
FIRESTORE_BASE_URL = (
    f"https://firestore.googleapis.com/v1/projects/"
    f"{FIREBASE_CONFIG['projectId']}/databases/(default)/documents"
)

# SNOMED CT Code Mapping for Dental/Medical Medications
# Reference: https://browser.snomedtools.org
SNOMED_MAP = {
    # ==================== ANTIBIOTICS ====================
    "Amoxicillin": "27658006",
    "Amoxicillin Trihydrate": "27658006",
    "Azithromycin": "186104009",
    "Azithromycin Dihydrate": "186104009",
    "Metronidazole": "387307005",
    "Metronidazole Benzoate": "387307005",
    "Ciprofloxacin": "372687009",
    "Ciprofloxacin Hydrochloride": "372687009",
    "Clindamycin": "387464005",
    "Clindamycin Hydrochloride": "387464005",
    "Cefuroxime": "385157007",
    "Cefuroxime Axetil": "385157007",
    "Cephalexin": "385112005",
    "Cephalexin Monohydrate": "385112005",
    "Doxycycline": "371631009",
    "Doxycycline Hyclate": "371631009",
    "Augmentin": "27658006",  # Amoxicillin/Clavulanate
    "Amoxicillin Clavulanate": "27658006",
    "Penicillin V": "387626003",
    "Phenoxymethylpenicillin": "387626003",
    "Gentamicin": "385068008",
    "Gentamicin Sulfate": "385068008",

    # ==================== PAIN RELIEVERS / NSAIDs ====================
    "Ibuprofen": "38268001",
    "Ibuprofen Lysine": "38268001",
    "Paracetamol": "387517004",
    "Acetaminophen": "387517004",
    "Panadol": "387517004",
    "Naproxen": "372737009",
    "Naproxen Sodium": "372737009",
    "Diclofenac": "372756004",
    "Diclofenac Sodium": "372756004",
    "Diclofenac Potassium": "372756004",
    "Aspirin": "387656008",
    "Acetylsalicylic Acid": "387656008",
    "Tramadol": "372748009",
    "Tramadol Hydrochloride": "372748009",
    "Codeine": "387489001",
    "Codeine Phosphate": "387489001",
    "Codeine Paracetamol": "387489001",  # Co-codamol
    "Tramadol Paracetamol": "372748009",
    "Ketorolac": "372759002",
    "Ketorolac Tromethamine": "372759002",
    "Mefenamic Acid": "372734006",
    "Mefenamic Acid": "372734006",

    # ==================== CORTICOSTEROIDS ====================
    "Dexamethasone": "373444007",
    "Dexamethasone Sodium Phosphate": "373444007",
    "Prednisolone": "373187006",
    "Prednisolone Sodium Phosphate": "373187006",
    "Hydrocortisone": "373246002",
    "Hydrocortisone Sodium Succinate": "373246002",
    "Betamethasone": "373460005",
    "Betamethasone Valerate": "373460005",
    "Triamcinolone": "373504008",
    "Triamcinolone Acetonide": "373504008",

    # ==================== ANTIFUNGALS ====================
    "Nystatin": "385059008",
    "Nystatin Oral Suspension": "385059008",
    "Fluconazole": "372817009",
    "Fluconazole Capsule": "372817009",
    "Clotrimazole": "385057005",
    "Clotrimazole Cream": "385057005",
    "Miconazole": "385060006",
    "Miconazole Oral Gel": "385060006",

    # ==================== ANTISEPTICS / MOUTHWASH ====================
    "Chlorhexidine": "385624003",
    "Chlorhexidine Gluconate": "385624003",
    "Chlorhexidine Mouthwash": "385624003",
    "Povidone Iodine": "385625002",
    "Povidone Iodine Solution": "385625002",
    "Hydrogen Peroxide": "386661000",
    "Hydrogen Peroxide Solution": "386661000",
    "Sodium Fluoride": "385661001",
    "Sodium Fluoride Gel": "385661001",

    # ==================== LOCAL ANESTHETICS ====================
    "Lidocaine": "387478007",
    "Lidocaine Hydrochloride": "387478007",
    "Lidocaine Gel": "387478007",
    "Lignocaine": "387478007",
    "Articaine": "372707009",
    "Articaine Hydrochloride": "372707009",
    "Mepivacaine": "385072001",
    "Mepivacaine Hydrochloride": "385072001",
    "Bupivacaine": "372706005",
    "Bupivacaine Hydrochloride": "372706005",
    "Prilocaine": "385074000",
    "Prilocaine Hydrochloride": "385074000",

    # ==================== ANALGESICS - OTHER ====================
    "Paracetamol Codeine": "387517004",  # Map to paracetamol as primary
    "Paracetamol Tramadol": "387517004",
    "Hyoscine": "372684004",
    "Hyoscine Butylbromide": "372684004",
    "Buscopan": "372684004",

    # ==================== ANTI-INFLAMMATORY ====================
    "Indomethacin": "372753001",
    "Indomethacin Capsules": "372753001",
    "Omeprazole": "372831009",
    "Omeprazole Capsules": "372831009",
    "Pantoprazole": "372837008",
    "Pantoprazole Tablets": "372837008",
    "Ranitidine": "372845004",
    "Ranitidine Hydrochloride": "372845004",
    "Famotidine": "372842001",
    "Famotidine Tablets": "372842001",

    # ==================== ANTIHISTAMINES ====================
    "Cetirizine": "373895003",
    "Cetirizine Hydrochloride": "373895003",
    "Loratadine": "373873007",
    "Loratadine Tablets": "373873007",
    "Diphenhydramine": "373877006",
    "Diphenhydramine Hydrochloride": "373877006",
    "Promethazine": "373877006",
    "Promethazine Hydrochloride": "373877006",

    # ==================== STEROIDAL ANTI-INFLAMMATORY ====================
    "Dexamethasone": "373444007",
    "Prednisone": "373187006",
    "Prednisone Tablets": "373187006",
    "Methylprednisolone": "373277001",
    "Methylprednisolone Acetate": "373277001",

    # ==================== MUSCLE RELAXANTS ====================
    "Diazepam": "373562005",
    "Diazepam Tablets": "373562005",
    "Diazepam Solution": "373562005",
    "Midazolam": "373565007",
    "Midazolam Injection": "373565007",
    "Carisoprodol": "372754002",
    "Carisoprodol Tablets": "372754002",

    # ==================== SEDATIVES ====================
    "Temazepam": "373501003",
    "Temazepam Tablets": "373501003",
    "Zopiclone": "373274006",
    "Zopiclone Tablets": "373274006",

    # ==================== ANTI-EMETICS ====================
    "Ondansetron": "372854001",
    "Ondansetron Hydrochloride": "372854001",
    "Ondansetron ODT": "372854001",
    "Metoclopramide": "372850004",
    "Metoclopramide Hydrochloride": "372850004",
    "Domperidone": "372849007",
    "Domperidone Tablets": "372849007",

    # ==================== CALCIUM / SUPPLEMENTS ====================
    "Calcium Carbonate": "385093002",
    "Calcium Carbonate Tablets": "385093002",
    "Calcium Gluconate": "385093002",
    "Calcium Gluconate Injection": "385093002",
    "Vitamin D": "386725006",
    "Cholecalciferol": "386725006",
    "Vitamin D3": "386725006",

    # ==================== IRON SUPPLEMENTS ====================
    "Ferrous Sulfate": "385508009",
    "Ferrous Sulfate Tablets": "385508009",
    "Ferrous Gluconate": "385508009",
    "Ferrous Fumarate": "385508009",

    # ==================== TOPICAL DENTAL PREPARATIONS ====================
    "Orabase": "385057005",  # Clotrimazole base
    "Oracort": "373504008",  # Triamcinolone dental paste
    "Lidocaine Viscous": "387478007",
    "Benzocaine": "387478007",  # Similar to Lidocaine
    "Tetracycline": "387461001",
    "Tetracycline Hydrochloride": "387461001",
    "Minocycline": "387461001",
    "Minocycline Hydrochloride": "387461001",

    # ==================== OTHERS ====================
    "Salbutamol": "373111002",
    "Salbutamol Inhaler": "373111002",
    "Salbutamol Sulfate": "373111002",
    "Gliclazide": "372868004",
    "Gliclazide Tablets": "372868004",
    "Metformin": "372860005",
    "Metformin Hydrochloride": "372860005",
    "Amlodipine": "373218009",
    "Amlodipine Besylate": "373218009",
    "Losartan": "373246001",
    "Losartan Potassium": "373246001",
    "Atorvastatin": "373271005",
    "Atorvastatin Calcium": "373271005",
}

# Default SNOMED code for unknown medications
DEFAULT_SNOMED_CODE = "387307005"  # Generic medication


def get_snomed_code(medicine_name):
    """
    Get SNOMED CT code for a medication.
    Returns the mapped code or default code if not found.
    """
    # First, try exact match (case-insensitive)
    for key, code in SNOMED_MAP.items():
        if key.lower() == medicine_name.lower():
            return code
    
    # Try partial match (medicine name contains key or vice versa)
    medicine_lower = medicine_name.lower()
    for key, code in SNOMED_MAP.items():
        if key.lower() in medicine_lower or medicine_lower in key.lower():
            return code
    
    return DEFAULT_SNOMED_CODE


def send_prescription_to_pharmacy(prescription):
    """
    Send a prescription to the pharmacy as FHIR R4.

    FHIR R4 represents each prescribed medication as its own MedicationRequest.
    For a prescription with one item we send that MedicationRequest directly.
    For multiple items we send one Bundle containing multiple MedicationRequest
    entries, which keeps the clinic-to-pharmacy handoff as one POST while still
    using valid FHIR resources instead of the legacy custom Firestore payload.

    Args:
        prescription: Django Prescription model instance

    Returns:
        dict: Response containing status and details
    """
    from fhir.resources import medication_request as medication_request_mapper
    from fhir import validators
    from fhir.validators import FHIRValidationError

    items = list(prescription.items.select_related("prescription").all())

    if not items:
        return {
            "success": False,
            "error": "No prescription items found"
        }

    resources = []
    for item in items:
        resource = medication_request_mapper.to_fhir(item)
        _add_prescription_identity(resource, prescription)
        try:
            validators.validate(resource)
        except FHIRValidationError as exc:
            return {
                "success": False,
                "error": f"FHIR validation failed: {exc}",
            }
        resources.append(resource)

    fhir_payload = resources[0] if len(resources) == 1 else _build_medication_request_bundle(prescription, resources)

    if fhir_payload.get("resourceType") == "Bundle":
        try:
            validators.validate_bundle(fhir_payload)
        except FHIRValidationError as exc:
            return {
                "success": False,
                "error": f"FHIR Bundle validation failed: {exc}",
            }

    try:
        response = requests.post(
            FIREBASE_URL,
            json=fhir_payload,
            headers={
                "Content-Type": "application/fhir+json",
                "Accept": "application/fhir+json"
            },
            timeout=30
        )

        response_json = _response_json(response)
        if response.status_code in [200, 201]:
            firestore_result = _upsert_fhir_payload_to_firestore(fhir_payload)
            pharmacy_status = response_json.get("pharmacyStatus") or "sent"
            prescription.sent_to_pharmacy = True
            prescription.pharmacy_status = _map_pharmacy_status(pharmacy_status)
            prescription.pharmacy_response = response_json or {
                "status_code": response.status_code,
                "fhir_resourceType": fhir_payload.get("resourceType"),
            }
            prescription.pharmacy_response["patientNameStored"] = firestore_result.get("success", False)
            if not firestore_result.get("success"):
                prescription.pharmacy_response["patientNameStoreError"] = firestore_result.get("error")
            prescription.save(update_fields=[
                "sent_to_pharmacy",
                "pharmacy_status",
                "pharmacy_response",
            ])
            return {
                "success": True,
                "fhir_id": fhir_payload.get("id"),
                "status_code": response.status_code,
                "resourceType": fhir_payload.get("resourceType"),
                "response": prescription.pharmacy_response,
            }
        else:
            firestore_result = _upsert_fhir_payload_to_firestore(fhir_payload)
            if firestore_result.get("success"):
                prescription.sent_to_pharmacy = True
                prescription.pharmacy_status = "sent"
                prescription.pharmacy_response = {
                    "status_code": response.status_code,
                    "details": response.text,
                    "fhir_resourceType": fhir_payload.get("resourceType"),
                    "fallback": "Stored FHIR payload directly in incoming_prescriptions",
                    "patientNameStored": True,
                    "documents": firestore_result.get("documents", []),
                }
                prescription.save(update_fields=[
                    "sent_to_pharmacy",
                    "pharmacy_status",
                    "pharmacy_response",
                ])
                return {
                    "success": True,
                    "fhir_id": fhir_payload.get("id"),
                    "status_code": response.status_code,
                    "resourceType": fhir_payload.get("resourceType"),
                    "response": prescription.pharmacy_response,
                }

            error_payload = {
                "status_code": response.status_code,
                "details": response.text,
                "fhir_resourceType": fhir_payload.get("resourceType"),
                "patientNameStoreError": firestore_result.get("error"),
            }
            prescription.pharmacy_response = error_payload
            prescription.save(update_fields=["pharmacy_response"])
            return {
                "success": False,
                "error": f"Pharmacy system returned status {response.status_code}",
                "details": response.text,
            }

    except requests.Timeout:
        result = {
            "success": False,
            "error": "Connection timeout - Pharmacy system unreachable"
        }
        prescription.pharmacy_response = result
        prescription.save(update_fields=["pharmacy_response"])
        return result
    except requests.ConnectionError:
        result = {
            "success": False,
            "error": "Connection error - Cannot reach Pharmacy system"
        }
        prescription.pharmacy_response = result
        prescription.save(update_fields=["pharmacy_response"])
        return result
    except Exception as e:
        result = {
            "success": False,
            "error": f"Unexpected error: {str(e)}"
        }
        prescription.pharmacy_response = result
        prescription.save(update_fields=["pharmacy_response"])
        return result


def send_to_fhir_pharmacy(prescription):
    """Backward-compatible alias for the real FHIR pharmacy sender."""
    return send_prescription_to_pharmacy(prescription)


def sync_prescription_status_from_pharmacy(prescription):
    """
    Read pharmacyStatus from Firestore and update the local Prescription.

    The Cloud Function stores one document per MedicationRequest in
    incoming_prescriptions. We query by prescriptionId so this works for both
    one-item prescriptions and Bundle submissions.
    """
    result = _get_incoming_prescription_status(str(prescription.id))

    if result.get("success"):
        prescription.pharmacy_status = _map_pharmacy_status(result.get("pharmacyStatus"))
        prescription.pharmacy_response = result
        prescription.save(update_fields=["pharmacy_status", "pharmacy_response"])

    return result


def _add_prescription_identity(resource, prescription):
    """Add the clinic prescription id in standard FHIR identifier fields."""
    prescription_id = str(prescription.id)
    resource["identifier"] = [
        {
            "system": "https://dentix.local/prescriptions",
            "value": prescription_id,
        }
    ]
    resource["groupIdentifier"] = {
        "system": "https://dentix.local/prescriptions",
        "value": prescription_id,
    }
    if prescription.notes:
        resource["note"] = [{"text": prescription.notes}]
    # Attach approval metadata so the pharmacy frontend can read it
    resource["_approvalStatus"]   = prescription.approval_status
    resource["_selectedPharmacy"] = prescription.selected_pharmacy or ""
    resource["_deliveryAddress"]  = prescription.delivery_address or ""
    resource["_approvedAt"]       = str(prescription.approved_at) if prescription.approved_at else ""
    _BRANCH_NAMES = {
        "pharmacy_october": "October Branch",
        "pharmacy_zayed":   "Sheikh Zayed Branch",
    }
    resource["_selectedPharmacyName"] = _BRANCH_NAMES.get(
        prescription.selected_pharmacy or "", prescription.selected_pharmacy or ""
    )


def _build_medication_request_bundle(prescription, resources):
    now = datetime.now(dt_timezone.utc).isoformat()
    entries = []
    for resource in resources:
        entries.append({
            "fullUrl": f"urn:uuid:MedicationRequest/{resource.get('id')}",
            "resource": resource,
        })
    return {
        "resourceType": "Bundle",
        "id": f"prescription-{prescription.id}-{uuid.uuid4()}",
        "type": "collection",
        "timestamp": now,
        "total": len(entries),
        "entry": entries,
    }


def _extract_medication_requests(payload):
    if payload.get("resourceType") == "MedicationRequest":
        return [payload]
    if payload.get("resourceType") != "Bundle":
        return []
    return [
        entry.get("resource")
        for entry in payload.get("entry", [])
        if entry.get("resource", {}).get("resourceType") == "MedicationRequest"
    ]


def _upsert_fhir_payload_to_firestore(payload):
    """
    Write ONE Firestore document per prescription (not per medication item).

    The document contains all medications as an array so the pharmacy sees
    the full prescription in one card.
    """
    documents = []
    med_requests = _extract_medication_requests(payload)
    if not med_requests:
        return {"success": False, "error": "No MedicationRequest resources found"}

    # All items share the same prescription identity — read from the first one
    first = med_requests[0]
    prescription_id = (
        first.get("groupIdentifier", {}).get("value")
        or (first.get("identifier") or [{}])[0].get("value")
        or first.get("id")
        or "unknown"
    )

    subject    = first.get("subject", {})
    requester  = first.get("requester", {})
    patient_reference = subject.get("reference", "Unknown")
    patient_name      = subject.get("display") or patient_reference

    prescriber_name = (
        requester.get("display")
        or requester.get("reference")
        or "Unknown Prescriber"
    )
    if prescriber_name.startswith("Practitioner/"):
        prescriber_name = prescriber_name.replace("Practitioner/", "Dr. #")

    # Build the medications array from all items
    medications = []
    for resource in med_requests:
        medication  = resource.get("medicationCodeableConcept", {})
        dosage_item = (resource.get("dosageInstruction") or [{}])[0]
        med_name    = (
            medication.get("text")
            or ((medication.get("coding") or [{}])[0]).get("display")
            or "Unknown Medication"
        )
        dosage_text = (
            dosage_item.get("text")
            or dosage_item.get("timing", {}).get("code", {}).get("text")
            or ""
        )
        # Look up price from stock
        price = 0.0
        try:
            from medical_records.inventory_service import _lookup_stock
            stock_info = _lookup_stock(med_name)
            if stock_info.get("found"):
                price = stock_info.get("price", 0.0)
        except Exception:
            pass
        medications.append({"name": med_name, "dosage": dosage_text, "price": price})

    total_cost = round(sum(m["price"] for m in medications if m["price"] > 0), 2)

    now = datetime.now(dt_timezone.utc).isoformat()
    document_id = f"prescription-{prescription_id}"

    document = {
        "originalFhirResources": med_requests,
        "resourceType": "Prescription",
        "prescriptionId": str(prescription_id),
        "patientReference": patient_reference,
        "patientName": patient_name,
        "prescriber": prescriber_name,
        # Keep single medicationName for backward compat (first item)
        "medicationName": medications[0]["name"] if medications else "Unknown",
        "dosageInstruction": medications[0]["dosage"] if medications else "",
        # Full list for the pharmacy card
        "medications": medications,
        "medicationCount": len(medications),
        "totalCost": total_cost,
        "authoredOn": first.get("authoredOn"),
        "encounterReference": first.get("encounter", {}).get("reference"),
        "pharmacyStatus": "pending",
        "status": "pending",
        "createdAt": now,
        "timestamp": now,
        "source": "Dentix Clinic",
        "isIncomingPrescription": True,
        "patientApprovalStatus": first.get("_approvalStatus", "pending"),
        "approvalStatus":        first.get("_approvalStatus", "pending"),
        "selectedPharmacy":      first.get("_selectedPharmacy", ""),
        "approvedAt":            first.get("_approvedAt", ""),
    }

    url = f"{FIRESTORE_BASE_URL}/incoming_prescriptions/{document_id}"
    try:
        response = requests.patch(
            url,
            json={"fields": {k: _to_firestore_value(v) for k, v in document.items()}},
            headers={"Content-Type": "application/json"},
            timeout=15,
        )
    except requests.RequestException as exc:
        return {"success": False, "error": str(exc), "documents": documents}

    if response.status_code not in [200, 201]:
        return {
            "success": False,
            "error": f"Firestore returned status {response.status_code}",
            "details": response.text,
            "documents": documents,
        }

    documents.append(document_id)
    return {"success": True, "documents": documents}


def _firestore_document_for_medication_request(resource):
    prescription_id = (
        resource.get("groupIdentifier", {}).get("value")
        or (resource.get("identifier") or [{}])[0].get("value")
        or resource.get("id")
        or "unknown"
    )
    subject = resource.get("subject", {})
    patient_reference = subject.get("reference", "Unknown")
    patient_name = subject.get("display") or patient_reference
    requester = resource.get("requester", {})
    medication = resource.get("medicationCodeableConcept", {})
    dosage = (resource.get("dosageInstruction") or [{}])[0]
    medication_name = (
        medication.get("text")
        or ((medication.get("coding") or [{}])[0]).get("display")
        or "Unknown Medication"
    )
    dosage_text = (
        dosage.get("text")
        or dosage.get("timing", {}).get("code", {}).get("text")
        or ""
    )
    # Resolve prescriber name — prefer display, fall back to reference
    prescriber_name = (
        requester.get("display")
        or requester.get("reference")
        or "Unknown Prescriber"
    )
    # Strip "Practitioner/" prefix if display wasn't set
    if prescriber_name.startswith("Practitioner/"):
        prescriber_name = prescriber_name.replace("Practitioner/", "Dr. #")
    now = datetime.now(dt_timezone.utc).isoformat()

    return {
        "_document_id": f"{prescription_id}-{resource.get('id', 'unknown')}",
        "originalFhirResource": resource,
        "resourceType": resource.get("resourceType", "MedicationRequest"),
        "prescriptionId": str(prescription_id),
        "patientReference": patient_reference,
        "patientName": patient_name,
        "prescriber": prescriber_name,
        "medicationName": medication_name,
        "dosageInstruction": dosage_text,
        "authoredOn": resource.get("authoredOn"),
        "encounterReference": resource.get("encounter", {}).get("reference"),
        "pharmacyStatus": "pending",
        "status": "pending",
        "createdAt": now,
        "timestamp": now,
        "source": "Dentix Clinic",
        "isIncomingPrescription": True,
        # Patient approval fields (populated when patient approves via WhatsApp link)
        "patientApprovalStatus": resource.get("_approvalStatus", "pending"),
        "approvalStatus":        resource.get("_approvalStatus", "pending"),
        "selectedPharmacy":      resource.get("_selectedPharmacy", ""),
        "deliveryAddress":       resource.get("_deliveryAddress", ""),
        "approvedAt":            resource.get("_approvedAt", ""),
    }


def _to_firestore_value(value):
    if value is None:
        return {"nullValue": None}
    if isinstance(value, bool):
        return {"booleanValue": value}
    if isinstance(value, int) and not isinstance(value, bool):
        return {"integerValue": str(value)}
    if isinstance(value, float):
        return {"doubleValue": value}
    if isinstance(value, list):
        return {"arrayValue": {"values": [_to_firestore_value(item) for item in value]}}
    if isinstance(value, dict):
        return {
            "mapValue": {
                "fields": {
                    str(k): _to_firestore_value(v)
                    for k, v in value.items()
                }
            }
        }
    return {"stringValue": str(value)}


def _response_json(response):
    try:
        return response.json() if response.text else {}
    except ValueError:
        return {"raw": response.text}


def _map_pharmacy_status(status_value):
    status = (status_value or "").lower()
    status_map = {
        "pending": "pending",
        "sent": "sent",
        "received": "received",
        "preparing": "preparing",
        "dispensed": "completed",
        "ready": "ready",
        "completed": "completed",
        "rejected": "cancelled",
        "cancelled": "cancelled",
    }
    return status_map.get(status, "sent")


def _get_incoming_prescription_status(prescription_id):
    query_url = (
        f"https://firestore.googleapis.com/v1/projects/"
        f"{FIREBASE_CONFIG['projectId']}/databases/(default)/documents:runQuery"
    )
    query_payload = {
        "structuredQuery": {
            "from": [{"collectionId": "incoming_prescriptions"}],
            "where": {
                "fieldFilter": {
                    "field": {"fieldPath": "prescriptionId"},
                    "op": "EQUAL",
                    "value": {"stringValue": prescription_id},
                }
            },
            "limit": 1,
        }
    }

    try:
        response = requests.post(
            query_url,
            json=query_payload,
            headers={"Content-Type": "application/json"},
            timeout=15,
        )
    except requests.RequestException as exc:
        return {"success": False, "error": str(exc)}

    if response.status_code != 200:
        return {
            "success": False,
            "error": f"Firestore returned status {response.status_code}",
            "details": response.text,
        }

    rows = _response_json(response)
    for row in rows if isinstance(rows, list) else []:
        document = row.get("document")
        if not document:
            continue
        fields = document.get("fields", {})
        pharmacy_status = fields.get("pharmacyStatus", {}).get("stringValue", "pending")
        return {
            "success": True,
            "document": document.get("name"),
            "pharmacyStatus": pharmacy_status,
            "response": fields,
        }

    return {
        "success": False,
        "error": "Prescription not found in pharmacy incoming_prescriptions",
    }


def get_medication_suggestions(partial_name):
    """
    Get medication suggestions based on partial name search.
    Useful for autocomplete in frontend.
    
    Args:
        partial_name: Partial medication name to search
        
    Returns:
        list: List of matching medications with their SNOMED codes
    """
    suggestions = []
    partial_lower = partial_name.lower()
    
    for medicine, code in SNOMED_MAP.items():
        if partial_lower in medicine.lower():
            suggestions.append({
                "name": medicine,
                "snomed_code": code
            })
    
    return suggestions[:10]  # Return max 10 suggestions


def validate_prescription_for_fhir(prescription):
    """
    Validate that a prescription has all required fields for FHIR conversion.
    
    Args:
        prescription: Django Prescription model instance
        
    Returns:
        dict: Validation result with any errors
    """
    errors = []
    
    if not prescription.patient:
        errors.append("Prescription must have a patient")
    
    if not prescription.items.exists():
        errors.append("Prescription must have at least one item")
    
    for item in prescription.items.all():
        if not item.medicine:
            errors.append(f"Prescription item {item.id} is missing medicine name")
        if not item.dosage:
            errors.append(f"Prescription item {item.id} is missing dosage")
        if not item.frequency:
            errors.append(f"Prescription item {item.id} is missing frequency")
    
    return {
        "valid": len(errors) == 0,
        "errors": errors
    }
