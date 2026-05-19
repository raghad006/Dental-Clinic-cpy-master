from rest_framework import viewsets, status
from rest_framework.response import Response
from .models import Examination
from .serializers import ExaminationSerializer

class ExaminationViewSet(viewsets.ModelViewSet):
    queryset = Examination.objects.all().prefetch_related('teeth')
    serializer_class = ExaminationSerializer

    def get_queryset(self):
        """
        Optionally filters the examinations by patient or appointment 
        via URL parameters: /api/examinations/?patient_id=1
        """
        queryset = self.queryset
        patient_id = self.request.query_params.get('patient_id')
        appointment_id = self.request.query_params.get('appointment_id')

        if patient_id:
            queryset = queryset.filter(patient_id=patient_id)
        if appointment_id:
            queryset = queryset.filter(appointment_id=appointment_id)
            
        return queryset

    def create(self, request, *args, **kwargs):
        """
        Custom create to handle the case where an examination 
        already exists for an appointment.
        """
        appointment_id = request.data.get('appointment')
        if Examination.objects.filter(appointment_id=appointment_id).exists():
            return Response(
                {"error": "An examination already exists for this appointment. Use PUT to update."},
                status=status.HTTP_400_BAD_REQUEST
            )
        return super().create(request, *args, **kwargs)