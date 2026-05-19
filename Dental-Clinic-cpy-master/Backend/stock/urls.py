from django.urls import path, include
from rest_framework.routers import SimpleRouter
from .views import StockItemViewSet, StockEntryViewSet, MedicineViewSet

router = SimpleRouter()
router.register(r'stock-items',   StockItemViewSet,  basename='stock-items')
router.register(r'stock-entries', StockEntryViewSet, basename='stock-entries')
router.register(r'medicines',     MedicineViewSet,   basename='medicines')

urlpatterns = [
    path('', include(router.urls)),
]
