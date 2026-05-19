# api/serializers.py
from rest_framework import serializers , generics
from django.contrib.auth.hashers import check_password, make_password
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.tokens import RefreshToken
from django.utils import timezone
from datetime import datetime
from .models import ClinicUser, Patient, ClinicPatient, Appointment
from medical_records.models import Examination, Prescription, PrescriptionItem

class ClinicUserRegisterSerializer(serializers.ModelSerializer):
    first_name = serializers.CharField()
    last_name = serializers.CharField()

    class Meta:
        model = ClinicUser
        fields = ['first_name', 'last_name', 'email', 'password', 'role', 'registration_code']

    def validate(self, data):
        role = data.get('role')
        code = data.get('registration_code')
        if role in ['admin', 'doctor', 'nurse']:
            if code != 'Clinic2026':
                raise serializers.ValidationError("Invalid registration code for staff.")
        return data

    def create(self, validated_data):
        validated_data['password'] = make_password(validated_data['password'])
        role = validated_data.get('role')
        if role == 'admin':
            validated_data['is_staff'] = True
            validated_data['is_superuser'] = True
        else:
            validated_data['is_staff'] = True
            validated_data['is_superuser'] = False
        return super().create(validated_data)


class PatientRegisterSerializer(serializers.ModelSerializer):
    class Meta:
        model = Patient
        fields = ['name', 'email', 'password', 'phone', 'date_of_birth', 'address']


class PatientTokenObtainPairSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)
    access = serializers.CharField(read_only=True)
    refresh = serializers.CharField(read_only=True)
    name = serializers.CharField(read_only=True)

    def validate(self, attrs):
        email = attrs.get("email")
        password = attrs.get("password")

        try:
            patient = Patient.objects.get(email=email)
        except Patient.DoesNotExist:
            raise serializers.ValidationError("Invalid email or password.")

        if not check_password(password, patient.password):
            raise serializers.ValidationError("Invalid email or password.")

        refresh = RefreshToken.for_user(patient)
        access = refresh.access_token

        return {
            "refresh": str(refresh),
            "access": str(access),
            "name": patient.name,
            "email": patient.email,
        }


class PatientTokenRefreshSerializer(serializers.Serializer):
    refresh = serializers.CharField()
    access = serializers.CharField(read_only=True)

    def validate(self, attrs):
        from rest_framework_simplejwt.tokens import RefreshToken
        refresh_token = attrs.get('refresh')
        
        try:
            refresh = RefreshToken(refresh_token)
            access = str(refresh.access_token)
            return {'access': access}
        except Exception as e:
            raise serializers.ValidationError(f"Invalid refresh token: {str(e)}")


class StaffTokenObtainPairSerializer(TokenObtainPairSerializer):
    username_field = 'email'

    def validate(self, attrs):
        data = super().validate(attrs)
        data['first_name'] = self.user.first_name
        data['last_name'] = self.user.last_name
        data['role'] = self.user.role
        return data


class ClinicPatientSerializer(serializers.ModelSerializer):
    class Meta:
        model = ClinicPatient
        fields = ['patient_id', 'name', 'age', 'gender', 'phone', 'medical_history', 'allergies', 'created_at']
        read_only_fields = ['created_at']
    
    def update(self, instance, validated_data):
        allowed_fields = ['name', 'age', 'gender', 'phone']
        update_data = {
            k: v for k, v in validated_data.items() if k in allowed_fields
        }
        for key, value in update_data.items():
            setattr(instance, key, value)
        
        instance.save()
        return instance


class AppointmentSerializer(serializers.ModelSerializer):
    patient_identifier = serializers.CharField(
        write_only=True,
        required=True  # Changed from required=False to True
    )
    doctor_id = serializers.IntegerField(
        write_only=True,
        required=True  # Changed from required=False to True
    )
    phone_number = serializers.CharField(required=False, allow_blank=True)
    procedure_type = serializers.CharField(required=False, allow_blank=True)
    
    # Add these fields for frontend use
    available_time_slots = serializers.SerializerMethodField(read_only=True)
    is_time_available = serializers.SerializerMethodField(read_only=True)

    patient = serializers.PrimaryKeyRelatedField(read_only=True)
    doctor = serializers.PrimaryKeyRelatedField(read_only=True)
    patient_display = serializers.CharField(source="patient.name", read_only=True)
    doctor_display = serializers.CharField(source="doctor.full_display_name", read_only=True)

    class Meta:
        model = Appointment
        fields = [
            "id",
            "patient",
            "patient_display",
            "doctor",
            "doctor_display",
            "patient_identifier",
            "doctor_id",
            "date",
            "time",
            "procedure_type",
            "status",
            "notes",
            "phone_number",
            "available_time_slots",  # Add this
            "is_time_available",     # Add this
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "patient",
            "doctor",
            "patient_display",
            "doctor_display",
            "available_time_slots",
            "is_time_available",
            "created_at",
            "updated_at",
        ]
    
    def get_available_time_slots(self, obj):
        """Get available time slots for the appointment's doctor and date"""
        if hasattr(obj, 'doctor_id') and hasattr(obj, 'date'):
            return Appointment.get_available_time_slots(obj.doctor_id, obj.date)
        return []
    
    def get_is_time_available(self, obj):
        """Check if the appointment's time slot is available"""
        if hasattr(obj, 'doctor_id') and hasattr(obj, 'date') and hasattr(obj, 'time'):
            time_str = obj.time.strftime("%H:%M")
            return Appointment.is_time_slot_available(obj.doctor_id, obj.date, time_str)
        return True

    def validate(self, data):
        if self.instance is None:  # Only for creation
            # Validate patient_identifier
            pid = data.get("patient_identifier")
            if not pid:
                raise serializers.ValidationError({
                    "patient_identifier": "This field is required."
                })

            try:
                patient = ClinicPatient.objects.get(patient_id=pid)
            except ClinicPatient.DoesNotExist:
                raise serializers.ValidationError({
                    "patient_identifier": "Clinic patient not found."
                })

            # Validate doctor_id
            doc_pk = data.get("doctor_id")
            if not doc_pk:
                raise serializers.ValidationError({
                    "doctor_id": "This field is required."
                })

            try:
                doctor = ClinicUser.objects.get(pk=doc_pk, role="doctor")
            except ClinicUser.DoesNotExist:
                raise serializers.ValidationError({
                    "doctor_id": "Doctor not found."
                })

            # Check for time slot availability
            date = data.get("date")
            time_value = data.get("time")
            if date and time_value:
                # Convert time to string format for checking
                if isinstance(time_value, str):
                    time_str = time_value
                else:
                    time_str = time_value.strftime("%H:%M")
                
                # Check if time slot is available using the model method
                if not Appointment.is_time_slot_available(doc_pk, date, time_str):
                    raise serializers.ValidationError({
                        "time": f"This time slot ({time_str}) is already booked for Dr. {doctor.full_display_name} on {date}. Please choose another time."
                    })
                # Combine date & time into timezone-aware datetime
                if isinstance(time_value, str):
                    try:
                        appointment_time = datetime.strptime(time_value, "%H:%M").time()
                    except ValueError:
                        try:
                            appointment_time = datetime.strptime(time_value, "%H:%M:%S").time()
                        except ValueError:
                            raise serializers.ValidationError("Invalid time format. Use HH:MM or HH:MM:SS")
                else:
                    appointment_time = time_value

                appointment_dt = timezone.make_aware(datetime.combine(date, appointment_time))

                if appointment_dt <= timezone.now():
                    raise serializers.ValidationError("Cannot book appointments in the past. Choose a future date & time.")


            # Add patient and doctor to validated data
            data["patient"] = patient
            data["doctor"] = doctor

        return data

    def create(self, validated_data):
        validated_data.pop("patient_identifier", None)
        validated_data.pop("doctor_id", None)
        
        # Set default status if not provided
        if "status" not in validated_data:
            validated_data["status"] = "Awaiting"
        
        return Appointment.objects.create(**validated_data)

    def update(self, instance, validated_data):
        allowed_fields = {"status", "notes", "procedure_type", "phone_number"}
        validated_data = {
            k: v for k, v in validated_data.items() if k in allowed_fields
        }
        return super().update(instance, validated_data)


class TimeSlotSerializer(serializers.Serializer):
    """Serializer for time slot availability checks"""
    doctor_id = serializers.IntegerField(required=True)
    date = serializers.DateField(required=True)
    time = serializers.CharField(required=False, allow_blank=True)
    
    def validate(self, data):
        doctor_id = data.get('doctor_id')
        date = data.get('date')
        time_str = data.get('time')
        
        # Validate doctor exists
        try:
            doctor = ClinicUser.objects.get(id=doctor_id, role="doctor")
        except ClinicUser.DoesNotExist:
            raise serializers.ValidationError({
                "doctor_id": "Doctor not found."
            })
        
        # If time is provided, check specific slot availability
        if time_str:
            is_available = Appointment.is_time_slot_available(doctor_id, date, time_str)
            data['is_available'] = is_available
            data['doctor_name'] = doctor.full_display_name
        
        return data


class DoctorSerializer(serializers.ModelSerializer):
    full_display_name = serializers.CharField(read_only=True)
    first_name = serializers.CharField(read_only=True)
    last_name = serializers.CharField(read_only=True)

    class Meta:
        model = ClinicUser
        fields = ['id', 'full_display_name', 'email', 'role', 'first_name', 'last_name']


class PrescriptionItemNestedSerializer(serializers.ModelSerializer):
    class Meta:
        model = PrescriptionItem
        fields = ["id", "medicine", "dosage", "frequency", "notes"]

class PrescriptionNestedSerializer(serializers.ModelSerializer):
    items = PrescriptionItemNestedSerializer(many=True)

    class Meta:
        model = Prescription
        fields = [
            'id',
            'patient',
            'doctor',
            'notes',
            'items',
            'created_at',
            'sent_to_pharmacy',
            'pharmacy_status',
            'pharmacy_response',
            'approval_token',
            'approval_status',
            'approved_at',
            'selected_pharmacy',
            'whatsapp_sent',
        ]


    def create(self, validated_data):
        items_data = validated_data.pop("items")
        prescription = Prescription.objects.create(**validated_data)
        for item_data in items_data:
            PrescriptionItem.objects.create(prescription=prescription, **item_data)
        return prescription


    def update(self, instance, validated_data):
        from medical_records.models import PrescriptionHistory, PrescriptionItem
    
    # --- STEP 1: CAPTURE THE OLD DATA ---
    # We take the current notes and items BEFORE they change
        old_notes = instance.notes
        old_items_list = list(instance.items.values('medicine', 'dosage', 'frequency', 'notes'))

    # Create the history record
        PrescriptionHistory.objects.create(
        prescription=instance,
        notes=old_notes,           # Save the old notes here
        previous_data=old_items_list # Save the old medicines list here
    )

    # --- STEP 2: UPDATE WITH NEW DATA ---
        new_items_data = validated_data.pop('items', None)
    
    # Update the main Prescription fields (including the NEW notes)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

    # Update the Medicines (items)
        if new_items_data is not None:
            instance.items.all().delete()
            for item_data in new_items_data:
                PrescriptionItem.objects.create(prescription=instance, **item_data)

        return instance

class ExaminationNestedSerializer(serializers.ModelSerializer):
    class Meta:
        model = Examination
        fields = [
            "id",
            "notes",
            "diagnosis",
            "treatment_plan",
            "created_at",
            "updated_at",
        ]


class ClinicPatientMedicalRecordSerializer(serializers.ModelSerializer):
    examinations = serializers.SerializerMethodField()
    prescriptions = serializers.SerializerMethodField()
    last_visit = serializers.SerializerMethodField()

    class Meta:
        model = ClinicPatient
        fields = [
            "patient_id",
            "name",
            "age",
            "gender",
            "phone",
            "medical_history",
            "examinations",
            "prescriptions",
            "last_visit",
        ]

    def get_examinations(self, obj):
        exams = Examination.objects.filter(patient=obj).order_by("-created_at")
        return ExaminationNestedSerializer(exams, many=True).data

    def get_prescriptions(self, obj):
        prescriptions = Prescription.objects.filter(patient=obj).order_by("-created_at")
        return PrescriptionNestedSerializer(prescriptions, many=True).data

    def get_last_visit(self, obj):
        last_appointment = obj.appointments.order_by("-date").first()
        return last_appointment.date if last_appointment else None

class PrescriptionDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = Prescription.objects.all()
    serializer_class = PrescriptionNestedSerializer

# api/serializers.py
from rest_framework import serializers
from medical_records.models import Examination, ToothExamination

class ToothExaminationSerializer(serializers.ModelSerializer):
    class Meta:
        model = ToothExamination
        fields = "__all__"  # or list the fields you need for frontend

class ExaminationSerializer(serializers.ModelSerializer):
    teeth = ToothExaminationSerializer(many=True)

    class Meta:
        model = Examination
        fields = "__all__"

    def create(self, validated_data):
        teeth_data = validated_data.pop("teeth", [])
        examination = Examination.objects.create(**validated_data)
        for tooth in teeth_data:
            ToothExamination.objects.create(examination=examination, **tooth)
        return examination

    def update(self, instance, validated_data):
        teeth_data = validated_data.pop("teeth", [])
        # Update examination fields
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        # Update or create teeth
        for tooth_data in teeth_data:
            tooth_number = tooth_data.get("tooth_number")
            tooth_instance, created = ToothExamination.objects.update_or_create(
                examination=instance,
                tooth_number=tooth_number,
                defaults=tooth_data
            )
        return instance
