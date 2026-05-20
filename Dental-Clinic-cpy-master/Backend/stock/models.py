from django.db import models
from django.db.models import Q


class Medicine(models.Model):
    CATEGORY_CHOICES = [
        ("Antibiotic",        "Antibiotic"),
        ("Analgesic",         "Analgesic"),
        ("Anti-inflammatory", "Anti-inflammatory"),
        ("Antiseptic",        "Antiseptic"),
        ("Antifungal",        "Antifungal"),
        ("Vitamins",          "Vitamins"),
        ("Other",             "Other"),
    ]

    name             = models.CharField(max_length=255)
    generic_name     = models.CharField(max_length=255)
    dosage           = models.CharField(max_length=100)          # e.g. "500mg"
    category         = models.CharField(max_length=100, choices=CATEGORY_CHOICES)
    stock_quantity   = models.PositiveIntegerField(default=0)
    price            = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    low_stock_threshold = models.PositiveIntegerField(default=5)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return f"{self.name} {self.dosage}"

    # ── Stock helpers ──────────────────────────────────────────────────────

    @property
    def stock_status(self):
        if self.stock_quantity == 0:
            return 'out_of_stock'
        if self.stock_quantity <= self.low_stock_threshold:
            return 'low_stock'
        return 'available'

    @property
    def is_available(self):
        return self.stock_quantity > 0

    # ── Substitution algorithm ─────────────────────────────────────────────

    def get_substitutes(self):
        """
        Return available substitutes ordered by relevance.

        Priority:
          1. Same generic_name  (exact therapeutic equivalent)
          2. Same category      (fallback — same drug class)

        Within each group, sort by:
          - highest stock first
          - closest dosage match (numeric mg value)
        """
        own_mg = _parse_mg(self.dosage)

        # Step 1 — exact generic match
        exact = list(
            Medicine.objects.filter(
                generic_name=self.generic_name,
                stock_quantity__gt=0,
            ).exclude(pk=self.pk)
        )

        # Step 2 — category fallback (exclude already found)
        exact_ids = {m.pk for m in exact}
        fallback = list(
            Medicine.objects.filter(
                category=self.category,
                stock_quantity__gt=0,
            ).exclude(pk=self.pk).exclude(pk__in=exact_ids)
        )

        def sort_key(m):
            mg_diff = abs(_parse_mg(m.dosage) - own_mg) if own_mg else 9999
            return (-m.stock_quantity, mg_diff)

        exact.sort(key=sort_key)
        fallback.sort(key=sort_key)

        return exact + fallback


def _parse_mg(dosage_str: str) -> float:
    """Extract numeric mg value from a dosage string like '500mg' → 500.0"""
    import re
    m = re.search(r'(\d+(?:\.\d+)?)', dosage_str or '')
    return float(m.group(1)) if m else 0.0


class InventoryTransaction(models.Model):
    """Audit log — every stock change goes through here."""
    REASON_CHOICES = [
        ('dispense', 'Dispensed to patient'),
        ('restock',  'Restocked'),
        ('adjust',   'Manual adjustment'),
        ('expired',  'Expired / disposed'),
    ]

    medicine     = models.ForeignKey(Medicine, on_delete=models.CASCADE,
                                     related_name='transactions')
    change_amount = models.IntegerField()          # positive = add, negative = deduct
    reason       = models.CharField(max_length=20, choices=REASON_CHOICES)
    reference_id = models.CharField(max_length=100, blank=True,
                                    help_text="e.g. prescription ID")
    timestamp    = models.DateTimeField(auto_now_add=True)
    note         = models.TextField(blank=True)

    class Meta:
        ordering = ['-timestamp']

    def __str__(self):
        sign = '+' if self.change_amount >= 0 else ''
        return f"{self.medicine.name} {sign}{self.change_amount} ({self.reason})"


# ── Legacy models kept for backward compatibility ──────────────────────────

class StockItem(models.Model):
    CATEGORY_CHOICES = [
        ("Medications", "Medications"),
        ("Supplies",    "Supplies"),
        ("Equipment",   "Equipment"),
        ("Vaccines",    "Vaccines"),
        ("Others",      "Others"),
        ("Consumables", "Consumables"),
        ("Personal Protective Equipment", "Personal Protective Equipment"),
    ]
    name       = models.CharField(max_length=255)
    category   = models.CharField(max_length=100, choices=CATEGORY_CHOICES)
    unit       = models.CharField(max_length=50)
    image      = models.CharField(max_length=255, blank=True, null=True)
    has_expiry = models.BooleanField(default=False)

    def __str__(self):
        return self.name


class StockEntry(models.Model):
    item                = models.ForeignKey(StockItem, on_delete=models.CASCADE)
    quantity            = models.PositiveIntegerField(default=0)
    low_stock_threshold = models.PositiveIntegerField(default=10)
    expiry_date         = models.DateField(null=True, blank=True)
    supplier            = models.CharField(max_length=255, blank=True)
    price               = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    created_at          = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.item.name} - {self.quantity} {self.item.unit}"


class MedicineSubstitute(models.Model):
    medicine           = models.ForeignKey(Medicine, on_delete=models.CASCADE,
                                           related_name='medicine_substitute_relations')
    substitute_medicine = models.ForeignKey(Medicine, on_delete=models.CASCADE,
                                            related_name='substitute_medicine_relations')
    created_at         = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('medicine', 'substitute_medicine')

    def __str__(self):
        return f"{self.medicine.name} → {self.substitute_medicine.name}"
