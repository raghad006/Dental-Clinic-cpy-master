from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('stock', '0006_alter_stockitem_category'),
    ]

    operations = [
        migrations.AddField(
            model_name='stockentry',
            name='price',
            field=models.DecimalField(
                max_digits=10,
                decimal_places=2,
                default=0.00,
                help_text='Price per unit',
            ),
        ),
    ]
