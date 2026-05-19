from django.db import models
from django.utils import timezone

class DentalExamination(models.Model):  # Changed from Examination to DentalExamination
    STATUS_CHOICES = [
        ('draft', 'Draft'),
        ('completed', 'Completed'),
        ('archived', 'Archived'),
    ]
    
    # Patient and Doctor references
    patient = models.ForeignKey(
        'api.ClinicPatient',
        on_delete=models.CASCADE, 
        related_name='dental_examinations'  # Changed related_name
    )
    doctor = models.ForeignKey(
        'api.ClinicUser',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        limit_choices_to={'role': 'doctor'}
    )
    
    # Basic info
    title = models.CharField(max_length=200, default='Dental Examination')
    examination_date = models.DateTimeField(default=timezone.now)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='draft')
    
    # SOAP Notes
    subjective = models.TextField(blank=True, null=True, help_text="Patient's complaints, symptoms")
    objective = models.TextField(blank=True, null=True, help_text="Clinical findings, measurements")
    assessment = models.TextField(blank=True, null=True, help_text="Diagnosis, evaluation")
    plan = models.TextField(blank=True, null=True, help_text="Treatment plan, recommendations")
    
    # Dental Chart Data (JSON field for complex data)
    chart_data = models.JSONField(default=dict, blank=True)
    arch_treatments = models.JSONField(default=dict, blank=True)
    
    # Clinical Notes
    clinical_notes = models.TextField(blank=True, null=True)
    
    # Procedure Summary
    procedures_performed = models.JSONField(default=list, blank=True)
    treatment_summary = models.TextField(blank=True, null=True)
    
    # Dates
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    completed_at = models.DateTimeField(blank=True, null=True)
    
    class Meta:
        ordering = ['-examination_date', '-created_at']
        indexes = [
            models.Index(fields=['patient', 'examination_date']),
            models.Index(fields=['status', 'examination_date']),
        ]
    
    def __str__(self):
        return f"Dental Examination for {self.patient.name} on {self.examination_date.strftime('%Y-%m-%d')}"
    
    def save(self, *args, **kwargs):
        if self.status == 'completed' and not self.completed_at:
            self.completed_at = timezone.now()
        super().save(*args, **kwargs)
    
    def get_tooth_data(self, tooth_number):
        """Get specific tooth data from chart_data"""
        if self.chart_data and 'teeth' in self.chart_data:
            return self.chart_data['teeth'].get(str(tooth_number), {})
        return {}
    
    def get_procedure_history(self, tooth_number):
        """Get procedure history for a specific tooth"""
        if self.chart_data and 'teeth' in self.chart_data:
            tooth_data = self.chart_data['teeth'].get(str(tooth_number), {})
            return tooth_data.get('procedureHistory', [])
        return []
    
    def get_timeline_history(self, tooth_number):
        """Get timeline history for a specific tooth"""
        if self.chart_data and 'teeth' in self.chart_data:
            tooth_data = self.chart_data['teeth'].get(str(tooth_number), {})
            return tooth_data.get('timelineHistory', [])
        return []