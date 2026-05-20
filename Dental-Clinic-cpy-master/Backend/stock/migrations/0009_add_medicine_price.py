from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('stock', '0008_medicine_medicinesubstitute_medicine_substitutes'),
    ]

    operations = [
        migrations.AddField(
            model_name='medicine',
            name='price',
            field=models.DecimalField(decimal_places=2, default=0.00, max_digits=10),
        ),
    ]
