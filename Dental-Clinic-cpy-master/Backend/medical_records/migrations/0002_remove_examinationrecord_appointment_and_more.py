# No-op migration: the schema changes originally here were folded into
# 0001_initial to fix a "no such table: medical_records_examinationrecord"
# error caused by the table never being created in the database.
# This file is kept so the rest of the migration chain (0003+) is undisturbed.

from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0011_delete_prescriptionitem'),
        ('medical_records', '0001_initial'),
    ]

    operations = [
        # intentionally empty
    ]
