"""
Inventory validation service — fixed substitution mappings + inventory checks.

Substitution logic:
  1. Look up the medicine in SUBSTITUTIONS map.
  2. For each candidate, check StockItem/StockEntry: quantity > 0, not expired.
  3. Return only in-stock, non-expired candidates.

Status levels:
  available     — quantity > threshold
  low_stock     — 0 < quantity <= threshold
  out_of_stock  — quantity == 0
  not_in_stock  — not found in stock database at all
"""
from datetime import date as _date

# Fixed substitution map — key is the medicine name (case-insensitive match)
SUBSTITUTIONS = {
    "Amoxicillin":  ["Cefalexin", "Keflex"],
    "Ibuprofen":    ["Advil"],
    "Paracetamol":  ["Panadol"],
    "Cetirizine":   ["Loratadine", "Fexofenadine", "Levocetirizine"],
}


def _get_snomed_map():
    """Import the canonical SNOMED map from services.py (used for SNOMED codes only)."""
    from medical_records.services import SNOMED_MAP
    return SNOMED_MAP


def _snomed_code_for(medicine_name: str) -> str | None:
    """Return the SNOMED CT code for a medicine name, or None if unknown."""
    snomed_map = _get_snomed_map()
    name_lower = medicine_name.lower().strip()
    for key, code in snomed_map.items():
        if key.lower() == name_lower:
            return code
    for key, code in snomed_map.items():
        if key.lower() in name_lower or name_lower in key.lower():
            return code
    return None


def _lookup_stock(medicine_name: str) -> dict:
    """
    Look up a medicine in the clinic stock database.
    Returns: { found, quantity, threshold, price, unit, item_name, expiry_date }
    """
    from stock.models import StockItem, StockEntry
    try:
        item = StockItem.objects.filter(
            name__icontains=medicine_name,
            category="Medications",
        ).first()
        if not item:
            return {"found": False}
        entry = StockEntry.objects.filter(item=item).order_by("-created_at").first()
        if not entry:
            return {
                "found": True, "quantity": 0, "threshold": 10,
                "price": 0.0, "unit": item.unit, "item_name": item.name,
                "expiry_date": None,
            }
        return {
            "found":       True,
            "quantity":    entry.quantity,
            "threshold":   entry.low_stock_threshold or 10,
            "price":       float(entry.price) if entry.price else 0.0,
            "unit":        item.unit,
            "item_name":   item.name,
            "expiry_date": entry.expiry_date,
        }
    except Exception:
        return {"found": False}


def _is_expired(expiry_date) -> bool:
    """Return True if expiry_date is in the past."""
    if not expiry_date:
        return False
    today = _date.today()
    if hasattr(expiry_date, 'date'):
        expiry_date = expiry_date.date()
    return expiry_date < today


def _get_substitutes_for(medicine_name: str) -> list[dict]:
    """
    Return in-stock, non-expired substitutes for a medicine using the fixed map.
    Each result: { name, stock, unit, price, snomed_code }
    """
    name_lower = medicine_name.lower().strip()
    candidates = []
    for key, subs in SUBSTITUTIONS.items():
        if key.lower() == name_lower:
            candidates = subs
            break

    results = []
    seen = set()
    for candidate in candidates:
        stock = _lookup_stock(candidate)
        if not stock["found"]:
            continue
        if stock["quantity"] <= 0:
            continue
        if _is_expired(stock.get("expiry_date")):
            continue
        item_key = stock.get("item_name", candidate).lower()
        if item_key in seen:
            continue
        seen.add(item_key)
        results.append({
            "name":        stock.get("item_name", candidate),
            "stock":       stock["quantity"],
            "unit":        stock["unit"],
            "price":       stock["price"],
            "snomed_code": _snomed_code_for(candidate),
        })
    return results


# Keep _find_snomed_alternatives as a thin wrapper for backward compat
def _find_snomed_alternatives(snomed_code: str, original_name: str) -> list[dict]:
    """Backward-compat: returns substitutes using the fixed map."""
    return _get_substitutes_for(original_name)


def check_prescription_inventory(items: list[dict]) -> dict:
    """
    Check inventory for a list of prescription items.

    Returns:
        {
            "results":    [ { medicine, status, stock, threshold, price, unit, substitutes } ],
            "warnings":   [ ...items needing attention ],
            "total_cost": float,
            "unavailable": [str],
        }
    """
    results     = []
    warnings    = []
    total_cost  = 0.0
    unavailable = []

    for item in items:
        medicine_name = item.get("medicine", "").strip()
        if not medicine_name:
            continue

        snomed_code = _snomed_code_for(medicine_name)
        stock       = _lookup_stock(medicine_name)

        if not stock["found"]:
            substitutes = _get_substitutes_for(medicine_name)
            entry = {
                "medicine":    medicine_name,
                "snomed_code": snomed_code,
                "status":      "not_in_stock",
                "stock":       None,
                "threshold":   None,
                "price":       0.0,
                "unit":        "",
                "substitutes": substitutes,
            }
            results.append(entry)
            warnings.append(entry)
            unavailable.append(medicine_name)
            continue

        qty       = stock["quantity"]
        threshold = stock["threshold"]
        price     = stock["price"]
        expired   = _is_expired(stock.get("expiry_date"))

        if expired or qty == 0:
            status = "out_of_stock"
        elif qty <= threshold:
            status = "low_stock"
        else:
            status = "available"

        substitutes = []
        if status in ("out_of_stock", "not_in_stock"):
            substitutes = _get_substitutes_for(medicine_name)

        if status in ("available", "low_stock") and price > 0:
            total_cost += price

        entry = {
            "medicine":    medicine_name,
            "snomed_code": snomed_code,
            "status":      status,
            "stock":       qty,
            "threshold":   threshold,
            "price":       price,
            "unit":        stock.get("unit", ""),
            "substitutes": substitutes,
        }
        results.append(entry)
        if status != "available":
            warnings.append(entry)

    return {
        "results":     results,
        "warnings":    warnings,
        "total_cost":  round(total_cost, 2),
        "unavailable": unavailable,
    }

