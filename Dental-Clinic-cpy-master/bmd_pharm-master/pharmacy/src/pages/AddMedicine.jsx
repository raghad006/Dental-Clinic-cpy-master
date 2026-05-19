// pages/AddMedicine.jsx
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Save, X, Package, Calendar, DollarSign, Hash } from 'lucide-react';
import { useInventory } from '../contexts/InventoryContext';

function AddMedicine() {
  const navigate = useNavigate();
  const { addMedicine } = useInventory();
  const [isLoading, setIsLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    strength: '',
    category: '',
    form: '',
    stock: '',
    unit: 'tablets',
    price: '',
    cost: '',
    supplier: '',
    batchNumber: '',
    expiryDate: '',
    location: '',
    reorderLevel: '20',
    requiresPrescription: false,
    notes: ''
  });

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    
    try {
      const medicineData = {
        name: formData.name,
        strength: formData.strength,
        category: formData.category,
        form: formData.form,
        stock: Number(formData.stock),
        unit: formData.unit,
        price: Number(formData.price),
        cost: formData.cost ? Number(formData.cost) : 0,
        supplier: formData.supplier,
        batch: formData.batchNumber,
        batchNumber: formData.batchNumber,
        expiryDate: formData.expiryDate,
        location: formData.location,
        reorderLevel: Number(formData.reorderLevel),
        requiresPrescription: formData.requiresPrescription,
        notes: formData.notes,
        batches: [{
          id: formData.batchNumber,
          expiryDate: formData.expiryDate,
          stock: Number(formData.stock)
        }]
      };

      await addMedicine(medicineData);
      navigate('/inventory');
    } catch (error) {
      console.error('Error saving medicine:', error);
      alert('Failed to save medicine. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-xl text-gray-900">Add New Medicine</h2>
        <button 
          onClick={() => navigate('/inventory')}
          className="px-4 py-2 bg-gray-100 text-gray-600 rounded-md flex items-center gap-1.5 text-sm hover:bg-gray-200"
        >
          <X size={18} />
          Cancel
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Basic Information */}
        <div className="bg-gray-50 p-4 rounded-lg">
          <h3 className="text-sm font-medium text-gray-700 mb-4 flex items-center gap-2">
            <Package size={16} />
            Basic Information
          </h3>
          
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-gray-600 mb-1">Medicine Name *</label>
              <input
                type="text"
                name="name"
                value={formData.name}
                onChange={handleChange}
                className="w-full p-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
                required
              />
            </div>
            
            <div>
              <label className="block text-sm text-gray-600 mb-1">Strength/Dosage</label>
              <input
                type="text"
                name="strength"
                value={formData.strength}
                onChange={handleChange}
                placeholder="e.g., 500mg"
                className="w-full p-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-sm text-gray-600 mb-1">Category *</label>
              <select
                name="category"
                value={formData.category}
                onChange={handleChange}
                className="w-full p-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
                required
              >
                <option value="">Select category</option>
                <option value="Antibiotic">Antibiotic</option>
                <option value="Pain Relief">Pain Relief</option>
                <option value="Diabetes">Diabetes</option>
                <option value="Blood Pressure">Blood Pressure</option>
                <option value="Gastric">Gastric</option>
                <option value="Antihistamine">Antihistamine</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label className="block text-sm text-gray-600 mb-1">Form</label>
              <select
                name="form"
                value={formData.form}
                onChange={handleChange}
                className="w-full p-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
              >
                <option value="">Select form</option>
                <option value="Tablets">Tablets</option>
                <option value="Capsules">Capsules</option>
                <option value="Syrup">Syrup</option>
                <option value="Injection">Injection</option>
                <option value="Cream">Cream</option>
                <option value="Drops">Drops</option>
              </select>
            </div>
          </div>
        </div>

        {/* Stock Information */}
        <div className="bg-gray-50 p-4 rounded-lg">
          <h3 className="text-sm font-medium text-gray-700 mb-4 flex items-center gap-2">
            <Hash size={16} />
            Stock Information
          </h3>
          
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm text-gray-600 mb-1">Initial Stock *</label>
              <input
                type="number"
                name="stock"
                value={formData.stock}
                onChange={handleChange}
                className="w-full p-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
                required
              />
            </div>

            <div>
              <label className="block text-sm text-gray-600 mb-1">Unit</label>
              <select
                name="unit"
                value={formData.unit}
                onChange={handleChange}
                className="w-full p-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
              >
                <option value="tablets">Tablets</option>
                <option value="capsules">Capsules</option>
                <option value="bottles">Bottles</option>
                <option value="vials">Vials</option>
                <option value="tubes">Tubes</option>
              </select>
            </div>

            <div>
              <label className="block text-sm text-gray-600 mb-1">Reorder Level</label>
              <input
                type="number"
                name="reorderLevel"
                value={formData.reorderLevel}
                onChange={handleChange}
                className="w-full p-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
        </div>

        {/* Pricing */}
        <div className="bg-gray-50 p-4 rounded-lg">
          <h3 className="text-sm font-medium text-gray-700 mb-4 flex items-center gap-2">
            <DollarSign size={16} />
            Pricing
          </h3>
          
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-gray-600 mb-1">Unit Price (EGP) *</label>
              <input
                type="number"
                name="price"
                step="0.01"
                value={formData.price}
                onChange={handleChange}
                className="w-full p-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
                required
              />
            </div>

            <div>
              <label className="block text-sm text-gray-600 mb-1">Cost Price (EGP)</label>
              <input
                type="number"
                name="cost"
                step="0.01"
                value={formData.cost}
                onChange={handleChange}
                className="w-full p-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
        </div>

        {/* Expiry & Batch */}
        <div className="bg-gray-50 p-4 rounded-lg">
          <h3 className="text-sm font-medium text-gray-700 mb-4 flex items-center gap-2">
            <Calendar size={16} />
            Expiry & Batch
          </h3>
          
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm text-gray-600 mb-1">Batch Number *</label>
              <input
                type="text"
                name="batchNumber"
                value={formData.batchNumber}
                onChange={handleChange}
                className="w-full p-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
                required
              />
            </div>

            <div>
              <label className="block text-sm text-gray-600 mb-1">Expiry Date *</label>
              <input
                type="date"
                name="expiryDate"
                value={formData.expiryDate}
                onChange={handleChange}
                className="w-full p-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
                required
              />
            </div>

            <div>
              <label className="block text-sm text-gray-600 mb-1">Storage Location</label>
              <input
                type="text"
                name="location"
                value={formData.location}
                onChange={handleChange}
                placeholder="e.g., A-12"
                className="w-full p-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
        </div>

        {/* Supplier Information */}
        <div className="bg-gray-50 p-4 rounded-lg">
          <h3 className="text-sm font-medium text-gray-700 mb-4">Supplier Information</h3>
          
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-gray-600 mb-1">Supplier *</label>
              <input
                type="text"
                name="supplier"
                value={formData.supplier}
                onChange={handleChange}
                className="w-full p-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
                required
              />
            </div>
          </div>
        </div>

        {/* Additional Options */}
        <div className="bg-gray-50 p-4 rounded-lg">
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                name="requiresPrescription"
                checked={formData.requiresPrescription}
                onChange={handleChange}
                className="rounded border-gray-300 text-blue-500 focus:ring-blue-500"
              />
              <span className="text-sm text-gray-700">Requires Prescription</span>
            </label>
          </div>
        </div>

        {/* Notes */}
        <div className="bg-gray-50 p-4 rounded-lg">
          <label className="block text-sm text-gray-600 mb-1">Additional Notes</label>
          <textarea
            name="notes"
            value={formData.notes}
            onChange={handleChange}
            rows="3"
            className="w-full p-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
            placeholder="Any special instructions or notes about this medicine..."
          ></textarea>
        </div>

        {/* Form Actions */}
        <div className="flex gap-3 pt-4 border-t border-gray-200">
          <button
            type="submit"
            disabled={isLoading}
            className="px-6 py-2.5 bg-blue-500 text-white rounded-md flex items-center gap-2 text-sm font-medium hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save size={18} />
            {isLoading ? 'Saving...' : 'Save Medicine'}
          </button>
          <button
            type="button"
            onClick={() => navigate('/inventory')}
            className="px-6 py-2.5 bg-gray-100 text-gray-600 rounded-md text-sm font-medium hover:bg-gray-200"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

export default AddMedicine;