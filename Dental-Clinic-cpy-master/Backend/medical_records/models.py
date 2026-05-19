from django.db import models
import uuid
from api.models import Appointment
from api.models import ClinicUser
from api.models import ClinicPatient
class Examination(models.Model):
    appointment = models.OneToOneField(
        Appointment,
        on_delete=models.CASCADE,
        related_name="examination"
    )
    patient = models.ForeignKey(
        ClinicPatient,
        on_delete=models.CASCADE,
        related_name="examinations"
    )
    doctor = models.ForeignKey(
        ClinicUser,
        on_delete=models.SET_NULL,
        null=True,
        related_name="examinations"
    )

    notes = models.TextField(blank=True, null=True)
    diagnosis = models.TextField(blank=True, null=True)
    treatment_plan = models.TextField(blank=True, null=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Examination #{self.id} – {self.patient}"
class ToothExamination(models.Model):
    examination = models.ForeignKey(
        Examination,
        on_delete=models.CASCADE,
        related_name="teeth"
    )

    tooth_number = models.PositiveSmallIntegerField()  # 1–32

    pocket_depth = models.JSONField(default=list)
    bleeding = models.JSONField(default=list)
    mobility = models.PositiveSmallIntegerField(default=0)

    status = models.CharField(max_length=50)
    selected_surfaces = models.JSONField(blank=True, null=True)

    clinical_note = models.TextField(blank=True, null=True)
    soap_notes = models.JSONField(blank=True, null=True)

    procedure_history = models.JSONField(default=list)
    timeline_history = models.JSONField(default=list)
    removal_history = models.JSONField(default=list)

    tooth_shade = models.CharField(max_length=10, blank=True, null=True)
    last_cleaned = models.DateField(blank=True, null=True)

    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("examination", "tooth_number")

    def __str__(self):
        return f"Tooth {self.tooth_number} – Exam {self.examination_id}"
class Prescription(models.Model):
    examination = models.ForeignKey(  # Changed from OneToOneField to ForeignKey
        'Examination',
        related_name='prescriptions',  # Changed from singular to plural
        null=True,
        blank=True,  # Add blank=True
        on_delete=models.CASCADE
    )
    appointment = models.ForeignKey(
        'api.Appointment',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='medical_prescriptions'
    )
    patient = models.ForeignKey(
        ClinicPatient, 
        on_delete=models.CASCADE, 
        related_name="medical_prescriptions"
    )
    doctor = models.ForeignKey(
        ClinicUser, 
        on_delete=models.SET_NULL, 
        null=True,
        related_name="medical_prescriptions"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    notes = models.TextField(blank=True, null=True)
    
    # Pharmacy integration fields
    sent_to_pharmacy = models.BooleanField(default=False)
    pharmacy_status = models.CharField(
        max_length=50,
        blank=True,
        null=True,
        choices=[
            ('pending', 'Pending'),
            ('sent', 'Sent'),
            ('received', 'Received'),
            ('preparing', 'Preparing'),
            ('ready', 'Ready for Pickup'),
            ('completed', 'Completed'),
            ('cancelled', 'Cancelled'),
        ]
    )
    pharmacy_response = models.JSONField(blank=True, null=True)

    # WhatsApp approval workflow fields
    approval_token = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    approval_status = models.CharField(
        max_length=20,
        default='pending',
        choices=[
            ('pending', 'Pending Patient Approval'),
            ('approved', 'Approved by Patient'),
            ('rejected', 'Rejected by Patient'),
        ]
    )
    approved_at = models.DateTimeField(blank=True, null=True)
    selected_pharmacy = models.CharField(max_length=255, blank=True, null=True)
    whatsapp_sent = models.BooleanField(default=False)
    delivery_address = models.CharField(max_length=500, blank=True, null=True)

    def __str__(self):
        return f"Prescription #{self.id} – Exam {self.examination_id if self.examination else 'No Exam'}"
class PrescriptionItem(models.Model):
    SUBSTITUTE_STATUS_CHOICES = [
        ('none', 'No Substitution'),
        ('requested', 'Substitution Requested'),
        ('approved', 'Substitution Approved'),
        ('rejected', 'Substitution Rejected'),
    ]

    prescription = models.ForeignKey(
        Prescription,
        on_delete=models.CASCADE,
        related_name="items"
    )
    medicine = models.CharField(max_length=255)
    dosage = models.CharField(max_length=100)
    frequency = models.CharField(max_length=100)
    notes = models.CharField(max_length=255, blank=True)
    snomed_code = models.CharField(max_length=20, blank=True, null=True)
    substitute_medicine = models.ForeignKey(
        'stock.Medicine',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='prescribed_as_substitute',
    )
    substitute_notes = models.CharField(max_length=255, blank=True, null=True)
    substitute_status = models.CharField(
        max_length=20,
        choices=SUBSTITUTE_STATUS_CHOICES,
        default='none',
    )
    quantity = models.PositiveIntegerField(default=1)

    def __str__(self):
        return self.medicine


class SubstitutionRecord(models.Model):
    """Audit record for substitutions and final dispensing done by the pharmacy.

    Stores the original prescribed medicine, chosen substitute (if any), final
    dispensed medicine name, quantity, price at dispense time, and who performed
    the dispense (pharmacist)."""
    prescription = models.ForeignKey(Prescription, on_delete=models.CASCADE, related_name='substitution_records')
    prescription_item = models.ForeignKey(PrescriptionItem, on_delete=models.SET_NULL, null=True, blank=True, related_name='substitution_records')
    original_medicine = models.CharField(max_length=255)
    chosen_substitute = models.CharField(max_length=255, blank=True, null=True)
    dispensed_medicine = models.CharField(max_length=255)
    quantity = models.PositiveIntegerField(default=1)
    price = models.DecimalField(max_digits=10, decimal_places=2, default=0.0)
    pharmacist = models.ForeignKey(ClinicUser, on_delete=models.SET_NULL, null=True, blank=True, related_name='substitution_audit_records')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"SubstitutionRecord #{self.id} – {self.original_medicine} → {self.dispensed_medicine} (x{self.quantity})"
class PrescriptionHistory(models.Model):
    prescription = models.ForeignKey(Prescription, on_delete=models.CASCADE, related_name='audit_history')   
    changed_at = models.DateTimeField(auto_now_add=True)
    notes = models.TextField(blank=True, null=True)
    previous_data = models.JSONField() # Stores a snapshot of what it looked like before


class SubstitutionRequest(models.Model):
    ISSUE_REASON_CHOICES = [
        ('out_of_stock',    'Out of Stock'),
        ('expired',         'Expired'),
        ('missing',         'Missing'),
        ('patient_allergy', 'Patient Allergy Detected'),
        ('price_issue',     'Price/Insurance Issue'),
        ('other',           'Other'),
    ]
    STATUS_CHOICES = [
        ('pending',   'Pending Doctor Approval'),
        ('approved',  'Approved by Doctor'),
        ('rejected',  'Rejected by Doctor'),
        ('dispensed', 'Dispensed'),
        ('cancelled', 'Cancelled'),
    ]

    prescription      = models.ForeignKey(Prescription,      on_delete=models.CASCADE, related_name='substitution_requests')
    prescription_item = models.ForeignKey(PrescriptionItem,  on_delete=models.CASCADE, related_name='substitution_requests')
    patient           = models.ForeignKey(ClinicPatient,     on_delete=models.CASCADE, related_name='substitution_requests')
    pharmacist        = models.ForeignKey(ClinicUser,        on_delete=models.SET_NULL, null=True, related_name='substitution_requests_sent')
    doctor            = models.ForeignKey(ClinicUser,        on_delete=models.SET_NULL, null=True, related_name='substitution_requests_received')

    original_medicine   = models.CharField(max_length=255)
    original_dosage     = models.CharField(max_length=100, blank=True)
    original_frequency  = models.CharField(max_length=100, blank=True)

    suggested_substitute  = models.CharField(max_length=255)
    suggested_dosage      = models.CharField(max_length=100, blank=True)
    suggested_frequency   = models.CharField(max_length=100, blank=True)

    issue_reason      = models.CharField(max_length=50, choices=ISSUE_REASON_CHOICES, default='other')
    pharmacist_notes  = models.TextField(blank=True, null=True)
    status            = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending')

    doctor_approved_medicine  = models.CharField(max_length=255, blank=True, null=True, help_text='If doctor rejected suggestion, they provide alternative here')
    doctor_approved_dosage    = models.CharField(max_length=100, blank=True, null=True)
    doctor_approved_frequency = models.CharField(max_length=100, blank=True, null=True)
    doctor_notes              = models.TextField(blank=True, null=True)

    created_at          = models.DateTimeField(auto_now_add=True)
    doctor_responded_at = models.DateTimeField(blank=True, null=True)
    dispensed_at        = models.DateTimeField(blank=True, null=True)
    updated_at          = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['patient', 'status'], name='medical_rec_patient_e51983_idx'),
            models.Index(fields=['doctor',  'status'], name='medical_rec_doctor__a8e62c_idx'),
            models.Index(fields=['status'],             name='medical_rec_status_9535dc_idx'),
        ]

    def __str__(self):
        return f"SubstitutionRequest #{self.id} – {self.original_medicine} → {self.suggested_substitute}"
