# medical_record/serializers.py
from rest_framework import serializers
from .models import Examination, ToothExamination

class ToothExaminationSerializer(serializers.ModelSerializer):
    class Meta:
        model = ToothExamination
        fields = '__all__'
        extra_kwargs = {'examination': {'required': False}} # We link it manually

class ExaminationSerializer(serializers.ModelSerializer):
    teeth = ToothExaminationSerializer(many=True)

    class Meta:
        model = Examination
        fields = '__all__'

    def create(self, validated_data):
        teeth_data = validated_data.pop('teeth')
        examination = Examination.objects.create(**validated_data)
        
        # Batch create all teeth
        tooth_objects = [
            ToothExamination(examination=examination, **tooth)
            for tooth in teeth_data
        ]
        ToothExamination.objects.bulk_create(tooth_objects)
        return examination

    def update(self, instance, validated_data):
        teeth_data = validated_data.pop('teeth', None)
        
        # Update main exam fields
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        # Update each tooth individually based on tooth_number
        if teeth_data:
            for tooth_item in teeth_data:
                tooth_num = tooth_item.get('tooth_number')
                ToothExamination.objects.update_or_create(
                    examination=instance,
                    tooth_number=tooth_num,
                    defaults=tooth_item
                )
        return instance