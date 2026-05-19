from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('medical_records', '0010_prescription_approval_workflow'),
    ]

    operations = [
        migrations.AddField(
            model_name='prescription',
            name='delivery_address',
            field=models.CharField(blank=True, max_length=500, null=True),
        ),
    ]
