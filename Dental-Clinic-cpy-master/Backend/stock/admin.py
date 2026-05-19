from django.contrib import admin
from .models import Medicine, MedicineSubstitute


@admin.register(Medicine)
class MedicineAdmin(admin.ModelAdmin):
    list_display = ('name', 'generic_name', 'dosage', 'category', 'stock_quantity', 'stock_status')
    search_fields = ('name', 'generic_name', 'category')
    list_filter = ('category', 'stock_quantity')


@admin.register(MedicineSubstitute)
class MedicineSubstituteAdmin(admin.ModelAdmin):
    list_display = ('medicine', 'substitute_medicine', 'created_at')
    search_fields = ('medicine__name', 'substitute_medicine__name')
