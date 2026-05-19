"""
Firebase Integration Service for Pharmacy System
Handles bidirectional communication between Django and Firebase Firestore
"""
import requests
import json
import hashlib
import time
from datetime import datetime, timedelta
from django.conf import settings

# Firebase Configuration from your provided config
FIREBASE_CONFIG = {
    "apiKey": "AIzaSyCdtYyhuuT0NbaiyjzeEwxJQzmC6yR50Zg",
    "authDomain": "pharmacy-system-e185c.firebaseapp.com",
    "projectId": "pharmacy-system-e185c",
    "storageBucket": "pharmacy-system-e185c.firebasestorage.app",
    "messagingSenderId": "453559889899",
    "appId": "1:453559889899:web:615017563cabf9954e33ae",
    "measurementId": "G-XKCLZNSY53"
}

# Firestore Collection Names
PHARMACY_ORDERS_COLLECTION = "pharmacy_orders"
PHARMACY_STATUS_COLLECTION = "pharmacy_status"

# Firebase Cloud Function URLs (REPLACE with your actual deployed functions)
FIREBASE_FUNCTIONS = {
    "fhirReceiver": f"https://{FIREBASE_CONFIG['projectId']}.cloudfunctions.net/fhirReceiver",
    "getOrderStatus": f"https://{FIREBASE_CONFIG['projectId']}.cloudfunctions.net/getOrderStatus",
    "cancelOrder": f"https://{FIREBASE_CONFIG['projectId']}.cloudfunctions.net/cancelOrder",
}


def create_pharmacy_order(prescription):
    """
    Create a pharmacy order in Firebase Firestore.
    
    Args:
        prescription: Django Prescription model instance
        
    Returns:
        dict: Result containing success status and Firebase document reference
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
    order_data = {
        "order_id": f"DENTAL-{prescription.id}-{int(time.time())}",
        "dental_prescription_id": str(prescription.id),
        "patient": {
            "id": prescription.patient.patient_id,
            "name": getattr(prescription.patient, 'name', 'Unknown'),
            "phone": getattr(prescription.patient, 'phone_number', None) or ""
        },
        "items": [],
        "status": "pending",
        "created_at": datetime.now().isoformat(),
        "source": "dental_dashboard",
        "priority": "normal"
    }
    
    # Add items with SNOMED codes
    for item in items:
        snomed_code = get_snomed_code(item.medicine)
        order_data["items"].append({
            "medicine": item.medicine,
            "snomed_code": snomed_code,
            "dosage": item.dosage,
            "frequency": item.frequency,
            "notes": item.notes or ""
        })
    
    # Add doctor info
    if prescription.doctor:
        order_data["doctor"] = {
            "id": prescription.doctor.id,
            "name": getattr(prescription.doctor, 'full_display_name', str(prescription.doctor)),
            "license": getattr(prescription.doctor, 'license_number', '')
        }
    
    # Add notes
    if prescription.notes:
        order_data["notes"] = prescription.notes
    
    # Send to Firebase via Cloud Function
    try:
        response = requests.post(
            FIREBASE_FUNCTIONS["fhirReceiver"],
            json=order_data,
            headers={
                "Content-Type": "application/json",
                "X-Dental-Source": "dental-dashboard-backend"
            },
            timeout=30
        )
        
        if response.status_code in [200, 201]:
            # Update prescription status
            prescription.sent_to_pharmacy = True
            prescription.pharmacy_status = "pending"
            prescription.save()
            
            return {
                "success": True,
                "order_id": order_data["order_id"],
                "firebase_response": response.json() if response.text else None
            }
        else:
            return {
                "success": False,
                "error": f"Firebase returned status {response.status_code}",
                "details": response.text
            }
            
    except requests.Timeout:
        return {
            "success": False,
            "error": "Connection timeout - Firebase unreachable"
        }
    except requests.ConnectionError:
        return {
            "success": False,
            "error": "Connection error - Cannot reach Firebase"
        }
    except Exception as e:
        return {
            "success": False,
            "error": f"Unexpected error: {str(e)}"
        }


def get_pharmacy_order_status(prescription_id):
    """
    Poll Firebase for the current status of a pharmacy order.
    
    Args:
        prescription_id: Django Prescription ID
        
    Returns:
        dict: Status information from Firebase
    """
    try:
        # Use Firestore REST API to get document
        firestore_url = (
            f"https://firestore.googleapis.com/v1/projects/"
            f"{FIREBASE_CONFIG['projectId']}/databases/(default)/documents/"
            f"{PHARMACY_ORDERS_COLLECTION}/dental-{prescription_id}"
        )
        
        response = requests.get(
            firestore_url,
            headers={"Content-Type": "application/json"},
            timeout=15
        )
        
        if response.status_code == 200:
            data = response.json()
            fields = data.get("fields", {})
            
            return {
                "success": True,
                "status": fields.get("status", {}).get("stringValue", "unknown"),
                "updated_at": fields.get("updated_at", {}).get("timestampValue", None),
                "pharmacy_notes": fields.get("pharmacy_notes", {}).get("stringValue", ""),
                "prepared_at": fields.get("prepared_at", {}).get("timestampValue", None),
                "ready_at": fields.get("ready_at", {}).get("timestampValue", None)
            }
        elif response.status_code == 404:
            return {
                "success": False,
                "error": "Order not found in pharmacy system"
            }
        else:
            return {
                "success": False,
                "error": f"Status check failed: {response.status_code}"
            }
            
    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }


def sync_prescription_with_pharmacy(prescription):
    """
    Sync prescription status from Firebase to Django.
    Call this periodically or on page refresh to get latest pharmacy status.
    
    Args:
        prescription: Django Prescription model instance
        
    Returns:
        dict: Updated status information
    """
    from .services import sync_prescription_status_from_pharmacy
    return sync_prescription_status_from_pharmacy(prescription)


def _legacy_sync_prescription_with_pharmacy(prescription):
    """Legacy custom-order sync retained for older pharmacy_orders documents."""
    result = get_pharmacy_order_status(prescription.id)
    
    if result.get("success"):
        new_status = result.get("status")
        
        # Map Firebase status to Django status
        status_map = {
            "pending": "pending",
            "received": "received",
            "preparing": "preparing",
            "ready": "ready",
            "completed": "completed",
            "cancelled": "cancelled"
        }
        
        django_status = status_map.get(new_status, "pending")
        
        # Update prescription
        prescription.pharmacy_status = django_status
        prescription.pharmacy_response = result
        prescription.save()
        
        return {
            "success": True,
            "status": django_status,
            "details": result
        }
    
    return result


def cancel_pharmacy_order(prescription):
    """
    Cancel a pharmacy order that hasn't been prepared yet.
    
    Args:
        prescription: Django Prescription model instance
        
    Returns:
        dict: Cancellation result
    """
    try:
        response = requests.post(
            FIREBASE_FUNCTIONS["cancelOrder"],
            json={"order_id": f"dental-{prescription.id}"},
            headers={"Content-Type": "application/json"},
            timeout=15
        )
        
        if response.status_code in [200, 201]:
            prescription.pharmacy_status = "cancelled"
            prescription.save()
            
            return {
                "success": True,
                "message": "Order cancelled successfully"
            }
        else:
            return {
                "success": False,
                "error": "Cannot cancel - order may already be prepared"
            }
            
    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }


def get_all_pending_orders():
    """
    Get all prescriptions that need to be synced with Firebase.
    Useful for batch sync operations.
    
    Returns:
        QuerySet: Prescriptions that have been sent but not completed
    """
    from .models import Prescription
    
    return Prescription.objects.filter(
        sent_to_pharmacy=True
    ).exclude(
        pharmacy_status__in=["completed", "cancelled"]
    )


def bulk_sync_pharmacy_status():
    """
    Sync all pending prescriptions with Firebase.
    Call this from a cron job or management command.
    
    Returns:
        dict: Summary of sync operations
    """
    pending_orders = get_all_pending_orders()
    
    results = {
        "total": 0,
        "success": 0,
        "failed": 0,
        "errors": []
    }
    
    for prescription in pending_orders:
        results["total"] += 1
        result = sync_prescription_with_pharmacy(prescription)
        
        if result.get("success"):
            results["success"] += 1
        else:
            results["failed"] += 1
            results["errors"].append({
                "prescription_id": prescription.id,
                "error": result.get("error")
            })
    
    return results


# ================= Firebase Direct SDK Alternative =================
# If you prefer using Firebase Admin SDK instead of REST API:

def get_firestore_client():
    """
    Get a Firebase Firestore client using Firebase Admin SDK.
    Requires: pip install firebase-admin
    
    Returns:
        firestore.Client or None if not configured
    """
    try:
        import firebase_admin
        from firebase_admin import credentials, firestore
        
        if not firebase_admin._apps:
            # Initialize with service account or config
            cred = credentials.Certificate({
                "type": "service_account",
                "project_id": FIREBASE_CONFIG["projectId"],
                # Add your service account key file path here
                # Or use application default credentials
            })
            firebase_admin.initialize_app(cred)
        
        return firestore.client()
    except ImportError:
        print("firebase-admin not installed. Using REST API instead.")
        return None
    except Exception as e:
        print(f"Firebase initialization error: {e}")
        return None
