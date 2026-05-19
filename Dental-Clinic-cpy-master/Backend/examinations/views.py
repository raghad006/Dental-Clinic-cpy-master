from rest_framework import viewsets, status, generics
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView
from django.utils import timezone
from datetime import datetime, timedelta

from .models import DentalExamination
from .serializers import (
    DentalExaminationSerializer,
    DentalExaminationListSerializer,
    ToothDataSerializer,
    UpdateChartDataSerializer,
    StartExaminationSerializer
)


class DentalExaminationViewSet(viewsets.ModelViewSet):
    serializer_class = DentalExaminationSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        queryset = DentalExamination.objects.all()
        
        # Filter by patient ID
        patient_id = self.request.query_params.get('patient_id')
        if patient_id:
            queryset = queryset.filter(patient__patient_id=patient_id)
        
        # Filter by status
        status_filter = self.request.query_params.get('status')
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        
        # Filter by date range
        start_date = self.request.query_params.get('start_date')
        end_date = self.request.query_params.get('end_date')
        if start_date and end_date:
            queryset = queryset.filter(
                examination_date__date__gte=start_date,
                examination_date__date__lte=end_date
            )
        
        # If user is doctor, show only their examinations
        if hasattr(self.request.user, 'role') and self.request.user.role == 'doctor':
            queryset = queryset.filter(doctor=self.request.user)
        
        return queryset.order_by('-examination_date', '-created_at')
    
    def perform_create(self, serializer):
        # Automatically set the doctor if not provided and user is a doctor
        if not serializer.validated_data.get('doctor') and \
           hasattr(self.request.user, 'role') and self.request.user.role == 'doctor':
            serializer.save(doctor=self.request.user)
        else:
            serializer.save()
    
    @action(detail=False, methods=['post'])
    def start(self, request):
        """Start a new dental examination"""
        from api.models import ClinicPatient, ClinicUser
        
        serializer = StartExaminationSerializer(data=request.data)
        if serializer.is_valid():
            patient_id = serializer.validated_data['patient_id']
            title = serializer.validated_data.get('title', 'Dental Examination')
            doctor_id = serializer.validated_data.get('doctor_id')
            
            try:
                patient = ClinicPatient.objects.get(patient_id=patient_id)
            except ClinicPatient.DoesNotExist:
                return Response({
                    'error': 'Patient not found'
                }, status=status.HTTP_404_NOT_FOUND)
            
            doctor = None
            if doctor_id:
                try:
                    doctor = ClinicUser.objects.get(id=doctor_id, role='doctor')
                except ClinicUser.DoesNotExist:
                    return Response({
                        'error': 'Doctor not found'
                    }, status=status.HTTP_400_BAD_REQUEST)
            
            # Create initial examination with empty chart data
            examination = DentalExamination.objects.create(
                patient=patient,
                doctor=doctor,
                title=title,
                status='draft',
                chart_data={
                    'teeth': self._get_initial_teeth_data(),
                    'selectedTooth': 11,
                    'activeTab': 'measurements'
                },
                arch_treatments={'upper': [], 'lower': []}
            )
            
            return Response(DentalExaminationSerializer(examination).data, status=status.HTTP_201_CREATED)
        
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['post'])
    def save_chart(self, request, pk=None):
        examination = self.get_object()
        serializer = UpdateChartDataSerializer(data=request.data)

        if not serializer.is_valid():
            return Response(serializer.errors, status=400)

        examination.chart_data = {
        'teeth': serializer.validated_data['teeth_data'],
        'selectedTooth': examination.chart_data.get('selectedTooth', 11),
        'activeTab': examination.chart_data.get('activeTab', 'measurements')
    }

        examination.arch_treatments = serializer.validated_data.get('arch_treatments', {})
        examination.save()

        return Response({"message": "Saved successfully"}, status=200)

    def save_chart(self, request, pk=None):
        """Save the dental chart data"""
        examination = self.get_object()
        serializer = UpdateChartDataSerializer(data=request.data)
        
        if serializer.is_valid():
            teeth_data = serializer.validated_data['teeth_data']
            arch_treatments = serializer.validated_data.get('arch_treatments', {})
            
            # Update examination data
            examination.chart_data = {
                'teeth': teeth_data,
                'selectedTooth': examination.chart_data.get('selectedTooth', 11),
                'activeTab': examination.chart_data.get('activeTab', 'measurements')
            }
            examination.arch_treatments = arch_treatments
            examination.save()
            
            return Response({
                'message': 'Chart data saved successfully',
                'examination_id': examination.id
            })
        
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['get'])
    def tooth_data(self, request, pk=None):
        """Get data for a specific tooth"""
        examination = self.get_object()
        tooth_number = request.query_params.get('tooth_number')
        
        if not tooth_number:
            return Response({
                'error': 'tooth_number parameter is required'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            tooth_number = int(tooth_number)
            if not 1 <= tooth_number <= 32:
                raise ValueError
        except ValueError:
            return Response({
                'error': 'tooth_number must be between 1 and 32'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        tooth_data = examination.get_tooth_data(tooth_number)
        return Response({
            'tooth_number': tooth_number,
            'data': tooth_data
        })
    
    @action(detail=True, methods=['post'])
    def update_tooth(self, request, pk=None):
        """Update data for a specific tooth"""
        examination = self.get_object()
        serializer = ToothDataSerializer(data=request.data)
        
        if serializer.is_valid():
            tooth_number = str(serializer.validated_data['tooth_number'])
            tooth_data = serializer.validated_data['data']
            
            # Update the tooth data
            if not examination.chart_data:
                examination.chart_data = {'teeth': {}}
            if 'teeth' not in examination.chart_data:
                examination.chart_data['teeth'] = {}
            
            examination.chart_data['teeth'][tooth_number] = tooth_data
            examination.save()
            
            return Response({
                'message': f'Tooth {tooth_number} data updated successfully',
                'data': tooth_data
            })
        
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    
    def _get_initial_teeth_data(self):
        """Generate initial teeth data structure"""
        teeth = {}
        for i in range(1, 33):
            teeth[str(i)] = {
                'pd': [2, 2, 2],
                'bleeding': [False, False, False],
                'mobility': 0,
                'status': 'healthy',
                'procedureHistory': [],
                'timelineHistory': [],
                'selectedSurfaces': None,
                'clinicalNote': '',
                'soapNotes': None,
                'toothShade': None,
                'lastCleaned': None,
                'nextAppointment': None,
                'diagnosis': '',
                'prognosis': '',
                'treatmentPlan': '',
                'removalHistory': []
            }
        return teeth


class PatientDentalExaminationsView(generics.ListAPIView):
    """Get all dental examinations for a specific patient"""
    serializer_class = DentalExaminationListSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        patient_id = self.kwargs['patient_id']
        return DentalExamination.objects.filter(
            patient__patient_id=patient_id
        ).order_by('-examination_date')


class RecentDentalExaminationsView(generics.ListAPIView):
    """Get recent dental examinations"""
    serializer_class = DentalExaminationListSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        days = int(self.request.query_params.get('days', 7))
        cutoff_date = timezone.now() - timedelta(days=days)
        
        queryset = DentalExamination.objects.filter(
            examination_date__gte=cutoff_date
        )
        
        # If user is doctor, show only their examinations
        if hasattr(self.request.user, 'role') and self.request.user.role == 'doctor':
            queryset = queryset.filter(doctor=self.request.user)
        
        return queryset.order_by('-examination_date')


class DentalExaminationStatisticsView(APIView):
    """Get statistics for dental examinations"""
    permission_classes = [IsAuthenticated]
    
    def get(self, request):
        # Total examinations
        total = DentalExamination.objects.count()
        
        # Examinations by status
        by_status = {}
        for status_code, status_name in DentalExamination.STATUS_CHOICES:
            count = DentalExamination.objects.filter(status=status_code).count()
            by_status[status_name] = count
        
        # Recent examinations (last 30 days)
        cutoff_date = timezone.now() - timedelta(days=30)
        recent_count = DentalExamination.objects.filter(
            examination_date__gte=cutoff_date
        ).count()
        
        # Most common procedures (from completed examinations)
        completed_exams = DentalExamination.objects.filter(status='completed')
        all_procedures = []
        for exam in completed_exams:
            if exam.procedures_performed:
                all_procedures.extend(exam.procedures_performed)
        
        # Count procedures
        from collections import Counter
        procedure_counts = Counter(all_procedures)
        
        return Response({
            'total_examinations': total,
            'by_status': by_status,
            'recent_examinations': recent_count,
            'top_procedures': dict(procedure_counts.most_common(10))
        })


# FIXED: This class should be at the same indentation level as other classes
class StartExaminationAPIView(APIView):
    permission_classes = [IsAuthenticated]
    
    def post(self, request):
        from api.models import ClinicPatient, ClinicUser
        from .serializers import StartExaminationSerializer, DentalExaminationSerializer
        
        # Use the serializer for validation
        serializer = StartExaminationSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        
        patient_id = serializer.validated_data['patient_id']
        title = serializer.validated_data.get('title', 'Dental Examination')
        doctor_id = serializer.validated_data.get('doctor_id')
        
        try:
            patient = ClinicPatient.objects.get(patient_id=patient_id)
        except ClinicPatient.DoesNotExist:
            return Response({
                'error': 'Patient not found'
            }, status=status.HTTP_404_NOT_FOUND)
        
        doctor = None
        if doctor_id:
            try:
                doctor = ClinicUser.objects.get(id=doctor_id, role='doctor')
            except ClinicUser.DoesNotExist:
                return Response({
                    'error': 'Doctor not found'
                }, status=status.HTTP_400_BAD_REQUEST)
        
        # Create initial teeth data
        teeth_data = {}
        for i in range(1, 33):
            teeth_data[str(i)] = {
                'pd': [2, 2, 2],
                'bleeding': [False, False, False],
                'mobility': 0,
                'status': 'healthy',
                'procedureHistory': [],
                'timelineHistory': [],
                'selectedSurfaces': None,
                'clinicalNote': '',
                'soapNotes': None,
                'toothShade': None,
                'lastCleaned': None,
                'nextAppointment': None,
                'diagnosis': '',
                'prognosis': '',
                'treatmentPlan': '',
                'removalHistory': []
            }
        
        # Create the examination
        examination = DentalExamination.objects.create(
            patient=patient,
            doctor=doctor,
            title=title,
            status='draft',
            examination_date=timezone.now(),
            chart_data={
                'teeth': teeth_data,
                'selectedTooth': 11,
                'activeTab': 'measurements'
            },
            arch_treatments={'upper': [], 'lower': []}
        )
        
        serializer = DentalExaminationSerializer(examination)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


