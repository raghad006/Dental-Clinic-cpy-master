"""
Direct Firestore Integration Service
Uses Firebase REST API to send prescriptions without Cloud Functions
Works on Firebase Free Tier (no billing required)
"""
import requests
import json
import os
from datetime import datetime

# Firebase REST API Configuration
# Using Firestore REST API directly - no Cloud Functions needed!
FIREBASE_CONFIG = {
    "projectId": "pharmacy-system-e185c",
    "apiKey": "AIzaSyCdtYyhuuT0NbaiyjzeEwxJQzmC6yR50Zg"
}

# Firestore REST API Base URL
FIRESTORE_BASE_URL = f"https://firestore.googleapis.com/v1/projects/{FIREBASE_CONFIG['projectId']}/databases/(default)/documents"


def send_prescription_to_firestore(prescription):
    """
    Send prescription directly to Firestore using REST API.
    
    Args:
        prescription: Django Prescription model instance
        
    Returns:
        dict: Response containing status and details
    """
    from .services import get_snomed_code
    
    # Get prescription items
    items = prescription.items.all()
    
    if not items.exists():
        return {
            "success": False,
            "error": "No prescription items found"
        }
    
    # Build order payload
    primary_item = items.first()
    primary_snomed = get_snomed_code(primary_item.medicine)
    
    # Create Firestore document
    document_data = {
        "fields": {
            "resourceType": {"stringValue": "MedicationRequest"},
            "status": {"stringValue": "active"},
            "intent": {"stringValue": "order"},
            "patientReference": {"stringValue": f"Patient/{prescription.patient.patient_id}"},
            "patientName": {"stringValue": getattr(prescription.patient, 'name', None) or "Unknown"},
            "medicationName": {"stringValue": primary_item.medicine},
            "snomedCode": {"stringValue": primary_snomed},
            "dosage": {"stringValue": primary_item.dosage},
            "dosageInstruction": {"stringValue": primary_item.dosage},
            "frequency": {"stringValue": primary_item.frequency},
            "prescriber": {"stringValue": getattr(prescription.doctor, 'full_display_name', str(prescription.doctor)) if prescription.doctor else "Unknown"},
            "pharmacyStatus": {"stringValue": "pending"},
            "createdAt": {"timestampValue": datetime.now().isoformat() + "Z"},
            "timestamp": {"timestampValue": datetime.now().isoformat() + "Z"},
            "source": {"stringValue": "dental_dashboard"},
            "items": {
                "arrayValue": {
                    "values": [
                        {
                            "mapValue": {
                                "fields": {
                                    "medicine": {"stringValue": item.medicine},
                                    "snomedCode": {"stringValue": get_snomed_code(item.medicine)},
                                    "dosage": {"stringValue": item.dosage},
                                    "frequency": {"stringValue": item.frequency},
                                    "notes": {"stringValue": item.notes or ""}
                                }
                            }
                        }
                        for item in items
                    ]
                }
            }
        }
    }
    
    # Add notes if present
    if prescription.notes:
        document_data["fields"]["notes"] = {"stringValue": prescription.notes}
    
    # Add appointment context if present
    if prescription.appointment:
        document_data["fields"]["appointmentId"] = {"stringValue": str(prescription.appointment.id)}
    
    # Send to Firestore via REST API
    document_id = f"prescription_{prescription.id}_{int(datetime.now().timestamp())}"
    url = f"{FIRESTORE_BASE_URL}/incoming_prescriptions/{document_id}"
    
    try:
        response = requests.patch(
            url,
            json=document_data,
            headers={
                "Content-Type": "application/json"
            },
            params={"currentDocument.exists": "false"},  # Only create if doesn't exist
            timeout=30
        )
        
        if response.status_code in [200, 201]:
            return {
                "success": True,
                "document_id": document_id,
                "status_code": response.status_code,
                "message": "Prescription sent to Pharmacy successfully"
            }
        else:
            return {
                "success": False,
                "error": f"Firestore returned status {response.status_code}",
                "details": response.text
            }
            
    except requests.Timeout:
        return {
            "success": False,
            "error": "Connection timeout - Pharmacy system unreachable"
        }
    except requests.ConnectionError:
        return {
            "success": False,
            "error": "Connection error - Cannot reach Pharmacy system"
        }
    except Exception as e:
        return {
            "success": False,
            "error": f"Unexpected error: {str(e)}"
        }


def update_prescription_status(document_id, status, notes=None):
    """
    Update prescription status in Firestore.
    
    Args:
        document_id: Firestore document ID
        status: New status (dispensed, substitution_suggested, etc.)
        notes: Optional notes
        
    Returns:
        dict: Result containing success status
    """
    update_data = {
        "fields": {
            "pharmacyStatus": {"stringValue": status},
            "updatedAt": {"timestampValue": datetime.now().isoformat() + "Z"}
        }
    }
    
    if notes:
        update_data["fields"]["notes"] = {"stringValue": notes}
    
    url = f"{FIRESTORE_BASE_URL}/incoming_prescriptions/{document_id}"
    
    try:
        response = requests.patch(
            url,
            json=update_data,
            headers={"Content-Type": "application/json"},
            timeout=30
        )
        
        return {
            "success": response.status_code in [200, 201],
            "status_code": response.status_code
        }
    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }
