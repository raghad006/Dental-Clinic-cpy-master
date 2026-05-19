import uuid
from django.db import migrations, models


def populate_approval_tokens(apps, schema_editor):
    """Give every existing prescription its own unique UUID."""
    Prescription = apps.get_model('medical_records', 'Prescription')
    for prescription in Prescription.objects.all():
        prescription.approval_token = uuid.uuid4()
        prescription.save(update_fields=['approval_token'])


class Migration(migrations.Migration):

    dependencies = [
        ('medical_records', '0009_prescription_pharmacy_response_and_more'),
    ]

    operations = [
        # 1. Add the column WITHOUT unique=True so SQLite can insert a default
        migrations.AddField(
            model_name='prescription',
            name='approval_token',
            field=models.UUIDField(default=uuid.uuid4, editable=False),
        ),
        # 2. Fill each existing row with its own UUID
        migrations.RunPython(populate_approval_tokens, migrations.RunPython.noop),
        # 3. Now it is safe to add the unique constraint
        migrations.AlterField(
            model_name='prescription',
            name='approval_token',
            field=models.UUIDField(default=uuid.uuid4, editable=False, unique=True),
        ),
        migrations.AddField(
            model_name='prescription',
            name='approval_status',
            field=models.CharField(
                choices=[
                    ('pending', 'Pending Patient Approval'),
                    ('approved', 'Approved by Patient'),
                    ('rejected', 'Rejected by Patient'),
                ],
                default='pending',
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name='prescription',
            name='approved_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='prescription',
            name='selected_pharmacy',
            field=models.CharField(blank=True, max_length=255, null=True),
        ),
        migrations.AddField(
            model_name='prescription',
            name='whatsapp_sent',
            field=models.BooleanField(default=False),
        ),
    ]
