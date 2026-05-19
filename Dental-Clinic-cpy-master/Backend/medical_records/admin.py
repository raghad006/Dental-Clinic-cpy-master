from django.contrib import admin
from .models import Examination, Prescription, PrescriptionItem, PrescriptionHistory


@admin.register(Examination)
class ExaminationAdmin(admin.ModelAdmin):
    list_display = ('id', 'patient', 'doctor', 'created_at')
    search_fields = ('patient__name', 'doctor__email')


@admin.register(Prescription)
class PrescriptionAdmin(admin.ModelAdmin):
    list_display = ('id', 'patient', 'doctor', 'created_at', 'pharmacy_status', 'approval_status')
    list_filter = ('pharmacy_status', 'approval_status')
    search_fields = ('patient__name',)


@admin.register(PrescriptionItem)
class PrescriptionItemAdmin(admin.ModelAdmin):
    list_display = ('id', 'prescription', 'medicine', 'dosage', 'frequency')
    search_fields = ('medicine',)


@admin.register(PrescriptionHistory)
class PrescriptionHistoryAdmin(admin.ModelAdmin):
    list_display = ('id', 'prescription', 'changed_at')
