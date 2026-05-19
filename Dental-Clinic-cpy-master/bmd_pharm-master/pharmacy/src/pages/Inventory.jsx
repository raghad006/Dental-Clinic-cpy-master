// pages/Inventory.jsx
import React, { useState } from 'react';
import { Search, Filter, Plus, Edit, Trash2, AlertCircle, ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useInventory } from '../contexts/InventoryContext';
import InventoryTable from '../components/InventoryTable';

function Inventory() {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState('name');
  const [disposing, setDisposing] = useState(false);
  const [reviewList, setReviewList] = useState(null);
  const [disposeConfirm, setDisposeConfirm] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const { inventory, getLowStockItems, getExpiringItems, deleteMedicine } = useInventory();

  // Function to view urgent items
  const handleViewUrgent = () => {
    const urgentItems = getExpiringItems(30);
    setReviewList(urgentItems);
  };

  // Function to dispose expired items — actually deletes from DB
  const handleDisposeNow = () => {
    const expiredItems = getExpiringItems(0).filter(i => new Date(i.expiryDate) < new Date());
    if (expiredItems.length === 0) return alert('No expired items to dispose.');
    setDisposeConfirm(true);
  };

  const confirmDispose = async () => {
    const expiredItems = getExpiringItems(0).filter(i => new Date(i.expiryDate) < new Date());
    try {
      setDisposing(true);
      setDisposeConfirm(false);
      for (const item of expiredItems) {
        await deleteMedicine(item.id);
      }
    } catch (err) {
      alert('Error disposing items: ' + err.message);
    } finally {
      setDisposing(false);
    }
  };

  const handleViewHistory = () => {
    setShowHistory(true);
  };

  // Function to review expired items
  const handleReviewExpired = () => {
    const expiredItems = getExpiringItems(0).filter(i => new Date(i.expiryDate) < new Date());
    setReviewList(expiredItems);
  };

  // Function to handle more filters
  const handleMoreFilters = () => {
    alert('More Filters functionality - This would open advanced filters');
  };

  // Function to handle pagination
  const handlePageChange = (page) => {
    alert(`Navigate to page ${page}`);
  };

  const categories = ['all', ...new Set(inventory.map(item => item.category))];

  const filteredInventory = inventory
    .filter(item => 
      (categoryFilter === 'all' || item.category === categoryFilter) &&
      (item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
       item.supplier.toLowerCase().includes(searchTerm.toLowerCase()))
    )
    .sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'stock') return a.stock - b.stock;
      if (sortBy === 'expiry') return new Date(a.expiryDate) - new Date(b.expiryDate);
      return 0;
    });

  const inventoryWithExpiry = inventory.map(item => {
    const daysLeft = Math.floor((new Date(item.expiryDate) - new Date()) / (1000 * 60 * 60 * 24));
    let status = 'safe';
    if (daysLeft < 0) status = 'expired';
    else if (daysLeft <= 30) status = 'critical';
    else if (daysLeft <= 60) status = 'warning';
    return { ...item, daysLeft, status };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 p-5 bg-white rounded-2xl border border-gray-200 shadow-sm">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Inventory Management</h2>
          <p className="text-sm text-gray-500 mt-1">Quickly see stock, expiry dates, and supplier info</p>
        </div>

        <Link 
          to="/inventory/add" 
          className="px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl flex items-center gap-2 text-sm font-semibold shadow-sm hover:from-blue-700 hover:to-indigo-700"
        >
          <Plus size={18} />
          Add New Medicine
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
        <div className="p-4 bg-white border border-slate-200 shadow-sm rounded-2xl transition hover:shadow-md">
          <div className="text-xs tracking-widest text-slate-500 uppercase font-semibold">Expiring Soon</div>
          <div className="mt-2 text-3xl font-black text-slate-900">{inventoryWithExpiry.filter(item => item.status === 'critical').length}</div>
          <p className="mt-2 text-sm text-slate-500">Items close to expiration (next 30 days)</p>
          <button 
            onClick={handleViewUrgent}
            className="mt-3 px-3 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700"
          >
            View Urgent
          </button>
        </div>

        <div className="p-4 bg-white border border-slate-200 shadow-sm rounded-2xl transition hover:shadow-md">
          <div className="text-xs tracking-widest text-slate-500 uppercase font-semibold">Expired</div>
          <div className="mt-2 text-3xl font-black text-rose-700">{inventoryWithExpiry.filter(item => item.status === 'expired').length}</div>
          <p className="mt-2 text-sm text-slate-500">Items already past expiry</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button 
              onClick={handleDisposeNow}
              disabled={disposing}
              className="flex-1 min-w-[110px] px-3 py-2 bg-rose-600 text-white text-xs font-semibold rounded-lg hover:bg-rose-700 disabled:opacity-60"
            >
              {disposing ? 'Disposing...' : 'Dispose Now'}
            </button>
            <button 
              onClick={handleViewHistory}
              className="flex-1 min-w-[110px] px-3 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50"
            >
              History
            </button>
            <button 
              onClick={handleReviewExpired}
              className="flex-1 min-w-[110px] px-3 py-2 bg-indigo-600 text-white text-xs font-semibold rounded-lg hover:bg-indigo-700"
            >
              Review Expired
            </button>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr_1fr_auto] gap-3 items-center mb-6">
        <div className="flex-1 relative">
          <Search size={20} className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
          <input 
            type="text" 
            placeholder="Search by medicine name or supplier..."
            className="w-full py-2.5 pl-10 pr-4 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-blue-500 shadow-sm"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        
        <select 
          className="px-3 py-2.5 border border-gray-200 rounded-xl text-sm bg-white focus:outline-none focus:border-blue-500 shadow-sm"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          {categories.map(cat => (
            <option key={cat} value={cat}>
              {cat === 'all' ? 'All Categories' : cat}
            </option>
          ))}
        </select>

        <select 
          className="px-3 py-2.5 border border-gray-200 rounded-xl text-sm bg-white focus:outline-none focus:border-blue-500 shadow-sm"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
        >
          <option value="name">Sort by Name</option>
          <option value="stock">Sort by Stock</option>
          <option value="expiry">Sort by Expiry</option>
        </select>

        <button 
          onClick={handleMoreFilters}
          className="px-4 py-2.5 bg-white border border-gray-200 rounded-xl flex items-center gap-1.5 text-sm text-gray-600 hover:bg-gray-50 shadow-sm"
        >
          <Filter size={18} />
          More Filters
        </button>
      </div>

      {/* Inventory Table */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <InventoryTable inventory={filteredInventory} />
      </div>

      {/* Pagination */}
      <div className="flex flex-col sm:flex-row justify-between items-center mt-4 text-sm gap-3">
        <div className="text-gray-500">Showing 1-{filteredInventory.length} of {inventory.length} items</div>
        <div className="flex flex-wrap gap-2">
          <button 
            onClick={() => handlePageChange('previous')}
            className="px-3 py-1 border border-gray-200 rounded-lg text-gray-500 hover:bg-gray-50 transition"
          >
            Previous
          </button>
          <button 
            onClick={() => handlePageChange(1)}
            className="px-3 py-1 bg-blue-500 text-white rounded-lg shadow"
          >
            1
          </button>
          <button 
            onClick={() => handlePageChange(2)}
            className="px-3 py-1 border border-gray-200 rounded-lg text-gray-500 hover:bg-gray-50 transition"
          >
            2
          </button>
          <button 
            onClick={() => handlePageChange(3)}
            className="px-3 py-1 border border-gray-200 rounded-lg text-gray-500 hover:bg-gray-50 transition"
          >
            3
          </button>
          <button 
            onClick={() => handlePageChange('next')}
            className="px-3 py-1 border border-gray-200 rounded-lg text-gray-500 hover:bg-gray-50 transition"
          >
            Next
          </button>
        </div>
      </div>
      {/* History Modal */}
      {showHistory && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
            <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center mx-auto mb-4">
              <Filter size={22} className="text-blue-600" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 text-center mb-2">Disposal History</h3>
            <p className="text-sm text-gray-500 text-center mb-6">
              Disposal history tracking will be available in a future update.
            </p>
            <button
              onClick={() => setShowHistory(false)}
              className="w-full py-2.5 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Dispose Confirmation Modal */}
      {disposeConfirm && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
            <div className="w-12 h-12 rounded-full bg-rose-100 flex items-center justify-center mx-auto mb-4">
              <Trash2 size={22} className="text-rose-600" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 text-center mb-2">Dispose Expired Items</h3>
            <p className="text-sm text-gray-500 text-center mb-6">
              This will permanently delete all expired items from your inventory. This action cannot be undone.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setDisposeConfirm(false)}
                className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={confirmDispose}
                className="flex-1 py-2.5 bg-rose-600 text-white rounded-xl text-sm font-medium hover:bg-rose-700 transition-colors"
              >
                Yes, Dispose
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Review Modal */}
      {reviewList && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between p-5 border-b border-gray-100">
              <h3 className="font-semibold text-gray-900">
                {reviewList.length} item(s) found
              </h3>
              <button onClick={() => setReviewList(null)} className="text-gray-400 hover:text-gray-600 text-xl leading-none">&times;</button>
            </div>
            <div className="overflow-y-auto p-5 space-y-2">
              {reviewList.length === 0 && <p className="text-sm text-gray-500">No items found.</p>}
              {reviewList.map(item => (
                <div key={item.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-xl text-sm">
                  <div>
                    <p className="font-medium text-gray-900">{item.name} {item.strength}</p>
                    <p className="text-xs text-gray-500">Expires: {new Date(item.expiryDate).toLocaleDateString()} · Stock: {item.stock}</p>
                  </div>
                  <span className={`px-2 py-1 rounded-full text-xs font-medium ${new Date(item.expiryDate) < new Date() ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'}`}>
                    {new Date(item.expiryDate) < new Date() ? 'Expired' : 'Expiring Soon'}
                  </span>
                </div>
              ))}
            </div>
            <div className="p-4 border-t border-gray-100">
              <button onClick={() => setReviewList(null)} className="w-full py-2 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Inventory;