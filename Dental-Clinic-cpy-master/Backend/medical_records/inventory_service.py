"""
Inventory validation service — SNOMED CT-based alternative suggestions.

Rules:
- Expired stock (expiry_date < today) is EXCLUDED from all lookups.
- If all entries for a medicine are expired → treated as out_of_stock.
- Alternatives are found via SNOMED CT code grouping (same active ingredient).
- Total cost = sum of unit prices for available/low-stock items.

Status levels:
  available     — valid (non-expired) quantity > threshold
  low_stock     — 0 < valid quantity <= threshold
  out_of_stock  — valid quantity == 0 (all expired or zero)
  not_in_stock  — not found in stock database at all
"""

from datetime import date as _date


def _get_snomed_map():
    """Import the canonical SNOMED map from services.py (single source of truth)."""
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


def _medicines_with_same_snomed(snomed_code: str, exclude_name: str) -> list[str]:
    """Return all medicine names sharing the same SNOMED code, excluding the original."""
    snomed_map = _get_snomed_map()
    exclude_lower = exclude_name.lower().strip()
    return [
        name for name, code in snomed_map.items()
        if code == snomed_code and name.lower() != exclude_lower
    ]


def _valid_quantity(item) -> tuple[int, float, str]:
    """
    Return (valid_quantity, unit_price, unit) for a StockItem,
    counting only non-expired entries.

    An entry is expired if:
      - item.has_expiry is True AND entry.expiry_date is set AND expiry_date < today
    """
    from stock.models import StockEntry
    today = _date.today()
    entries = StockEntry.objects.filter(item=item).order_by("-created_at")

    total_valid_qty = 0
    latest_price    = 0.0
    latest_threshold = 10

    for entry in entries:
        # Skip expired entries
        if item.has_expiry and entry.expiry_date and entry.expiry_date < today:
            continue
        total_valid_qty  += entry.quantity
        latest_price      = float(entry.price) if entry.price else 0.0
        latest_threshold  = entry.low_stock_threshold or 10

    return total_valid_qty, latest_price, latest_threshold


def _lookup_stock(medicine_name: str) -> dict:
    """
    Look up a medicine in the clinic stock database (expiry-aware).
    Returns: { found, quantity, threshold, price, unit, item_name }
    """
    from stock.models import StockItem
    try:
        item = StockItem.objects.filter(
            name__icontains=medicine_name,
            category="Medications",
        ).first()

        if not item:
            return {"found": False}

        qty, price, threshold = _valid_quantity(item)

        return {
            "found":     True,
            "quantity":  qty,
            "threshold": threshold,
            "price":     price,
            "unit":      item.unit,
            "item_name": item.name,
        }
    except Exception:
        return {"found": False}


def _find_snomed_alternatives(snomed_code: str, original_name: str) -> list[dict]:
    """
    Find in-stock (non-expired) alternatives using SNOMED CT grouping.
    Returns list of { name, snomed_code, stock, unit, price, relationship }.
    """
    candidates  = _medicines_with_same_snomed(snomed_code, original_name)
    results     = []
    seen_items  = set()

    for candidate in candidates:
        stock = _lookup_stock(candidate)
        if not stock["found"] or stock["quantity"] == 0:
            continue

        item_key = stock.get("item_name", candidate).lower()
        if item_key in seen_items:
            continue
        seen_items.add(item_key)

        results.append({
            "name":         stock.get("item_name", candidate),
            "snomed_code":  snomed_code,
            "stock":        stock["quantity"],
            "unit":         stock["unit"],
            "price":        stock["price"],
            "relationship": "same_active_ingredient",
        })

    results.sort(key=lambda x: (-int(x["price"] > 0), -x["stock"]))
    return results[:5]


def check_prescription_inventory(items: list[dict]) -> dict:
    """
    Check inventory for a list of prescription items (expiry-aware, SNOMED-based).

    Args:
        items: list of dicts with at least a 'medicine' key

    Returns:
        {
            "results":    [ { medicine, snomed_code, status, stock, threshold,
                              price, unit, alternatives, expired } ],
            "warnings":   [...],          # items needing attention
            "total_cost": float,          # sum of unit prices for available items
            "unavailable": [str],         # names with no valid stock
        }
    """
    from stock.models import StockItem, StockEntry
    today      = _date.today()
    results    = []
    warnings   = []
    total_cost = 0.0
    unavailable = []

    for item in items:
        medicine_name = item.get("medicine", "").strip()
        if not medicine_name:
            continue

        snomed_code = _snomed_code_for(medicine_name)
        stock       = _lookup_stock(medicine_name)

        # Check if medicine exists but all stock is expired
        expired_only = False
        if not stock["found"]:
            # Double-check: maybe it exists but all entries are expired
            db_item = StockItem.objects.filter(
                name__icontains=medicine_name, category="Medications"
            ).first()
            if db_item and db_item.has_expiry:
                all_entries = StockEntry.objects.filter(item=db_item)
                if all_entries.exists() and all(
                    e.expiry_date and e.expiry_date < today
                    for e in all_entries if e.expiry_date
                ):
                    expired_only = True
                    stock = {"found": True, "quantity": 0, "threshold": 10,
                             "price": 0.0, "unit": db_item.unit, "item_name": db_item.name}

        if not stock["found"]:
            alternatives = _find_snomed_alternatives(snomed_code, medicine_name) if snomed_code else []
            entry = {
                "medicine":     medicine_name,
                "snomed_code":  snomed_code,
                "status":       "not_in_stock",
                "stock":        None,
                "threshold":    None,
                "price":        0.0,
                "unit":         "",
                "alternatives": alternatives,
                "expired":      False,
            }
            results.append(entry)
            warnings.append(entry)
            unavailable.append(medicine_name)
            continue

        qty       = stock["quantity"]
        threshold = stock["threshold"]
        price     = stock["price"]

        if qty == 0:
            status = "out_of_stock"
        elif qty <= threshold:
            status = "low_stock"
        else:
            status = "available"

        alternatives = []
        if status in ("out_of_stock", "not_in_stock") and snomed_code:
            alternatives = _find_snomed_alternatives(snomed_code, medicine_name)

        if status in ("available", "low_stock") and price > 0:
            total_cost += price

        entry = {
            "medicine":     medicine_name,
            "snomed_code":  snomed_code,
            "status":       status,
            "stock":        qty,
            "threshold":    threshold,
            "price":        price,
            "unit":         stock.get("unit", ""),
            "alternatives": alternatives,
            "expired":      expired_only,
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
