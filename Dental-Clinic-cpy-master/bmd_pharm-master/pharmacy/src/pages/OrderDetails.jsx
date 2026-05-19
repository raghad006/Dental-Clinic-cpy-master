// pages/OrderDetails.jsx
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { 
  ArrowLeft, 
  Printer, 
  Download, 
  Send, 
  Clock, 
  User, 
  Package, 
  CreditCard,
  AlertCircle,
  CheckCircle,
  XCircle
} from 'lucide-react';

function OrderDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);

  // Mock data - in real app, fetch based on id
  useEffect(() => {
    fetch(`/api/orders/${id}`)
      .then(res => res.json())
      .then(data => {
        setOrder(data);
        setLoading(false);
      });
  }, [id]);

  const updateStatus = (newStatus) => {
    setOrder(prev => ({ ...prev, status: newStatus }));
  };

  // Function to print invoice
  const handlePrintInvoice = () => {
    alert('Print Invoice functionality - This would generate and print the invoice');
  };

  // Function to download order
  const handleDownload = () => {
    alert('Download functionality - This would download the order details as PDF');
  };

  // Function to send to patient
  const handleSendToPatient = () => {
    alert('Send to Patient functionality - This would send order details via email/SMS');
  };

  const getStatusIcon = (status) => {
    switch(status) {
      case 'Completed': return <CheckCircle size={18} className="text-green-500" />;
      case 'Processing': return <Clock size={18} className="text-yellow-500" />;
      case 'Pending': return <AlertCircle size={18} className="text-blue-500" />;
      case 'Cancelled': return <XCircle size={18} className="text-red-500" />;
      default: return null;
    }
  };

  const getStatusColor = (status) => {
    switch(status) {
      case 'Completed': return 'bg-green-100 text-green-600';
      case 'Processing': return 'bg-yellow-100 text-yellow-600';
      case 'Pending': return 'bg-blue-100 text-blue-600';
      case 'Cancelled': return 'bg-red-100 text-red-600';
      default: return 'bg-gray-100 text-gray-600';
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto"></div>
          <p className="mt-4 text-gray-500">Loading order details...</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Header with back button */}
      <div className="flex items-center gap-4 mb-6">
        <button 
          onClick={() => navigate('/orders')}
          className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
        >
          <ArrowLeft size={20} className="text-gray-600" />
        </button>
        <div>
          <h2 className="text-xl text-gray-900">Order Details - {order.id}</h2>
          <p className="text-sm text-gray-500">View and manage order information</p>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex justify-end gap-3 mb-6">
        <button 
          onClick={handlePrintInvoice}
          className="px-4 py-2 bg-blue-500 text-white rounded-md flex items-center gap-2 text-sm hover:bg-blue-600"
        >
          <Printer size={16} />
          Print Invoice
        </button>
        <button 
          onClick={handleDownload}
          className="px-4 py-2 bg-green-500 text-white rounded-md flex items-center gap-2 text-sm hover:bg-green-600"
        >
          <Download size={16} />
          Download
        </button>
        <button 
          onClick={handleSendToPatient}
          className="px-4 py-2 bg-purple-500 text-white rounded-md flex items-center gap-2 text-sm hover:bg-purple-600"
        >
          <Send size={16} />
          Send to Patient
        </button>
      </div>

      {/* Order Status Banner */}
      <div className={`mb-6 p-4 rounded-lg flex items-center justify-between ${getStatusColor(order.status)}`}>
        <div className="flex items-center gap-3">
          {getStatusIcon(order.status)}
          <div>
            <span className="font-medium">Status: {order.status}</span>
            <p className="text-sm opacity-75">Order placed on {order.date} at {order.time}</p>
          </div>
        </div>
        <select
          onChange={(e) => updateStatus(e.target.value)}
          className="px-3 py-1.5 bg-white border border-gray-200 rounded-md text-sm">
          <option>Update Status</option>
          <option>Processing</option>
          <option>Completed</option>
          <option>Cancelled</option>
        </select>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-3 gap-6">
        {/* Left Column - Order Items */}
        <div className="col-span-2 space-y-6">
          {/* Order Items */}
          <div className="bg-gray-50 p-4 rounded-lg">
            <h3 className="text-sm font-medium text-gray-700 mb-4 flex items-center gap-2">
              <Package size={16} />
              Order Items
            </h3>
            
            <div className="space-y-3">
              {order.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between bg-white p-3 rounded-lg">
                  <div>
                    <div className="font-medium text-gray-900">{item.name} {item.strength}</div>
                    <div className="text-xs text-gray-500 mt-1">
                      Batch: {item.batch} | Exp: {new Date(item.expiry).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-medium text-gray-900">{item.quantity} x {item.unitPrice} EGP</div>
                    <div className="text-sm text-blue-600">{item.total.toFixed(2)} EGP</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Order Summary */}
            <div className="mt-4 pt-4 border-t border-gray-200">
              <div className="flex justify-between text-sm mb-2">
                <span className="text-gray-600">Subtotal:</span>
                <span className="font-medium">{order.subtotal.toFixed(2)} EGP</span>
              </div>
              <div className="flex justify-between text-sm mb-2">
                <span className="text-gray-600">Tax (5%):</span>
                <span className="font-medium">{order.tax.toFixed(2)} EGP</span>
              </div>
              {order.discount > 0 && (
                <div className="flex justify-between text-sm mb-2">
                  <span className="text-gray-600">Discount:</span>
                  <span className="font-medium text-green-600">-{order.discount.toFixed(2)} EGP</span>
                </div>
              )}
              <div className="flex justify-between font-medium pt-2 border-t border-gray-200">
                <span>Total:</span>
                <span className="text-lg text-blue-600">{order.total.toFixed(2)} EGP</span>
              </div>
            </div>
          </div>

          {/* Prescription Information */}
          <div className="bg-gray-50 p-4 rounded-lg">
            <h3 className="text-sm font-medium text-gray-700 mb-4">Prescription Information</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-gray-500">Prescribing Doctor</p>
                <p className="text-sm font-medium">{order.prescription.doctor}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">License Number</p>
                <p className="text-sm font-medium">{order.prescription.license}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Prescription Date</p>
                <p className="text-sm font-medium">{order.prescription.date}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Notes</p>
                <p className="text-sm font-medium">{order.prescription.notes}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column - Patient Info & Timeline */}
        <div className="space-y-6">
          {/* Patient Information */}
          <div className="bg-gray-50 p-4 rounded-lg">
            <h3 className="text-sm font-medium text-gray-700 mb-4 flex items-center gap-2">
              <User size={16} />
              Patient Information
            </h3>
            
            <div className="space-y-3">
              <div>
                <p className="text-xs text-gray-500">Name</p>
                <p className="text-sm font-medium">{order.patient.name}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Patient ID</p>
                <p className="text-sm font-medium text-blue-600">{order.patient.id}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Contact</p>
                <p className="text-sm">{order.patient.phone}</p>
                <p className="text-sm text-gray-500">{order.patient.email}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Age/Gender</p>
                <p className="text-sm">{order.patient.age} years / {order.patient.gender}</p>
              </div>
            </div>
          </div>

          {/* Payment Information */}
          <div className="bg-gray-50 p-4 rounded-lg">
            <h3 className="text-sm font-medium text-gray-700 mb-4 flex items-center gap-2">
              <CreditCard size={16} />
              Payment Information
            </h3>
            
            <div className="space-y-3">
              <div>
                <p className="text-xs text-gray-500">Payment Method</p>
                <p className="text-sm font-medium">{order.paymentMethod}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Processed by</p>
                <p className="text-sm font-medium">{order.pharmacist}</p>
              </div>
            </div>
          </div>

          {/* Order Timeline */}
          <div className="bg-gray-50 p-4 rounded-lg">
            <h3 className="text-sm font-medium text-gray-700 mb-4 flex items-center gap-2">
              <Clock size={16} />
              Order Timeline
            </h3>
            
            <div className="space-y-3">
              {order.timeline.map((event, index) => (
                <div key={index} className="flex gap-3">
                  <div className="relative">
                    <div className="w-2 h-2 mt-1.5 rounded-full bg-blue-500"></div>
                    {index < order.timeline.length - 1 && (
                      <div className="absolute top-3 left-1 w-0.5 h-8 bg-gray-200"></div>
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-medium">{event.status}</p>
                    <p className="text-xs text-gray-500">{event.date} at {event.time}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default OrderDetails;