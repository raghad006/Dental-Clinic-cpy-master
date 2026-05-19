// pages/Suppliers.jsx
import React, { useState } from 'react';
import { 
  Truck, 
  Search, 
  Filter, 
  Plus, 
  Phone, 
  Mail, 
  MapPin, 
  Package,
  Star,
  Edit,
  Trash2,
  Eye,
  ShoppingCart
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useInventory } from '../contexts/InventoryContext';
import { useSuppliers } from '../contexts/SuppliersContext';

function Suppliers() {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [bulkModal, setBulkModal] = useState(false);
  const [selectedSuppliers, setSelectedSuppliers] = useState([]);
  const [bulkItems, setBulkItems] = useState([{ supplierId: '', medicineId: '', quantity: 1 }]);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const [bulkError, setBulkError] = useState('');

  const { addStock, inventory } = useInventory();
  const { suppliers, loading, error, restockFromSupplier } = useSuppliers();

  const handleAddSupplier = () => {
    navigate('/suppliers/connect');
  };

  const handleBulkOrder = () => {
    setBulkItems([{ supplierId: '', medicineId: '', quantity: 1 }]);
    setBulkError('');
    setBulkModal(true);
  };

  const handleBulkItemChange = (index, field, value) => {
    const updated = [...bulkItems];
    updated[index][field] = value;
    setBulkItems(updated);
  };

  const handleBulkSubmit = async () => {
    setBulkError('');
    if (bulkItems.some(i => !i.supplierId || !i.medicineId || i.quantity < 1)) {
      return setBulkError('Please fill in all fields for each item.');
    }
    try {
      setBulkSubmitting(true);
      for (const item of bulkItems) {
        const med = inventory.find(m => m.id === item.medicineId);
        const batchId = `BULK-${item.supplierId}-${Date.now()}`;
        const expiryDate = med?.expiryDate || new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toISOString().split('T')[0];
        await addStock(item.medicineId, Number(item.quantity), batchId, expiryDate);
        const supplier = suppliers.find(s => s.id === item.supplierId);
        if (supplier) {
          await restockFromSupplier(item.supplierId, item.medicineId, Number(item.quantity), { id: batchId, expiryDate }, { addStock, checkStock: () => true });
        }
      }
      setBulkModal(false);
    } catch (err) {
      setBulkError(err.message || 'Failed to process bulk order.');
    } finally {
      setBulkSubmitting(false);
    }
  };

  // Function to handle more filters
  const handleMoreFilters = () => {
    alert('More Filters functionality - This would open an advanced filters modal');
  };

  // Function to handle editing a supplier
  const handleEditSupplier = (supplierId) => {
    alert(`Edit Supplier ${supplierId} - This would open an edit modal`);
  };

  // Function to handle deleting a supplier
  const handleDeleteSupplier = (supplierId) => {
    if (window.confirm('Are you sure you want to delete this supplier?')) {
      alert(`Supplier ${supplierId} deleted`);
    }
  };

  const handleStartBulkOrder = () => {
    // Pre-populate bulk items from checked suppliers
    const preSelected = selectedSuppliers.length > 0
      ? selectedSuppliers.map(id => ({ supplierId: id, medicineId: '', quantity: 1 }))
      : [{ supplierId: '', medicineId: '', quantity: 1 }];
    setBulkItems(preSelected);
    setBulkError('');
    setBulkModal(true);
  };

  const toggleSupplierCheck = (id) => {
    setSelectedSuppliers(prev =>
      prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]
    );
  };

  const allCategories = ['all', ...new Set(suppliers.flatMap(s => s.categories))];

  const filteredSuppliers = suppliers.filter(supplier => 
    (categoryFilter === 'all' || supplier.categories.includes(categoryFilter)) &&
    (supplier.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
     supplier.contact.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  // Loading state
  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading suppliers...</p>
        </div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-4">
        <div className="flex">
          <div className="ml-3">
            <h3 className="text-sm font-medium text-red-800">Error loading suppliers</h3>
            <div className="mt-2 text-sm text-red-700">{error}</div>
            <div className="mt-4">
              <button
                onClick={() => window.location.reload()}
                className="bg-red-100 hover:bg-red-200 text-red-800 px-3 py-2 rounded-md text-sm font-medium"
              >
                Retry
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
  const handleRestock = async (supplierId, productId, quantity, batchNumber, expiryDate) => {
  try {
    await restockFromSupplier(supplierId, productId, quantity, batchNumber, expiryDate);
    alert('Stock updated successfully');
  } catch (error) {
    console.error(error);
    alert('Failed to restock');
  }
};
  return (
    <div>
      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-xl text-gray-900">Supplier Management</h2>
          <p className="text-sm text-gray-500 mt-1">Manage your pharmaceutical suppliers and orders</p>
        </div>
        <div className="flex gap-2">
          <button 
            onClick={handleAddSupplier}
            className="px-4 py-2 bg-blue-500 text-white rounded-md flex items-center gap-2 text-sm hover:bg-blue-600"
          >
            <Plus size={16} />
            Add New Supplier
          </button>
          <button 
            onClick={handleBulkOrder}
            className="px-4 py-2 bg-green-500 text-white rounded-md flex items-center gap-2 text-sm hover:bg-green-600"
          >
            <ShoppingCart size={16} />
            Bulk Order
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        <div className="p-4 bg-blue-50 rounded-lg">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-blue-600 mb-1">Total Suppliers</p>
              <p className="text-2xl font-semibold text-blue-700">{suppliers.length}</p>
            </div>
            <Truck size={24} className="text-blue-500" />
          </div>
          <p className="text-xs text-blue-500 mt-2">{suppliers.filter(s => s.status === 'Active').length} Active</p>
        </div>

        <div className="p-4 bg-green-50 rounded-lg">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-green-600 mb-1">Active Suppliers</p>
              <p className="text-2xl font-semibold text-green-700">{suppliers.filter(s => s.status === 'Active').length}</p>
            </div>
            <Star size={24} className="text-green-500" />
          </div>
          <p className="text-xs text-green-500 mt-2">Avg Rating: 4.5/5</p>
        </div>

        <div className="p-4 bg-purple-50 rounded-lg">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-purple-600 mb-1">Total Orders</p>
              <p className="text-2xl font-semibold text-purple-700">556</p>
            </div>
            <Package size={24} className="text-purple-500" />
          </div>
          <p className="text-xs text-purple-500 mt-2">Last 30 days</p>
        </div>

        <div className="p-4 bg-orange-50 rounded-lg">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-orange-600 mb-1">Pending Orders</p>
              <p className="text-2xl font-semibold text-orange-700">8</p>
            </div>
            <ShoppingCart size={24} className="text-orange-500" />
          </div>
          <p className="text-xs text-orange-500 mt-2">Need attention</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-3 mb-6">
        <div className="flex-1 relative">
          <Search size={20} className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
          <input 
            type="text" 
            placeholder="Search by supplier name or contact person..."
            className="w-full py-2.5 pl-10 pr-4 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <select 
          className="px-3 py-2.5 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-500"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          <option value="all">All Categories</option>
          {allCategories.filter(c => c !== 'all').map(cat => (
            <option key={cat} value={cat}>{cat}</option>
          ))}
        </select>

        <select className="px-3 py-2.5 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-500">
          <option>All Status</option>
          <option>Active</option>
          <option>Inactive</option>
        </select>

        <button 
          onClick={handleMoreFilters}
          className="px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-lg flex items-center gap-1.5 text-sm hover:bg-gray-100"
        >
          <Filter size={18} />
          More Filters
        </button>
      </div>

      {/* Suppliers Grid */}
      <div className="grid grid-cols-2 gap-4">
        {filteredSuppliers.map((supplier) => (
          <div key={supplier.id} className="border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow">
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                  <Truck size={20} className="text-blue-600" />
                </div>
                <div>
                  <h3 className="font-medium text-gray-900">{supplier.name}</h3>
                  <p className="text-xs text-gray-500">Contact: {supplier.contact}</p>
                </div>
              </div>
              <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                supplier.status === 'Active' ? 'bg-green-100 text-green-600' : 'bg-gray-100 text-gray-600'
              }`}>
                {supplier.status}
              </span>
            </div>

            <div className="space-y-2 mb-3">
              <div className="flex items-center gap-2 text-sm text-gray-600">
                <Phone size={14} className="text-gray-400" />
                {supplier.phone}
              </div>
              <div className="flex items-center gap-2 text-sm text-gray-600">
                <Mail size={14} className="text-gray-400" />
                {supplier.email}
              </div>
              <div className="flex items-center gap-2 text-sm text-gray-600">
                <MapPin size={14} className="text-gray-400" />
                {supplier.address}
              </div>
            </div>

            <div className="flex flex-wrap gap-1 mb-3">
              {supplier.categories.map((cat, idx) => (
                <span key={idx} className="px-2 py-0.5 bg-blue-50 text-blue-600 rounded text-xs">
                  {cat}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-xs border-t border-gray-100 pt-3">
              <div>
                <div className="text-gray-500">Rating</div>
                <div className="font-medium text-yellow-600">★ {supplier.rating}</div>
              </div>
              <div>
                <div className="text-gray-500">Orders</div>
                <div className="font-medium text-gray-900">{supplier.totalOrders}</div>
              </div>
              <div>
                <div className="text-gray-500">Min Order</div>
                <div className="font-medium text-gray-900">{supplier.minOrder} EGP</div>
              </div>
            </div>

            <div className="flex gap-2 mt-3 pt-3 border-t border-gray-100">
              <Link to={`/suppliers/${supplier.id}`}>
                <button className="flex-1 px-3 py-1.5 bg-blue-50 text-blue-600 rounded-md text-xs font-medium hover:bg-blue-100 flex items-center justify-center gap-1">
                  View
                </button>
              </Link>
              <button
                onClick={() => handleRestock(supplier.id, 1, 50, `BATCH-${supplier.id}-${Date.now()}`, '2025-12-31')}
                className="flex-1 px-3 py-1.5 bg-green-50 text-green-600 rounded-md text-xs font-medium hover:bg-green-100 flex items-center justify-center gap-1"
              >
                <ShoppingCart size={14} />
                Restock
              </button>
              <button 
                onClick={() => handleEditSupplier(supplier.id)}
                className="px-3 py-1.5 bg-gray-50 text-gray-600 rounded-md text-xs font-medium hover:bg-gray-100"
              >
                <Edit size={14} />
              </button>
              <button 
                onClick={() => handleDeleteSupplier(supplier.id)}
                className="px-3 py-1.5 bg-red-50 text-red-600 rounded-md text-xs font-medium hover:bg-red-100"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Quick Order Section */}
      <div className="mt-6 p-4 bg-gradient-to-r from-blue-50 to-purple-50 rounded-lg">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="font-medium text-gray-900 mb-1">Quick Bulk Order</h4>
            <p className="text-sm text-gray-600">Create a bulk order from multiple suppliers</p>
          </div>
          <button 
            onClick={handleStartBulkOrder}
            className="px-4 py-2 bg-blue-500 text-white rounded-md text-sm hover:bg-blue-600"
          >
            Start Bulk Order
          </button>
        </div>
        
        <div className="grid grid-cols-4 gap-3 mt-4">
          {suppliers.slice(0, 4).map(supplier => (
            <div key={supplier.id} className="bg-white p-2 rounded-lg flex items-center gap-2">
              <input
                type="checkbox"
                checked={selectedSuppliers.includes(supplier.id)}
                onChange={() => toggleSupplierCheck(supplier.id)}
                className="rounded border-gray-300 text-blue-500"
              />
              <span className="text-sm font-medium">{supplier.name}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Bulk Order Modal */}
      {bulkModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between p-5 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <ShoppingCart size={20} className="text-blue-600" />
                <h3 className="font-semibold text-gray-900">Bulk Restock Order</h3>
              </div>
              <button onClick={() => setBulkModal(false)} className="text-gray-400 hover:text-gray-600 text-xl leading-none">&times;</button>
            </div>

            <div className="overflow-y-auto p-5 space-y-3">
              {bulkItems.map((item, index) => (
                <div key={index} className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-4">
                    <select
                      value={item.supplierId}
                      onChange={e => handleBulkItemChange(index, 'supplierId', e.target.value)}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-500"
                    >
                      <option value="">Select supplier</option>
                      {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                  <div className="col-span-5">
                    <select
                      value={item.medicineId}
                      onChange={e => handleBulkItemChange(index, 'medicineId', e.target.value)}
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-500"
                    >
                      <option value="">Select medicine</option>
                      {inventory.map(m => <option key={m.id} value={m.id}>{m.name} {m.strength} ({m.stock} in stock)</option>)}
                    </select>
                  </div>
                  <div className="col-span-2">
                    <input
                      type="number"
                      min="1"
                      value={item.quantity}
                      onChange={e => handleBulkItemChange(index, 'quantity', e.target.value)}
                      placeholder="Qty"
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div className="col-span-1 flex justify-end">
                    {bulkItems.length > 1 && (
                      <button onClick={() => setBulkItems(bulkItems.filter((_, i) => i !== index))} className="text-red-400 hover:text-red-600">
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </div>
              ))}

              <button
                onClick={() => setBulkItems([...bulkItems, { supplierId: '', medicineId: '', quantity: 1 }])}
                className="flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-700 mt-1"
              >
                <Plus size={16} /> Add Item
              </button>
            </div>

            {bulkError && (
              <p className="mx-5 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2">{bulkError}</p>
            )}

            <div className="p-5 border-t border-gray-100 flex gap-3 justify-end">
              <button onClick={() => setBulkModal(false)} className="px-5 py-2 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50">
                Cancel
              </button>
              <button
                onClick={handleBulkSubmit}
                disabled={bulkSubmitting}
                className="px-5 py-2 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 disabled:opacity-60"
              >
                {bulkSubmitting ? 'Processing...' : 'Submit Bulk Order'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Suppliers;