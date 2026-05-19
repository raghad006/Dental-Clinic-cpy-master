# api/views.py
from rest_framework import generics, status, viewsets
from rest_framework.response import Response
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework.generics import GenericAPIView
from rest_framework.decorators import api_view, action
from rest_framework.permissions import IsAuthenticated, AllowAny
from django_filters.rest_framework import DjangoFilterBackend
from datetime import datetime as dt, datetime, timedelta, time as dt_time
from django.utils import timezone
from medical_records.models import Prescription, PrescriptionItem, SubstitutionRecord
from .serializers import (
    ClinicUserRegisterSerializer,
    PatientRegisterSerializer,
    StaffTokenObtainPairSerializer,
    PatientTokenObtainPairSerializer,
    ClinicPatientSerializer,
    AppointmentSerializer,
    DoctorSerializer,
    TimeSlotSerializer,
    ClinicPatientMedicalRecordSerializer,
    PrescriptionNestedSerializer,
)
from . import serializers ;  
from .models import ClinicUser, Patient, Appointment, ClinicPatient
from rest_framework.views import APIView
from django.db import transaction
# ================= STAFF & PATIENT VIEWS =================

class ClinicUserRegisterView(generics.CreateAPIView):
    queryset = ClinicUser.objects.all()
    serializer_class = ClinicUserRegisterSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        return Response({"message": "Staff registered successfully."}, status=status.HTTP_201_CREATED)


class PatientRegisterView(generics.CreateAPIView):
    queryset = Patient.objects.all()
    serializer_class = PatientRegisterSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        return Response({"message": "Patient registered successfully."}, status=status.HTTP_201_CREATED)


class StaffTokenObtainPairView(TokenObtainPairView):
    serializer_class = StaffTokenObtainPairSerializer


class PatientTokenObtainPairView(GenericAPIView):
    serializer_class = PatientTokenObtainPairSerializer

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(serializer.validated_data, status=status.HTTP_200_OK)


class PatientTokenRefreshView(GenericAPIView):
    """
    Custom refresh view for Patient tokens.
    Accepts refresh token and returns a new access token.
    """
    from .serializers import PatientTokenRefreshSerializer
    serializer_class = serializers.PatientTokenRefreshSerializer

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(serializer.validated_data, status=status.HTTP_200_OK)



class ClinicPatientCreateView(generics.CreateAPIView):
    queryset = ClinicPatient.objects.all()
    serializer_class = ClinicPatientSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        return Response({"message": "Clinic patient added successfully."}, status=status.HTTP_201_CREATED)


class ClinicPatientListView(generics.ListAPIView):
    queryset = ClinicPatient.objects.all()
    serializer_class = ClinicPatientSerializer


class ClinicPatientDetailView(generics.RetrieveAPIView):
    queryset = ClinicPatient.objects.all()
    serializer_class = ClinicPatientSerializer
    lookup_field = 'patient_id'


class ClinicPatientRetrieveUpdateView(generics.RetrieveUpdateAPIView):
    queryset = ClinicPatient.objects.all()
    serializer_class = ClinicPatientSerializer
    lookup_field = 'patient_id'
    permission_classes = [IsAuthenticated]

    def update(self, request, *args, **kwargs):
        partial = True
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        if serializer.is_valid():
            self.perform_update(serializer)
            return Response(serializer.data, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


# ================= DOCTOR VIEWS =================

class DoctorListView(generics.ListAPIView):
    serializer_class = DoctorSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        return ClinicUser.objects.filter(role='doctor')


# ================= APPOINTMENT HELPERS =================

def combine_date_time(date_field, time_value):
    """
    Combine a date and a time (either decimal or datetime.time) into a timezone-aware datetime.
    """
    if isinstance(time_value, (float, int)):
        hours = int(time_value)
        minutes = int((time_value - hours) * 60)
        t = dt_time(hour=hours, minute=minutes)
    elif isinstance(time_value, dt_time):
        t = time_value
    else:
        raise ValueError("Invalid time_value type. Must be float/int or datetime.time.")

    dt_obj = datetime.combine(date_field, t)
    return timezone.make_aware(dt_obj)



class AppointmentListCreateView(generics.ListCreateAPIView):
    queryset = Appointment.objects.all()
    serializer_class = AppointmentSerializer

    def get_queryset(self):
        queryset = super().get_queryset()
        patient_id = self.request.query_params.get("patient_id")
        status_filter = self.request.query_params.get("status")

        if patient_id:
            queryset = queryset.filter(patient__patient_id=patient_id)

        if status_filter == "upcoming":
            queryset = queryset.filter(date__gte=datetime.date.today())
        elif status_filter == "previous":
            queryset = queryset.filter(date__lt=datetime.date.today())

        return queryset

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
class AppointmentViewSet(viewsets.ModelViewSet):
    serializer_class = AppointmentSerializer
    queryset = Appointment.objects.all().order_by("date", "time")  # include all statuses

    # Optional: filter by status via query param
    def get_queryset(self):
        queryset = Appointment.objects.all().order_by("date", "time")
        patient_id = self.request.query_params.get("patient_id")
        status_param = self.request.query_params.get("status")

        if patient_id:
            queryset = queryset.filter(patient__patient_id=patient_id)

        if status_param:
            queryset = queryset.filter(status=status_param)
        return queryset

    @action(detail=False, methods=["get"])
    def available_time_slots(self, request):
        """Return available time slots for a doctor and date"""
        serializer = TimeSlotSerializer(data=request.query_params)
        serializer.is_valid(raise_exception=True)
        doctor_id = serializer.validated_data["doctor_id"]
        date = serializer.validated_data["date"]

        available_slots = Appointment.get_available_time_slots(doctor_id, date)
        doctor = Appointment.objects.filter(doctor_id=doctor_id).first()
        doctor_name = doctor.doctor.full_display_name if doctor else "Doctor"

        return Response({
            "doctor_id": doctor_id,
            "doctor_name": doctor_name,
            "available_time_slots": available_slots
        })

    @action(detail=False, methods=["post"])
    def check_time_slot(self, request):
        """Check if a specific time slot is available"""
        serializer = TimeSlotSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        doctor_id = serializer.validated_data["doctor_id"]
        date = serializer.validated_data["date"]
        time_str = serializer.validated_data.get("time")

        is_available = True
        if time_str:
            is_available = Appointment.is_time_slot_available(doctor_id, date, time_str)

        doctor = Appointment.objects.filter(doctor_id=doctor_id).first()
        doctor_name = doctor.doctor.full_display_name if doctor else "Doctor"

        return Response({
            "doctor_id": doctor_id,
            "doctor_name": doctor_name,
            "time": time_str,
            "is_available": is_available
        })


# ================= TIME SLOT API ENDPOINTS =================

@api_view(['GET'])
def get_available_time_slots(request):
    doctor_id = request.query_params.get('doctor_id')
    date_str = request.query_params.get('date')

    if not doctor_id or not date_str:
        return Response({"error": "Both doctor_id and date are required"}, status=400)

    try:
        date = dt.strptime(date_str, "%Y-%m-%d").date()
        doctor = ClinicUser.objects.get(id=doctor_id, role="doctor")
    except ValueError:
        return Response({"error": "Invalid date format. Use YYYY-MM-DD"}, status=400)
    except ClinicUser.DoesNotExist:
        return Response({"error": "Doctor not found"}, status=404)

    available_slots = Appointment.get_available_time_slots(doctor_id, date)

    return Response({
        "success": True,
        "doctor_id": doctor_id,
        "doctor_name": doctor.full_display_name,
        "date": date_str,
        "available_time_slots": available_slots,
        "total_available": len(available_slots),
    })


@api_view(['POST'])
def check_time_slot_availability(request):
    serializer = TimeSlotSerializer(data=request.data)
    if serializer.is_valid():
        doctor_id = serializer.validated_data['doctor_id']
        date = serializer.validated_data['date']
        time_str = serializer.validated_data.get('time')

        if time_str:
            is_available = Appointment.is_time_slot_available(doctor_id, date, time_str)
            return Response({
                "success": True,
                "doctor_id": doctor_id,
                "date": date,
                "time": time_str,
                "is_available": is_available,
            })
        else:
            available_slots = Appointment.get_available_time_slots(doctor_id, date)
            return Response({
                "success": True,
                "doctor_id": doctor_id,
                "date": date,
                "available_time_slots": available_slots,
                "total_available": len(available_slots),
            })

    return Response({"success": False, "errors": serializer.errors}, status=400)


@api_view(['GET'])
def get_doctor_availability(request, doctor_id):
    date_str = request.query_params.get('date')
    days = int(request.query_params.get('days', 7))

    try:
        doctor = ClinicUser.objects.get(id=doctor_id, role="doctor")
    except ClinicUser.DoesNotExist:
        return Response({"error": "Doctor not found"}, status=404)

    if date_str:
        try:
            start_date = dt.strptime(date_str, "%Y-%m-%d").date()
        except ValueError:
            return Response({"error": "Invalid date format. Use YYYY-MM-DD"}, status=400)
    else:
        start_date = datetime.date.today()

    availability = []
    for i in range(days):
        current_date = start_date + timedelta(days=i)
        available_slots = Appointment.get_available_time_slots(doctor_id, current_date)
        availability.append({
            "date": current_date.strftime("%Y-%m-%d"),
            "day": current_date.strftime("%A"),
            "available_slots": available_slots,
            "total_available": len(available_slots),
        })

    return Response({
        "success": True,
        "doctor_id": doctor_id,
        "doctor_name": doctor.full_display_name,
        "start_date": start_date.strftime("%Y-%m-%d"),
        "days": days,
        "availability": availability,
    })
from rest_framework.permissions import IsAuthenticated

from rest_framework.generics import RetrieveAPIView
from .models import ClinicPatient
from .serializers import ClinicPatientMedicalRecordSerializer

class ClinicPatientMedicalRecordView(RetrieveAPIView):
    serializer_class = ClinicPatientMedicalRecordSerializer
    lookup_field = "patient_id"

    def get_queryset(self):
        return ClinicPatient.objects.all()



class PrescriptionCreateView(APIView):
    def post(self, request, patient_id):
        try:
            patient = ClinicPatient.objects.get(patient_id=patient_id)
        except ClinicPatient.DoesNotExist:
            return Response({"error": "Patient not found"}, status=404)

        # Get the latest appointment to link the prescription to
        appointment = Appointment.objects.filter(patient=patient).order_by('-date', '-time').first()
        
        if not appointment:
            return Response({"error": "Patient must have an appointment to create a prescription."}, status=400)

        items_data = request.data.get('items', [])
        send_now = request.data.get('send_now', False)  # New flag from React
        
        # 1. Save locally to Django
        prescription = Prescription.objects.create(
            patient=patient,
            appointment=appointment,
            doctor=(
                request.user
                if hasattr(request.user, 'role') and request.user.role == 'doctor'
                else appointment.doctor
            ),
            notes=request.data.get('notes', '')
        )

        # Create the items
        for item in items_data:
            PrescriptionItem.objects.create(
                prescription=prescription,
                medicine=item.get('medicine'),
                dosage=item.get('dosage'),
                frequency=item.get('frequency'),
                notes=item.get('notes', ''),
                snomed_code=item.get('snomed_code', '')  # SNOMED code if provided
            )

        # 2. Trigger FHIR send if requested. The prescription remains saved
        # locally even if the pharmacy endpoint is unavailable.
        send_result = None
        if send_now:
            from medical_records.services import send_prescription_to_pharmacy
            send_result = send_prescription_to_pharmacy(prescription)

        # Return the medical record format so the frontend updates immediately
        from .serializers import PrescriptionNestedSerializer
        data = PrescriptionNestedSerializer(prescription).data
        if send_result is not None:
            data["pharmacy_send_result"] = send_result
        return Response(data, status=status.HTTP_201_CREATED)


class PrescriptionSendToPharmacyView(APIView):
    def post(self, request, pk):
        try:
            prescription = Prescription.objects.get(pk=pk)
        except Prescription.DoesNotExist:
            return Response({"error": "Prescription not found"}, status=404)

        from medical_records.services import send_prescription_to_pharmacy
        result = send_prescription_to_pharmacy(prescription)

        if result.get("success"):
            return Response({
                "status": "success",
                "message": "Prescription sent to Pharmacy",
                "pharmacy_status": prescription.pharmacy_status,
                "pharmacy_response": prescription.pharmacy_response,
            }, status=200)

        return Response({
            "status": "error",
            "error": result.get("error", "Pharmacy system unreachable")
        }, status=500)


class PrescriptionSyncPharmacyStatusView(APIView):
    def post(self, request, pk):
        try:
            prescription = Prescription.objects.get(pk=pk)
        except Prescription.DoesNotExist:
            return Response({"error": "Prescription not found"}, status=404)

        from medical_records.services import sync_prescription_status_from_pharmacy
        result = sync_prescription_status_from_pharmacy(prescription)

        if result.get("success"):
            return Response({
                "status": "success",
                "pharmacy_status": prescription.pharmacy_status,
                "pharmacy_response": prescription.pharmacy_response,
            }, status=200)

        return Response({
            "status": "error",
            "error": result.get("error", "Unable to sync pharmacy status"),
            "details": result.get("details"),
        }, status=502)


class PrescriptionDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = Prescription.objects.all()
    serializer_class = PrescriptionNestedSerializer

    def get(self, request, *args, **kwargs):
        return self.retrieve(request, *args, **kwargs)

    def patch(self, request, *args, **kwargs):
        return self.partial_update(request, *args, **kwargs)

    def delete(self, request, *args, **kwargs):
        return self.destroy(request, *args, **kwargs)


# api/views.py
from rest_framework import generics
from medical_records.models import Examination
from .serializers import ExaminationSerializer
from rest_framework.permissions import IsAuthenticated

class ExaminationRetrieveUpdateView(generics.RetrieveUpdateAPIView):
    queryset = Examination.objects.all()
    serializer_class = ExaminationSerializer
    lookup_field = "appointment"  # or patient_id depending on your use case
    permission_classes = [IsAuthenticated]

class ExaminationCreateView(generics.CreateAPIView):
    queryset = Examination.objects.all()
    serializer_class = ExaminationSerializer
    permission_classes = [IsAuthenticated]

    def perform_create(self, serializer):
        patient_id = self.request.data.get("patient_id")
        try:
            patient = ClinicPatient.objects.get(patient_id=patient_id)
        except ClinicPatient.DoesNotExist:
            raise serializers.ValidationError("Patient not found")

        # Link to latest appointment
        appointment = Appointment.objects.filter(patient=patient).order_by("-date", "-time").first()
        if not appointment:
            raise serializers.ValidationError("Patient has no appointment")

        serializer.save(appointment=appointment)

class PatientExaminationsListView(generics.ListAPIView):
    serializer_class = ExaminationSerializer
    def get_queryset(self):
        patient_id = self.kwargs['patient_id']
        # Filter via the appointment’s patient
        return Examination.objects.filter(appointment__patient__patient_id=patient_id)


# views.py
from rest_framework import generics
from rest_framework.response import Response
from medical_records.models import ToothExamination, Examination
from .serializers import ToothExaminationSerializer

class ToothExaminationBulkCreateView(generics.CreateAPIView):
    serializer_class = ToothExaminationSerializer

    def post(self, request, *args, **kwargs):
        exam_id = request.data.get("examination")
        teeth_data = request.data.get("teeth", [])
        for tooth in teeth_data:
            ToothExamination.objects.create(examination_id=exam_id, **tooth)
        return Response({"status": "success", "created": len(teeth_data)})
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status

class StartExaminationView(APIView):
    def post(self, request):
        # Logic to start an examination
        return Response({"message": "Examination started"}, status=status.HTTP_200_OK)

class DentalExaminationListView(APIView):
    def get(self, request, examination_id):
        # Logic to fetch dental examination by ID
        return Response({"examination_id": examination_id, "data": {}}, status=status.HTTP_200_OK)

class SaveDentalChartView(APIView):
    def post(self, request, examination_id):
        # Logic to save dental chart
        return Response({"message": f"Dental chart saved for {examination_id}"}, status=status.HTTP_200_OK)


# ============================================================
# WHATSAPP PRESCRIPTION APPROVAL WORKFLOW
# ============================================================

class PrescriptionSendWhatsAppView(APIView):
    """
    POST /api/prescriptions/<pk>/send-whatsapp/

    Returns the wa.me link so the frontend can open WhatsApp with a
    pre-filled message. No Twilio / no API key needed — works for any demo.
    The doctor clicks the link, WhatsApp opens, doctor presses Send.
    """
    permission_classes = [AllowAny]

    def post(self, request, pk):
        try:
            prescription = Prescription.objects.get(pk=pk)
        except Prescription.DoesNotExist:
            return Response({"error": "Prescription not found"}, status=404)

        patient = prescription.patient
        phone   = (patient.phone or "").strip()

        if not phone:
            return Response(
                {"error": "Patient has no phone number on record."},
                status=400,
            )

        from django.conf import settings
        from urllib.parse import quote as urlquote

        frontend_base = getattr(settings, "FRONTEND_BASE_URL", "http://localhost:3000")
        approval_url  = f"{frontend_base}/approve/{prescription.approval_token}"

        # Keep message short and simple — long messages with newlines can break wa.me
        message = f"Please approve your prescription: {approval_url}"

        # Strip EVERYTHING except digits — no +, no spaces, no dashes, no parentheses
        digits = "".join(c for c in phone if c.isdigit())

        # Use quote with safe='' to encode ALL special chars including / : ?
        encoded_message = urlquote(message, safe="")
        whatsapp_url = f"https://wa.me/{digits}?text={encoded_message}"

        # Mark as sent
        prescription.whatsapp_sent = True
        prescription.save(update_fields=["whatsapp_sent"])

        return Response({
            "success":      True,
            "whatsapp_url": whatsapp_url,
            "approval_url": approval_url,
            "phone":        phone,
            "patient_name": patient.name,
        })


class PrescriptionApprovalDetailView(APIView):
    """
    GET /api/prescriptions/approve/<token>/
    Public endpoint — no auth required. Returns prescription details for the patient.
    """
    permission_classes = [AllowAny]

    def get(self, request, token):
        try:
            prescription = Prescription.objects.select_related(
                "patient", "doctor"
            ).prefetch_related("items").get(approval_token=token)
        except (Prescription.DoesNotExist, Exception):
            return Response({"error": "Invalid or expired approval link."}, status=404)

        items = [
            {
                "id": item.id,
                "medicine": item.medicine,
                "dosage": item.dosage,
                "frequency": item.frequency,
                "notes": item.notes,
            }
            for item in prescription.items.all()
        ]

        doctor = prescription.doctor
        doctor_name = (
            doctor.full_display_name if doctor else "Unknown Doctor"
        )

        return Response({
            "id": prescription.id,
            "approval_token": str(prescription.approval_token),
            "approval_status": prescription.approval_status,
            "approved_at": prescription.approved_at,
            "selected_pharmacy": prescription.selected_pharmacy,
            "notes": prescription.notes,
            "created_at": prescription.created_at,
            "patient": {
                "name": prescription.patient.name,
                "patient_id": prescription.patient.patient_id,
            },
            "doctor": doctor_name,
            "items": items,
        })


class PrescriptionApproveView(APIView):
    """
    POST /api/prescriptions/approve/<token>/
    Patient approves or rejects the prescription and selects a pharmacy.
    Once approved the status is locked.
    """
    permission_classes = [AllowAny]

    def post(self, request, token):
        try:
            prescription = Prescription.objects.get(approval_token=token)
        except (Prescription.DoesNotExist, Exception):
            return Response({"error": "Invalid or expired approval link."}, status=404)

        # Already locked
        if prescription.approval_status == "approved":
            return Response(
                {"error": "Prescription already authorized.", "approval_status": "approved"},
                status=400,
            )

        action = request.data.get("action")  # "approve" or "reject"
        selected_pharmacy = request.data.get("selected_pharmacy", "")

        if action not in ("approve", "reject"):
            return Response({"error": "action must be 'approve' or 'reject'"}, status=400)

        from django.utils import timezone as tz

        if action == "approve":
            prescription.approval_status = "approved"
            prescription.approved_at = tz.now()
            prescription.selected_pharmacy = selected_pharmacy
            prescription.save(update_fields=["approval_status", "approved_at", "selected_pharmacy"])

            # Auto-send to pharmacy via FHIR
            from medical_records.services import send_prescription_to_pharmacy
            send_prescription_to_pharmacy(prescription)

            return Response({
                "success": True,
                "approval_status": "approved",
                "selected_pharmacy": selected_pharmacy,
                "message": "Prescription approved and sent to pharmacy.",
            })
        else:
            prescription.approval_status = "rejected"
            prescription.save(update_fields=["approval_status"])
            return Response({
                "success": True,
                "approval_status": "rejected",
                "message": "Prescription rejected.",
            })


class PrescriptionInventoryCheckView(APIView):
    """
    POST /api/prescriptions/check-inventory/
    Body: { "items": [{"medicine": "Panadol"}, ...] }
    Returns full stock results, warnings, total cost, and unavailable list.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        items = request.data.get("items", [])
        if not items:
            return Response({"results": [], "warnings": [], "total_cost": 0.0, "unavailable": []})

        from medical_records.inventory_service import check_prescription_inventory
        data = check_prescription_inventory(items)
        return Response(data)


class PrescriptionAlternativesView(APIView):
    """
    POST /api/prescriptions/alternatives/
    Body: { "medicines": ["Cefalexin", "Ibuprofen"] }

    Returns per-medicine substitutes from the fixed SUBSTITUTIONS map,
    filtered to only in-stock, non-expired items.

    Response:
    {
        "per_medicine": [
            {
                "medicine": "Amoxicillin",
                "substitutes": [
                    { "name": "Cefalexin", "stock": 85, "unit": "capsules", "price": 18.50 },
                    ...
                ]
            },
            ...
        ]
    }
    """
    permission_classes = [AllowAny]

    def post(self, request):
        medicines = request.data.get("medicines", [])
        if not medicines:
            return Response({"per_medicine": []})

        from medical_records.inventory_service import _get_substitutes_for

        per_medicine = []
        for name in medicines:
            name = name.strip()
            if not name:
                continue
            substitutes = _get_substitutes_for(name)
            per_medicine.append({
                "medicine":   name,
                "substitutes": substitutes,
            })

        return Response({"per_medicine": per_medicine})


class PrescriptionDispenseView(APIView):
    """
    POST /api/prescriptions/<pk>/dispense/

    Body: {
      "selectedSubstitutions": { "Amoxicillin": "Keflex", ... }
    }

    Performs final inventory verification, reduces stock quantities, and
    records the final dispensed items and total price in `prescription.pharmacy_response`.
    This endpoint is pharmacy-local only (no clinic/FHIR sync or approvals).
    """
    permission_classes = [AllowAny]

    def post(self, request, pk=None):
        from medical_records.inventory_service import _lookup_stock, _get_substitutes_for, _is_expired
        try:
            prescription = Prescription.objects.get(pk=pk)
        except Prescription.DoesNotExist:
            return Response({"error": "Prescription not found."}, status=status.HTTP_404_NOT_FOUND)

        selected = request.data.get("selectedSubstitutions", {}) or {}
        # normalize keys for case-insensitive matching
        selected_norm = {k.strip().lower(): v.strip() for k, v in selected.items() if k and v}

        # build list of items to dispense
        dispensed_items = []
        unavailable = []
        total = 0.0

        # First pass: verify availability and valid substitution choices
        for item in prescription.items.all():
            original = (item.medicine or "").strip()
            qty = getattr(item, 'quantity', 1) or 1
            orig_key = original.lower()
            chosen_name = selected_norm.get(orig_key) or original

            # If a substitution was chosen, verify it's allowed (in fixed map and in-stock)
            if chosen_name and chosen_name.lower() != original.lower():
                allowed = [s["name"] for s in _get_substitutes_for(original)]
                if chosen_name not in allowed and chosen_name not in [a for a in allowed]:
                    unavailable.append({"medicine": original, "reason": "invalid_substitution", "candidate": chosen_name})
                    continue

            stock = _lookup_stock(chosen_name)
            if not stock.get("found"):
                unavailable.append({"medicine": chosen_name, "reason": "not_in_stock"})
                continue
            if stock.get("quantity", 0) <= 0:
                unavailable.append({"medicine": chosen_name, "reason": "out_of_stock"})
                continue
            if stock.get("quantity", 0) < qty:
                unavailable.append({"medicine": chosen_name, "reason": "insufficient_quantity", "requested": qty, "available": stock.get("quantity", 0)})
                continue
            if _is_expired(stock.get("expiry_date")):
                unavailable.append({"medicine": chosen_name, "reason": "expired"})
                continue

            unit_price = float(stock.get("price", 0.0) or 0.0)
            line_total = unit_price * qty
            dispensed_items.append({
                "original": original,
                "selected_substitute": chosen_name if chosen_name.lower() != original.lower() else None,
                "dispensed": stock.get("item_name", chosen_name),
                "unit_price": unit_price,
                "quantity": qty,
                "line_total": round(line_total, 2),
            })
            total += line_total

        if unavailable:
            return Response({"error": "Some items unavailable or invalid substitutions.", "unavailable": unavailable}, status=status.HTTP_400_BAD_REQUEST)

        # Second pass: commit inventory changes atomically and save prescription response
        from stock.models import StockItem, StockEntry
        with transaction.atomic():
            # create substitution audit records and decrement stock by requested quantities
            for entry in dispensed_items:
                med_name = entry["dispensed"]
                qty = int(entry.get("quantity", 1))
                unit_price = float(entry.get("unit_price", 0.0) or 0.0)

                stock = _lookup_stock(med_name)
                # find the StockItem and latest StockEntry used by _lookup_stock
                stock_item = StockItem.objects.filter(name__icontains=med_name, category="Medications").first()
                if not stock_item:
                    transaction.set_rollback(True)
                    return Response({"error": f"Stock item missing during commit: {med_name}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
                stock_entry = StockEntry.objects.filter(item=stock_item).order_by("-created_at").first()
                if not stock_entry or stock_entry.quantity < qty:
                    transaction.set_rollback(True)
                    return Response({"error": f"Insufficient stock during commit: {med_name}"}, status=status.HTTP_400_BAD_REQUEST)
                stock_entry.quantity = max(0, stock_entry.quantity - qty)
                stock_entry.save(update_fields=["quantity"])

                # find the matching prescription item to attach to record (best-effort)
                pres_item = prescription.items.filter(medicine__icontains=entry.get("original")[:50]).first()

                SubstitutionRecord.objects.create(
                    prescription=prescription,
                    prescription_item=pres_item,
                    original_medicine=entry.get("original"),
                    chosen_substitute=entry.get("selected_substitute"),
                    dispensed_medicine=med_name,
                    quantity=qty,
                    price=unit_price,
                    pharmacist=getattr(request, 'user', None) if getattr(request, 'user', None) and getattr(request.user, 'is_authenticated', False) else None,
                )

            # save final pharmacy response on prescription
            prescription.pharmacy_response = {
                "dispensedItems": dispensed_items,
                "total": round(total, 2),
            }
            prescription.pharmacy_status = "completed"
            prescription.sent_to_pharmacy = True
            prescription.save(update_fields=["pharmacy_response", "pharmacy_status", "sent_to_pharmacy"])

        return Response({"dispensedItems": dispensed_items, "total": round(total, 2)})
