"""
Firebase Pharmacy Inventory Service

Reads real-time stock from the pharmacy's Firestore 'inventory' collection
using the public REST API (no Firebase Admin SDK required).

Functions used by api/views.py:
  - check_pharmacy_inventory(items)          → PrescriptionInventoryCheckView
  - get_pharmacy_inventory_for_suggestions(q) → MedicineSuggestionsView
  - _fetch_all_inventory()                   → MedicineSubstitutesView
  - _valid_stock(item)                       → MedicineSubstitutesView
  - _find_in_inventory(name, inventory)      → MedicineSubstitutesView
"""

import requests
from datetime import date as _date

# ── Firestore REST config (same project as services.py) ───────────────────
_PROJECT_ID = "pharmacy-system-e185c"
_FIRESTORE_BASE = (
    f"https://firestore.googleapis.com/v1/projects/{_PROJECT_ID}"
    f"/databases/(default)/documents"
)
_INVENTORY_COLLECTION = "inventory"
_TIMEOUT = 10  # seconds


# ── Low-level helpers ─────────────────────────────────────────────────────

def _firestore_value_to_python(value: dict):
    """Convert a single Firestore typed value to a plain Python value."""
    if "stringValue" in value:
        return value["stringValue"]
    if "integerValue" in value:
        return int(value["integerValue"])
    if "doubleValue" in value:
        return float(value["doubleValue"])
    if "booleanValue" in value:
        return value["booleanValue"]
    if "nullValue" in value:
        return None
    if "arrayValue" in value:
        return [_firestore_value_to_python(v) for v in value["arrayValue"].get("values", [])]
    if "mapValue" in value:
        return {
            k: _firestore_value_to_python(v)
            for k, v in value["mapValue"].get("fields", {}).items()
        }
    if "timestampValue" in value:
        return value["timestampValue"]
    return None


def _doc_to_dict(document: dict) -> dict:
    """Convert a Firestore document (with 'fields') to a plain Python dict."""
    fields = document.get("fields", {})
    result = {"_id": document.get("name", "").split("/")[-1]}
    for key, typed_value in fields.items():
        result[key] = _firestore_value_to_python(typed_value)
    return result


def _fetch_all_inventory() -> list[dict]:
    """
    Fetch all documents from the pharmacy Firestore 'inventory' collection.
    Returns a list of plain dicts. Returns [] on any network/parse error.
    """
    url = f"{_FIRESTORE_BASE}/{_INVENTORY_COLLECTION}"
    try:
        response = requests.get(url, timeout=_TIMEOUT)
        if response.status_code != 200:
            return []
        data = response.json()
        documents = data.get("documents", [])
        return [_doc_to_dict(doc) for doc in documents]
    except Exception:
        return []


def _valid_stock(item: dict) -> int:
    """
    Return the valid (non-expired) quantity for a Firestore inventory item.
    Expired items have an 'expiryDate' string (YYYY-MM-DD) in the past.
    """
    expiry_str = item.get("expiryDate") or item.get("expiry_date") or ""
    if expiry_str:
        try:
            expiry = _date.fromisoformat(str(expiry_str)[:10])
            if expiry < _date.today():
                return 0
        except ValueError:
            pass
    qty = item.get("quantity") or item.get("stock") or item.get("qty") or 0
    try:
        return int(qty)
    except (TypeError, ValueError):
        return 0


def _find_in_inventory(name: str, inventory: list[dict]) -> dict | None:
    """
    Case-insensitive search for a medicine name in a pre-fetched inventory list.
    Returns the first matching item dict, or None.
    """
    name_lower = name.lower().strip()
    for item in inventory:
        item_name = (item.get("name") or item.get("medicineName") or "").lower()
        if item_name == name_lower:
            return item
    # Partial match fallback
    for item in inventory:
        item_name = (item.get("name") or item.get("medicineName") or "").lower()
        if name_lower in item_name or item_name in name_lower:
            return item
    return None


# ── Public API ────────────────────────────────────────────────────────────

def check_pharmacy_inventory(items: list[dict]) -> dict:
    """
    Check the pharmacy Firebase inventory for a list of prescription items.

    Args:
        items: list of dicts, each with at least a 'medicine' key.

    Returns:
        {
            "results":    [ { medicine, status, stock, price, unit, available } ],
            "warnings":   [ ... items that are low/out of stock ... ],
            "total_cost": float,
            "unavailable": [ medicine_name, ... ],
        }
    """
    inventory = _fetch_all_inventory()

    results = []
    warnings = []
    total_cost = 0.0
    unavailable = []

    for item in items:
        medicine_name = (item.get("medicine") or "").strip()
        if not medicine_name:
            continue

        fb_item = _find_in_inventory(medicine_name, inventory)

        if fb_item is None:
            entry = {
                "medicine":  medicine_name,
                "status":    "not_in_stock",
                "stock":     None,
                "price":     0.0,
                "unit":      "",
                "available": False,
            }
            results.append(entry)
            warnings.append(entry)
            unavailable.append(medicine_name)
            continue

        qty   = _valid_stock(fb_item)
        price = float(fb_item.get("price") or 0.0)
        unit  = fb_item.get("unit") or "units"

        if qty == 0:
            status = "out_of_stock"
        elif qty <= 5:
            status = "low_stock"
        else:
            status = "available"

        if status == "available" and price > 0:
            total_cost += price

        entry = {
            "medicine":  medicine_name,
            "status":    status,
            "stock":     qty,
            "price":     price,
            "unit":      unit,
            "available": qty > 0,
        }
        results.append(entry)
        if status != "available":
            warnings.append(entry)
        if qty == 0:
            unavailable.append(medicine_name)

    return {
        "results":     results,
        "warnings":    warnings,
        "total_cost":  round(total_cost, 2),
        "unavailable": unavailable,
    }


def get_pharmacy_inventory_for_suggestions(query: str) -> list[dict]:
    """
    Return pharmacy inventory items whose name contains `query` (case-insensitive).
    Expired items are excluded. Used for medicine autocomplete suggestions.

    Returns a list of dicts: [ { name, price, unit, stock, available } ]
    """
    if not query or len(query) < 2:
        return []

    inventory = _fetch_all_inventory()
    query_lower = query.lower().strip()
    suggestions = []

    for item in inventory:
        item_name = (item.get("name") or item.get("medicineName") or "").strip()
        if not item_name:
            continue
        if query_lower not in item_name.lower():
            continue

        qty = _valid_stock(item)
        # Skip fully expired / zero-stock items from suggestions
        if qty == 0:
            continue

        suggestions.append({
            "name":      item_name,
            "price":     float(item.get("price") or 0.0),
            "unit":      item.get("unit") or "units",
            "stock":     qty,
            "available": True,
        })

    # Sort alphabetically, cap at 20
    suggestions.sort(key=lambda x: x["name"].lower())
    return suggestions[:20]
