// pages/ConnectedClinics.jsx
import React, { useState } from 'react';
import { Building2, Phone, Mail, MapPin, Calendar, Package, Eye, Users, Activity } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useClinics } from '../contexts/ClinicsContext';

const ConnectedClinics = () => {
  const navigate = useNavigate();
  const { clinics, loading, error, connectClinic } = useClinics();

  const handleConnectNewClinic = () => {
    navigate('/clinics/connect');
  };

  const handleViewOrders = (clinicId) => {
    navigate(`/orders/new?clinicId=${clinicId}`);
  };

  // Loading state
  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading clinics...</p>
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
            <h3 className="text-sm font-medium text-red-800">Error loading clinics</h3>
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

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-xl font-semibold text-gray-900">Connected Clinics</h2>
          <p className="text-sm text-gray-500 mt-1">Manage your partnered dental clinics</p>
        </div>
        <button 
          onClick={handleConnectNewClinic}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg flex items-center gap-2 text-sm hover:bg-blue-700 transition-colors"
        >
          <Building2 size={16} />
          Connect New Clinic
        </button>
      </div>

      {/* Stats Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <div className="bg-gradient-to-r from-blue-100 to-blue-50 p-5 rounded-2xl shadow-[0_12px_30px_rgba(59,130,246,0.12)] border border-blue-100">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs tracking-wide text-blue-600 uppercase mb-1">Total Clinics</p>
              <p className="text-3xl font-bold text-blue-900">3</p>
            </div>
            <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center drop-shadow-sm">
              <Building2 className="w-5 h-5 text-blue-600" />
            </div>
          </div>
          <p className="text-xs text-blue-700/80 mt-3">2 more this month</p>
        </div>

        <div className="bg-gradient-to-r from-emerald-100 to-emerald-50 p-5 rounded-2xl shadow-[0_12px_30px_rgba(16,185,129,0.12)] border border-emerald-100">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs tracking-wide text-emerald-600 uppercase mb-1">Total Orders</p>
              <p className="text-3xl font-bold text-emerald-900">254</p>
            </div>
            <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center drop-shadow-sm">
              <Package className="w-5 h-5 text-emerald-600" />
            </div>
          </div>
          <p className="text-xs text-emerald-700/80 mt-3">Summed over all clinics</p>
        </div>

        <div className="bg-gradient-to-r from-purple-100 to-purple-50 p-5 rounded-2xl shadow-[0_12px_30px_rgba(139,92,246,0.12)] border border-purple-100">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs tracking-wide text-purple-600 uppercase mb-1">Total Doctors</p>
              <p className="text-3xl font-bold text-purple-900">10</p>
            </div>
            <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center drop-shadow-sm">
              <Users className="w-5 h-5 text-purple-600" />
            </div>
          </div>
          <p className="text-xs text-purple-700/80 mt-3">Active clinicians</p>
        </div>

        <div className="bg-gradient-to-r from-yellow-100 to-orange-50 p-5 rounded-2xl shadow-[0_12px_30px_rgba(234,179,8,0.12)] border border-yellow-100">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs tracking-wide text-amber-700 uppercase mb-1">Monthly Revenue</p>
              <p className="text-3xl font-bold text-amber-900">12,450 EGP</p>
            </div>
            <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center drop-shadow-sm">
              <Activity className="w-5 h-5 text-amber-600" />
            </div>
          </div>
          <p className="text-xs text-amber-700/80 mt-3">15% growth month-over-month</p>
        </div>
      </div>

      {/* Clinics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {clinics.map(clinic => (
          <div key={clinic.id} className="bg-white rounded-3xl border border-gray-200 overflow-hidden hover:-translate-y-1 hover:shadow-2xl transition-all duration-300 min-w-0">
            {/* Header */}
            <div className="p-5 bg-gradient-to-r from-blue-900/5 to-indigo-900/5 border-b border-gray-100">
              <div className="flex items-start justify-between min-w-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 bg-white rounded-xl shadow-sm flex items-center justify-center">
                    <Building2 className="w-6 h-6 text-blue-700" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-semibold text-gray-900 text-lg truncate break-words">{clinic.name}</h3>
                    <p className="text-xs text-gray-500 truncate break-words">{clinic.code}</p>
                  </div>
                </div>
                <span className={`px-3 py-1.5 rounded-full text-xs font-semibold ${
                  clinic.status === 'active' ? 'bg-green-100 text-green-700' :
                  clinic.status === 'pending' ? 'bg-yellow-100 text-yellow-700' :
                  'bg-gray-100 text-gray-700'
                }`}>
                  {clinic.status.charAt(0).toUpperCase() + clinic.status.slice(1)}
                </span>
              </div>
            </div>

            {/* Content */}
            <div className="p-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4 min-w-0">
                <div className="min-w-0">
                  <p className="text-xs text-gray-500 mb-1">Contact</p>
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-sm min-w-0">
                      <Phone size={14} className="text-gray-400" />
                      <span className="min-w-0 break-words">{clinic.phone}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm min-w-0">
                      <Mail size={14} className="text-gray-400" />
                      <span className="min-w-0 break-all">{clinic.email}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm min-w-0">
                      <MapPin size={14} className="text-gray-400" />
                      <span className="min-w-0 break-words">{clinic.address}</span>
                    </div>
                  </div>
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-gray-500 mb-1">Statistics</p>
                  <div className="space-y-1">
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Doctors:</span>
                      <span className="font-medium">{clinic.doctors}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Patients:</span>
                      <span className="font-medium">{clinic.patients.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Joined:</span>
                      <span className="font-medium">{new Date(clinic.joinedDate).toLocaleDateString()}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Preferred Medicines */}
              <div className="mb-4">
                <p className="text-xs text-gray-500 mb-2">Preferred Medicines</p>
                <div className="flex flex-wrap gap-1">
                  {clinic.preferredMedicines.map((med, idx) => (
                    <span key={idx} className="px-2 py-1 bg-blue-50 text-blue-700 rounded text-xs">
                      {med}
                    </span>
                  ))}
                </div>
              </div>

              {/* Order Stats */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-center border-t border-gray-100 pt-4 min-w-0">
                <div className="min-w-0">
                  <p className="text-lg font-semibold text-gray-900 truncate break-words">{clinic.totalOrders}</p>
                  <p className="text-xs text-gray-500 truncate break-words">Total Orders</p>
                </div>
                <div className="min-w-0">
                  <p className="text-lg font-semibold text-gray-900 truncate break-words">{clinic.monthlyOrders}</p>
                  <p className="text-xs text-gray-500 truncate break-words">This Month</p>
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-blue-600">
                    {clinic.lastOrder ? new Date(clinic.lastOrder).toLocaleDateString() : 'No orders'}
                  </p>
                  <p className="text-xs text-gray-500">Last Order</p>
                </div>
              </div>

              {/* Actions */}
              <div className="mt-4 border-t border-gray-100 pt-4 flex gap-2">
                <button 
                  onClick={() => navigate(`/orders?clinicId=${clinic.id}`)}
                  className="flex-1 px-3 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl text-sm font-medium hover:from-blue-700 hover:to-indigo-700 transition-all"
                >
                  View Details
                </button>
                <button 
                  onClick={() => handleViewOrders(clinic.id)}
                  className="flex-1 px-3 py-2 bg-gradient-to-r from-emerald-500 to-green-600 text-white rounded-xl text-sm font-medium hover:from-emerald-600 hover:to-green-700 transition-all"
                >
                  New Order
                </button>
                <button 
                  onClick={() => navigate(`/clinics`)}
                  className="px-3 py-2 bg-white border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 transition-all shadow-sm"
                >
                  <Eye size={16} />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default ConnectedClinics;