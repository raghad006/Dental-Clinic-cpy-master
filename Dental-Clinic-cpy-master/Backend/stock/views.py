from rest_framework import viewsets, status
from rest_framework.viewsets import ModelViewSet
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from .models import StockItem, StockEntry, Medicine, MedicineSubstitute
from .serializers import StockItemSerializer, StockEntrySerializer, MedicineSerializer, MedicineSubstituteSerializer


class StockItemViewSet(viewsets.ModelViewSet):
    queryset           = StockItem.objects.all()
    serializer_class   = StockItemSerializer
    permission_classes = [IsAuthenticated]

    def create(self, request, *args, **kwargs):
        data = request.data
        item = StockItem.objects.create(
            name=data['name'],
            category=data['category'],
            unit=data['unit'],
            image=data.get('image', None),
            has_expiry=data.get('has_expiry', False),
        )
        StockEntry.objects.create(
            item=item,
            quantity=int(data.get('quantity', 0)),
            low_stock_threshold=int(data.get('low_stock_threshold', 10)),
            expiry_date=data.get('expiry_date'),
            supplier=data.get('supplier', ''),
            price=data.get('price', 0.00),
        )
        return Response(StockItemSerializer(item).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        item = self.get_object()
        data = request.data
        item.name      = data.get('name',      item.name)
        item.category  = data.get('category',  item.category)
        item.unit      = data.get('unit',       item.unit)
        item.image     = data.get('image',      item.image)
        item.has_expiry = data.get('has_expiry', item.has_expiry)
        item.save()

        entry = StockEntry.objects.filter(item=item).order_by('-created_at').first()
        if entry:
            entry.quantity            = data.get('quantity',            entry.quantity)
            entry.low_stock_threshold = data.get('low_stock_threshold', entry.low_stock_threshold)
            entry.expiry_date         = data.get('expiry_date',         entry.expiry_date)
            entry.supplier            = data.get('supplier',            entry.supplier)
            entry.price               = data.get('price',               entry.price)
            entry.save()

        return Response(StockItemSerializer(item).data, status=status.HTTP_200_OK)


class StockEntryViewSet(ModelViewSet):
    queryset           = StockEntry.objects.all().order_by('-created_at')
    serializer_class   = StockEntrySerializer
    permission_classes = [IsAuthenticated]


class MedicineViewSet(viewsets.ModelViewSet):
    queryset           = Medicine.objects.all()
    serializer_class   = MedicineSerializer
    permission_classes = [IsAuthenticated]

    @action(detail=True, methods=['get'], url_path='substitutes')
    def substitutes(self, request, pk=None):
        """Return available substitutes for a given medicine."""
        medicine = self.get_object()
        subs = medicine.available_substitutes()
        serializer = MedicineSerializer(subs, many=True)
        return Response(serializer.data)
