from django.db import models

class StockItem(models.Model):
    CATEGORY_CHOICES = [
        ("Medications", "Medications"),
        ("Supplies", "Supplies"),
        ("Equipment", "Equipment"),
        ("Vaccines", "Vaccines"),
        ("Others", "Others"),
        ("Consumables", "Consumables"),
        ("Personal Protective Equipment", "Personal Protective Equipment"),
    ]
    name = models.CharField(max_length=255)
    category = models.CharField(max_length=100, choices=CATEGORY_CHOICES)
    unit = models.CharField(max_length=50)
    image = models.CharField(max_length=255, blank=True, null=True)
    has_expiry = models.BooleanField(default=False)

    def __str__(self):
        return self.name

class Medicine(models.Model):
    CATEGORY_CHOICES = [
        ("Antibiotic", "Antibiotic"),
        ("Analgesic", "Analgesic"),
        ("Anti-inflammatory", "Anti-inflammatory"),
        ("Antiseptic", "Antiseptic"),
        ("Vitamins", "Vitamins"),
        ("Other", "Other"),
    ]

    name = models.CharField(max_length=255)
    generic_name = models.CharField(max_length=255)
    dosage = models.CharField(max_length=100)
    category = models.CharField(max_length=100, choices=CATEGORY_CHOICES)
    stock_quantity = models.PositiveIntegerField(default=0)
    low_stock_threshold = models.PositiveIntegerField(default=5)
    substitutes = models.ManyToManyField(
        'self',
        through='MedicineSubstitute',
        symmetrical=False,
        related_name='substitute_for',
        blank=True,
    )

    class Meta:
        ordering = ['name']

    def __str__(self):
        return self.name

    @property
    def stock_status(self):
        if self.stock_quantity == 0:
            return 'out_of_stock'
        if self.stock_quantity <= self.low_stock_threshold:
            return 'low_stock'
        return 'available'

    @property
    def substitution_alert(self):
        if self.stock_quantity == 0:
            return 'Selected medicine is out of stock.'
        if self.stock_quantity <= self.low_stock_threshold:
            return 'Selected medicine stock is low.'
        return ''

    def available_substitutes(self):
        return self.substitutes.filter(
            stock_quantity__gt=0
        ).filter(
            models.Q(generic_name=self.generic_name) | models.Q(category=self.category)
        )

class MedicineSubstitute(models.Model):
    medicine = models.ForeignKey(
        Medicine,
        on_delete=models.CASCADE,
        related_name='medicine_substitute_relations'
    )
    substitute_medicine = models.ForeignKey(
        Medicine,
        on_delete=models.CASCADE,
        related_name='substitute_medicine_relations'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('medicine', 'substitute_medicine')

    def __str__(self):
        return f"{self.medicine.name} → {self.substitute_medicine.name}"

class StockEntry(models.Model):
    item = models.ForeignKey(StockItem, on_delete=models.CASCADE)
    quantity = models.PositiveIntegerField(default=0)
    low_stock_threshold = models.PositiveIntegerField(default=10)
    expiry_date = models.DateField(null=True, blank=True)
    supplier = models.CharField(max_length=255, blank=True)
    price = models.DecimalField(max_digits=10, decimal_places=2, default=0.00, help_text="Price per unit")
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.item.name} - {self.quantity} {self.item.unit}"

