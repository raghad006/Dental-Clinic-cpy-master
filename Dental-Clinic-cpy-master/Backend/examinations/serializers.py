from rest_framework import serializers
from .models import DentalExamination  # Changed import
from api.models import ClinicPatient, ClinicUser

class DentalExaminationSerializer(serializers.ModelSerializer):  # Changed name
    patient_id = serializers.CharField(write_only=True, required=True)
    doctor_id = serializers.IntegerField(write_only=True, required=False, allow_null=True)
    
    patient_name = serializers.CharField(source='patient.name', read_only=True)
    patient_display = serializers.CharField(source='patient.patient_id', read_only=True)
    doctor_name = serializers.SerializerMethodField()

    def get_doctor_name(self, obj):
        if obj.doctor:
            return obj.doctor.full_display_name
        return None
    
    class Meta:
        model = DentalExamination  # Changed model
        fields = [
            'id', 'patient', 'patient_name', 'patient_display', 'patient_id',
            'doctor', 'doctor_name', 'doctor_id', 'title', 'examination_date',
            'status', 'subjective', 'objective', 'assessment', 'plan',
            'chart_data', 'arch_treatments', 'clinical_notes',
            'procedures_performed', 'treatment_summary',
            'created_at', 'updated_at', 'completed_at'
        ]
        read_only_fields = ['id', 'created_at', 'updated_at', 'completed_at']
    
    def validate(self, data):
        # Validate patient exists
        patient_id = data.get('patient_id')
        if patient_id:
            try:
                patient = ClinicPatient.objects.get(patient_id=patient_id)
                data['patient'] = patient
            except ClinicPatient.DoesNotExist:
                raise serializers.ValidationError({
                    'patient_id': 'Patient not found'
                })
        
        # Validate doctor exists (if provided)
        doctor_id = data.get('doctor_id')
        if doctor_id:
            try:
                doctor = ClinicUser.objects.get(id=doctor_id, role='doctor')
                data['doctor'] = doctor
            except ClinicUser.DoesNotExist:
                raise serializers.ValidationError({
                    'doctor_id': 'Doctor not found'
                })
        
        # Validate chart_data structure
        chart_data = data.get('chart_data', {})
        if chart_data:
            if not isinstance(chart_data, dict):
                raise serializers.ValidationError({
                    'chart_data': 'Must be a dictionary'
                })
            
            # Ensure teeth data is properly structured
            if 'teeth' in chart_data and not isinstance(chart_data['teeth'], dict):
                raise serializers.ValidationError({
                    'chart_data': 'teeth must be a dictionary'
                })
        
        return data
    
    def create(self, validated_data):
        validated_data.pop('patient_id', None)
        validated_data.pop('doctor_id', None)
        
        # Set default title if not provided
        if 'title' not in validated_data:
            patient = validated_data.get('patient')
            validated_data['title'] = f'Dental Examination - {patient.name}'
        
        return super().create(validated_data)
    
    def update(self, instance, validated_data):
        # Don't allow changing patient or doctor after creation
        validated_data.pop('patient_id', None)
        validated_data.pop('doctor_id', None)
        validated_data.pop('patient', None)
        validated_data.pop('doctor', None)
        
        return super().update(instance, validated_data)


class DentalExaminationListSerializer(serializers.ModelSerializer):  # Changed name
    patient_name = serializers.CharField(source='patient.name')
    patient_id = serializers.CharField(source='patient.patient_id')
    doctor_name = serializers.SerializerMethodField()

    def get_doctor_name(self, obj):
        if obj.doctor:
            return obj.doctor.full_display_name
        return None
    
    class Meta:
        model = DentalExamination  # Changed model
        fields = [
            'id', 'title', 'examination_date', 'status',
            'patient_name', 'patient_id', 'doctor_name',
            'created_at', 'completed_at'
        ]


class ToothDataSerializer(serializers.Serializer):
    tooth_number = serializers.IntegerField(min_value=1, max_value=32)
    data = serializers.DictField(required=True)


class UpdateChartDataSerializer(serializers.Serializer):
    teeth_data = serializers.DictField(required=True)
    arch_treatments = serializers.DictField(required=False, default=dict)


class StartExaminationSerializer(serializers.Serializer):
    patient_id = serializers.CharField(required=True)
    title = serializers.CharField(required=False, default='Dental Examination')
    doctor_id = serializers.IntegerField(required=False, allow_null=True)