from rest_framework import serializers
from .models import StockItem, StockEntry, Medicine, MedicineSubstitute
from datetime import date, timedelta


class StockEntrySerializer(serializers.ModelSerializer):
    item_name  = serializers.CharField(source='item.name',  read_only=True)
    item_unit  = serializers.CharField(source='item.unit',  read_only=True)
    item_image = serializers.CharField(source='item.image', read_only=True)

    class Meta:
        model  = StockEntry
        fields = [
            'id', 'item', 'item_name', 'item_unit', 'item_image',
            'quantity', 'low_stock_threshold', 'expiry_date',
            'supplier', 'price', 'created_at',
        ]


class StockItemSerializer(serializers.ModelSerializer):
    quantity            = serializers.SerializerMethodField()
    low_stock_threshold = serializers.SerializerMethodField()
    latest_stock_id     = serializers.SerializerMethodField()
    expiry_date         = serializers.SerializerMethodField()
    is_expiring_soon    = serializers.SerializerMethodField()
    price               = serializers.SerializerMethodField()

    class Meta:
        model  = StockItem
        fields = [
            'id', 'name', 'category', 'unit', 'image', 'has_expiry',
            'quantity', 'low_stock_threshold', 'expiry_date',
            'is_expiring_soon', 'latest_stock_id', 'price',
        ]

    def get_latest_entry(self, obj):
        return StockEntry.objects.filter(item=obj).order_by('-created_at').first()

    def get_quantity(self, obj):
        entry = self.get_latest_entry(obj)
        return entry.quantity if entry else 0

    def get_low_stock_threshold(self, obj):
        entry = self.get_latest_entry(obj)
        return entry.low_stock_threshold if entry else None

    def get_latest_stock_id(self, obj):
        entry = self.get_latest_entry(obj)
        return entry.id if entry else None

    def get_expiry_date(self, obj):
        entry = self.get_latest_entry(obj)
        return entry.expiry_date if entry else None

    def get_is_expiring_soon(self, obj):
        entry = self.get_latest_entry(obj)
        if not entry or not entry.expiry_date:
            return False
        return entry.expiry_date <= date.today() + timedelta(days=30)

    def get_price(self, obj):
        entry = self.get_latest_entry(obj)
        return float(entry.price) if entry and entry.price else 0.0


class MedicineSerializer(serializers.ModelSerializer):
    stock_status       = serializers.ReadOnlyField()
    substitution_alert = serializers.ReadOnlyField()

    class Meta:
        model  = Medicine
        fields = [
            'id', 'name', 'generic_name', 'dosage', 'category',
            'stock_quantity', 'low_stock_threshold',
            'stock_status', 'substitution_alert',
        ]


class MedicineSubstituteSerializer(serializers.ModelSerializer):
    medicine_name            = serializers.CharField(source='medicine.name',            read_only=True)
    substitute_medicine_name = serializers.CharField(source='substitute_medicine.name', read_only=True)

    class Meta:
        model  = MedicineSubstitute
        fields = [
            'id', 'medicine', 'medicine_name',
            'substitute_medicine', 'substitute_medicine_name',
            'created_at',
        ]
