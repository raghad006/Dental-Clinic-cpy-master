import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('medical_records', '0011_prescription_delivery_address'),
        ('stock', '0008_medicine_medicinesubstitute_medicine_substitutes'),
    ]

    operations = [
        migrations.AddField(
            model_name='prescriptionitem',
            name='substitute_medicine',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='prescribed_as_substitute',
                to='stock.medicine',
            ),
        ),
        migrations.AddField(
            model_name='prescriptionitem',
            name='substitute_notes',
            field=models.CharField(blank=True, max_length=255, null=True),
        ),
        migrations.AddField(
            model_name='prescriptionitem',
            name='substitute_status',
            field=models.CharField(
                choices=[
                    ('none', 'No Substitution'),
                    ('requested', 'Substitution Requested'),
                    ('approved', 'Substitution Approved'),
                    ('rejected', 'Substitution Rejected'),
                ],
                default='none',
                max_length=20,
            ),
        ),
    ]
