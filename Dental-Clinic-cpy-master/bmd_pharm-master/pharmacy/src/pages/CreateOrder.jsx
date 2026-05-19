import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2, ShoppingBag } from 'lucide-react';
import { useInventory } from '../contexts/InventoryContext';
import { useOrders } from '../contexts/OrdersContext';
import { useClinics } from '../contexts/ClinicsContext';

function CreateOrder() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { inventory } = useInventory();
  const { createOrder } = useOrders();
  const { clinics } = useClinics();

  const [patientName, setPatientName] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [clinicId, setClinicId] = useState(searchParams.get('clinicId') || '');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [items, setItems] = useState([{ medicineId: '', name: '', quantity: 1, unitPrice: 0 }]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleItemChange = (index, field, value) => {
    const updated = [...items];
    if (field === 'medicineId') {
      const med = inventory.find(m => m.id === value);
      updated[index] = {
        ...updated[index],
        medicineId: value,
        name: med ? med.name : '',
        unitPrice: med ? med.price : 0,
      };
    } else {
      updated[index][field] = value;
    }
    setItems(updated);
  };

  const addItem = () => setItems([...items, { medicineId: '', name: '', quantity: 1, unitPrice: 0 }]);

  const removeItem = (index) => setItems(items.filter((_, i) => i !== index));

  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const tax = subtotal * 0.05;
  const total = subtotal + tax;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!patientName.trim()) return setError('Patient name is required.');
    if (items.some(i => !i.medicineId)) return setError('Please select a medicine for each item.');
    if (items.some(i => i.quantity < 1)) return setError('Quantity must be at least 1.');

    try {
      setSubmitting(true);
      const now = new Date();
      const orderData = {
        patientName,
        doctorName,
        clinicId: clinicId || null,
        paymentMethod,
        status: 'Pending',
        items: items.map(i => ({
          medicineId: i.medicineId,
          name: i.name,
          quantity: Number(i.quantity),
          unitPrice: Number(i.unitPrice),
          total: Number(i.unitPrice) * Number(i.quantity),
        })),
        subtotal,
        tax,
        total,
        time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        date: now.toLocaleDateString(),
      };

      await createOrder(orderData);
      navigate('/orders');
    } catch (err) {
      setError(err.message || 'Failed to create order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate(-1)} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
          <ArrowLeft size={20} className="text-gray-600" />
        </button>
        <div className="flex items-center gap-2">
          <ShoppingBag size={22} className="text-blue-600" />
          <h2 className="text-xl font-semibold text-gray-900">New Order</h2>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Patient & Doctor Info */}
        <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">Patient Information</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-gray-500 mb-1">Patient Name *</label>
              <input
                type="text"
                value={patientName}
                onChange={e => setPatientName(e.target.value)}
                placeholder="Enter patient name"
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Doctor Name</label>
              <input
                type="text"
                value={doctorName}
                onChange={e => setDoctorName(e.target.value)}
                placeholder="Enter doctor name"
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Clinic (optional)</label>
              <select
                value={clinicId}
                onChange={e => setClinicId(e.target.value)}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-500"
              >
                <option value="">Walk-in / No clinic</option>
                {clinics.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={e => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-500"
              >
                <option>Cash</option>
                <option>Card</option>
                <option>Insurance</option>
              </select>
            </div>
          </div>
        </div>

        {/* Order Items */}
        <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">Order Items</h3>
          <div className="space-y-3">
            {items.map((item, index) => (
              <div key={index} className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-5">
                  <select
                    value={item.medicineId}
                    onChange={e => handleItemChange(index, 'medicineId', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="">Select medicine</option>
                    {inventory.map(med => (
                      <option key={med.id} value={med.id}>
                        {med.name} {med.strength} ({med.stock} left)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2">
                  <input
                    type="number"
                    min="1"
                    value={item.quantity}
                    onChange={e => handleItemChange(index, 'quantity', e.target.value)}
                    placeholder="Qty"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div className="col-span-3">
                  <input
                    type="number"
                    value={item.unitPrice}
                    onChange={e => handleItemChange(index, 'unitPrice', e.target.value)}
                    placeholder="Price"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div className="col-span-1 text-sm text-gray-600 text-right">
                  {(item.unitPrice * item.quantity).toFixed(0)}
                </div>
                <div className="col-span-1 flex justify-end">
                  {items.length > 1 && (
                    <button type="button" onClick={() => removeItem(index)} className="text-red-400 hover:text-red-600">
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={addItem}
            className="mt-3 flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-700"
          >
            <Plus size={16} /> Add Item
          </button>

          {/* Totals */}
          <div className="mt-4 pt-4 border-t border-gray-100 space-y-1 text-sm">
            <div className="flex justify-between text-gray-500">
              <span>Subtotal</span><span>{subtotal.toFixed(2)} EGP</span>
            </div>
            <div className="flex justify-between text-gray-500">
              <span>Tax (5%)</span><span>{tax.toFixed(2)} EGP</span>
            </div>
            <div className="flex justify-between font-semibold text-gray-900 pt-1 border-t border-gray-100">
              <span>Total</span><span>{total.toFixed(2)} EGP</span>
            </div>
          </div>
        </div>

        {error && (
          <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2">{error}</p>
        )}

        <div className="flex gap-3 justify-end">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="px-5 py-2 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 disabled:opacity-60"
          >
            {submitting ? 'Saving...' : 'Create Order'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default CreateOrder;
