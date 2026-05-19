// pages/Dashboard.jsx
import React, { useState } from 'react';
import {
  Building2,
  Package,
  TrendingUp,
  Clock,
  ArrowRight,
  AlertCircle,
  Pill,
  DollarSign,
  ChevronRight,
  Plus,
  ShoppingBag,
  Truck,
  BarChart3,
  FileText,
  Download
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useInventory } from '../contexts/InventoryContext';
import { useOrders } from '../contexts/OrdersContext';
import { useClinics } from '../contexts/ClinicsContext';

function Dashboard() {
  const navigate = useNavigate();
  const { inventory, getLowStockItems, getExpiringItems, loading: inventoryLoading } = useInventory();
  const { orders, loading: ordersLoading } = useOrders();
  const { clinics, loading: clinicsLoading } = useClinics();

  // Calculate dashboard data from real Firebase data
  const lowStockAlerts = getLowStockItems(20).slice(0, 3); // Show top 3 alerts
  const expiringItems = getExpiringItems(30);

  // Calculate statistics
  const totalOrders = orders.length;
  const completedOrders = orders.filter(order => order.status === 'Completed').length;
  const pendingOrders = orders.filter(order => order.status === 'Pending').length;
  const totalRevenue = orders
    .filter(order => order.status === 'Completed')
    .reduce((sum, order) => sum + (order.total || 0), 0);

  const getStatusBadge = (status) => {
    const styles = {
      pending: 'bg-yellow-100 text-yellow-700 border-yellow-200',
      processing: 'bg-blue-100 text-blue-700 border-blue-200',
      completed: 'bg-green-100 text-green-700 border-green-200'
    };
    return styles[status] || styles.pending;
  };

  const getPriorityBadge = (priority) => {
    if (priority === 'urgent') {
      return <span className="px-2 py-0.5 bg-red-100 text-red-700 rounded-full text-[10px] font-medium border border-red-200">Urgent</span>;
    }
    return null;
  };

  const getRestockPriorityStyle = (priority) => {
    const styles = {
      critical: 'border-l-4 border-l-red-500 bg-gradient-to-r from-red-50 to-white',
      high: 'border-l-4 border-l-red-400 bg-gradient-to-r from-red-50 to-white',
      medium: 'border-l-4 border-l-blue-400 bg-gradient-to-r from-blue-50 to-white'
    };
    return styles[priority] || styles.medium;
  };

  const handleGenerateReport = () => {
    // Create report data
    const reportData = {
      date: new Date().toLocaleDateString(),
      clinics: clinics,
      orders: orders,
      alerts: lowStockAlerts
    };
    
    // Convert to JSON and download
    const dataStr = JSON.stringify(reportData, null, 2);
    const dataUri = 'data:application/json;charset=utf-8,'+ encodeURIComponent(dataStr);
    const exportFileDefaultName = `pharmacy-report-${new Date().toISOString().split('T')[0]}.json`;
    
    const linkElement = document.createElement('a');
    linkElement.setAttribute('href', dataUri);
    linkElement.setAttribute('download', exportFileDefaultName);
    linkElement.click();
  };

  const handleNewOrder = () => {
    navigate('/orders/new');
  };

  const handleConnectClinic = () => {
    navigate('/clinics/connect');
  };

  const handleReorderNow = (alertId) => {
    alert(`Reorder Now functionality - This would reorder item ${alertId}`);
  };

  const handleQuickAction = (action) => {
    alert(`${action} functionality - This would perform the ${action.toLowerCase()} action`);
  };

  if (inventoryLoading || ordersLoading || clinicsLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Welcome Section */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-blue-600 via-blue-700 to-blue-800 p-6 text-white">
        <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full blur-3xl"></div>
        <div className="absolute bottom-0 left-0 w-48 h-48 bg-blue-400/20 rounded-full blur-2xl"></div>
        <div className="relative z-10">
          <h2 className="text-2xl font-bold mb-1">Welcome back, Dr. Raghad</h2>
          <p className="text-blue-100 text-sm mb-4">Here's what's happening with your pharmacy today</p>
          <div className="flex gap-3">
            <button 
              onClick={handleNewOrder}
              className="px-4 py-2 bg-white/20 backdrop-blur-sm rounded-xl text-sm font-medium hover:bg-white/30 transition-all flex items-center gap-2"
            >
              <Plus size={16} />
              New Order
            </button>
            <button 
              onClick={handleGenerateReport}
              className="px-4 py-2 bg-white/20 backdrop-blur-sm rounded-xl text-sm font-medium hover:bg-white/30 transition-all flex items-center gap-2"
            >
              <FileText size={16} />
              Generate Report
            </button>
          </div>
        </div>
      </div>



      {/* Main Grid */}
      <div className="grid grid-cols-3 gap-5">
        {/* Left Column - Clinics & Orders */}
        <div className="col-span-2 space-y-5">
          {/* Clinics Overview */}
          <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Building2 size={18} />
                </div>
                <h3 className="font-semibold text-gray-900">Connected Clinics</h3>
              </div>
              <Link to="/clinics" className="text-sm text-blue-600 hover:text-blue-700 flex items-center gap-1 bg-blue-50 px-3 py-1.5 rounded-full">
                View All <ChevronRight size={14} />
              </Link>
            </div>
            
            <div className="space-y-2">
              {clinics.slice(0, 3).map((clinic, idx) => {
                const clinicOrders = orders.filter(order => order.clinicId === clinic.id);
                const clinicRevenue = clinicOrders
                  .filter(order => order.status === 'Completed')
                  .reduce((sum, order) => sum + (order.total || 0), 0);

                return (
                  <div key={clinic.id || idx} className="group flex items-center justify-between p-3 bg-gray-50/80 hover:bg-gray-100 rounded-xl transition-all cursor-pointer">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-white shadow-sm flex items-center justify-center text-blue-600 font-semibold">
                        {clinic.name.charAt(0)}
                      </div>
                      <div>
                        <p className="font-medium text-gray-900">{clinic.name}</p>
                        <p className="text-xs text-gray-500">{clinicOrders.length} orders this month</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-semibold text-gray-900">{clinicRevenue.toFixed(2)} EGP</span>
                      <button className="opacity-0 group-hover:opacity-100 transition-opacity text-blue-600 hover:text-blue-700">
                        <ArrowRight size={16} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <button 
              onClick={handleConnectClinic}
              className="mt-4 w-full py-2 border border-dashed border-gray-300 rounded-xl text-sm text-gray-500 hover:border-blue-500 hover:text-blue-600 transition-colors flex items-center justify-center gap-2"
            >
              <Plus size={16} />
              Connect New Clinic
            </button>
          </div>

          {/* Recent Orders */}
          <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm hover:shadow-md transition-shadow">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                  <ShoppingBag size={18} />
                </div>
                <h3 className="font-semibold text-gray-900">Recent Orders</h3>
              </div>
              <Link to="/orders" className="text-sm text-blue-600 hover:text-blue-700 flex items-center gap-1 bg-blue-50 px-3 py-1.5 rounded-full">
                View All <Clock size={14} />
              </Link>
            </div>

            <div className="space-y-3">
              {orders.slice(0, 5).map((order, idx) => (
                <div key={order.id || idx} className="group relative bg-gradient-to-r from-gray-50 to-white p-3 rounded-xl hover:shadow-md transition-all">
                  {/* Priority Indicator */}
                  {order.priority === 'urgent' && (
                    <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 bg-red-500 rounded-full"></div>
                  )}
                  
                  <div className="flex items-start justify-between mb-2 pl-2">
                    <div className="flex items-center gap-2">
                      <div className={`w-6 h-6 rounded-lg flex items-center justify-center ${
                        order.clinicId ? 'bg-blue-100 text-blue-600' : 'bg-green-100 text-green-600'
                      }`}>
                        {order.clinicId ? <Building2 size={14} /> : <Pill size={14} />}
                      </div>
                      <span className="font-medium text-sm text-gray-900">
                        {order.clinicId ? (clinics.find(c => c.id === order.clinicId)?.name || 'Clinic') : 'Walk-in Patient'}
                      </span>
                      {getPriorityBadge(order.priority)}
                    </div>
                    <span className={`text-[10px] font-medium px-2 py-1 rounded-full border ${getStatusBadge(order.status)}`}>
                      {order.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pl-2 mb-2 text-xs">
                    <div>
                      <p className="text-gray-400">Patient</p>
                      <p className="font-medium text-gray-900">{order.patientName || 'Patient'}</p>
                    </div>
                    {order.doctorName && (
                      <div>
                        <p className="text-gray-400">Doctor</p>
                        <p className="font-medium text-gray-900">{order.doctorName}</p>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pl-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs bg-gray-200/80 px-2 py-1 rounded-full text-gray-600">
                        {order.items?.map(item => item.name).join(', ') || 'Items'}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-gray-900">{order.total || 0} EGP</span>
                      <span className="text-xs text-gray-400 flex items-center gap-1">
                        <Clock size={12} /> {order.time}
                      </span>
                      <button className="opacity-0 group-hover:opacity-100 transition-opacity text-blue-600 hover:text-blue-700">
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column - Restock Alerts & Quick Actions */}
        <div className="space-y-5">
          {/* Restock Alerts */}
          <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm hover:shadow-md transition-shadow">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center">
                <AlertCircle size={18} />
              </div>
              <h3 className="font-semibold text-gray-900">Restock Alerts</h3>
              <span className="ml-auto text-xs font-medium bg-red-100 text-red-700 px-2 py-1 rounded-full">
              {lowStockAlerts.length}
              </span>
            </div>
            
            <div className="space-y-3 mb-4">
              {lowStockAlerts.map((alert, idx) => (
                <div key={alert.id || idx} className={`p-4 rounded-xl ${getRestockPriorityStyle(alert.stock <= 10 ? 'critical' : alert.stock <= 20 ? 'high' : 'medium')} hover:shadow-md transition-all cursor-pointer group`}>
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <p className="font-semibold text-sm text-gray-900 mb-1">{alert.name}</p>
                      <p className="text-xs text-gray-500 flex items-center gap-1">
                        <Truck size={12} /> {alert.supplierName || 'Unknown Supplier'}
                      </p>
                    </div>
                    <div className={`text-xs font-bold px-2 py-1 rounded-full ${
                      alert.stock <= 10 ? 'bg-red-200 text-red-800' :
                      alert.stock <= 20 ? 'bg-red-100 text-red-700' :
                      'bg-blue-100 text-blue-700'
                    }`}>
                      {alert.stock} left
                    </div>
                  </div>
                  
                  <div className="relative pt-2">
                    <div className="h-1.5 bg-gray-200 rounded-full overflow-hidden">
                      <div 
                        className={`h-full rounded-full ${
                          alert.stock <= 10 ? 'bg-red-500' :
                          alert.stock <= 20 ? 'bg-red-400' : 'bg-blue-500'
                        }`}
                        style={{ width: `${(alert.stock / (alert.reorderLevel || 20)) * 100}%` }}
                      ></div>
                    </div>
                    <div className="flex justify-between text-[10px] text-gray-500 mt-1">
                      <span>Current: {alert.stock}</span>
                      <span>Reorder: {alert.reorderLevel || 20}</span>
                    </div>
                  </div>

                  <button 
                    onClick={() => handleReorderNow(alert.id)}
                    className="mt-3 w-full py-2 bg-white/80 backdrop-blur-sm rounded-lg text-xs font-medium text-gray-700 hover:bg-white hover:text-blue-600 transition-all flex items-center justify-center gap-1 opacity-0 group-hover:opacity-100"
                  >
                    <Package size={12} />
                    Reorder Now
                  </button>
                </div>
              ))}
            </div>

            {/* Quick Actions Grid */}
            <div className="grid grid-cols-2 gap-2">
              <button 
                onClick={() => navigate('/suppliers/connect')}
                className="p-3 bg-gradient-to-br from-blue-500 to-blue-600 text-white rounded-xl hover:from-blue-600 hover:to-blue-700 transition-all text-sm font-medium flex items-center justify-center gap-2 shadow-lg shadow-blue-500/25"
              >
                <Plus size={16} />
                Connect
              </button>
              <button 
                onClick={() => navigate('/suppliers')}
                className="p-3 bg-gradient-to-br from-green-500 to-green-600 text-white rounded-xl hover:from-green-600 hover:to-green-700 transition-all text-sm font-medium flex items-center justify-center gap-2 shadow-lg shadow-green-500/25"
              >
                <Package size={16} />
                Bulk
              </button>
            </div>
          </div>

          {/* Performance Card */}
          <div className="bg-gradient-to-br from-gray-900 to-gray-800 rounded-2xl p-5 text-white">
            <h4 className="text-sm font-semibold mb-4 flex items-center gap-2">
              <BarChart3 size={16} />
              Today's Performance
            </h4>
            
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-300">Orders</span>
                <span className="font-bold text-lg">24</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-300">Completed</span>
                <span className="font-bold text-lg text-green-400">18</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-300">Pending</span>
                <span className="font-bold text-lg text-yellow-400">6</span>
              </div>
              
              <div className="pt-3 border-t border-gray-700">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-gray-300">Revenue</span>
                  <span className="font-bold text-xl bg-gradient-to-r from-blue-400 to-blue-300 bg-clip-text text-transparent">
                    1,245 EGP
                  </span>
                </div>
              </div>
            </div>

            {/* Mini Chart */}
            <div className="mt-4 flex items-end h-12 gap-1">
              {[40, 65, 45, 80, 55, 70, 90].map((height, i) => (
                <div key={i} className="flex-1 bg-white/20 rounded-t-sm hover:bg-white/30 transition-all" style={{ height: `${height}%` }}></div>
              ))}
            </div>
          </div>

          {/* Active Clinics Mini Card */}
          <div className="bg-gradient-to-r from-blue-500 to-blue-600 rounded-2xl p-4 text-white">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-semibold">Active Clinics</h4>
              <span className="text-2xl font-bold">3</span>
            </div>
            <p className="text-xs text-blue-100 mb-2">2 currently ordering</p>
            <div className="flex gap-1">
              <button 
                onClick={handleGenerateReport}
                className="text-xs bg-white/20 backdrop-blur-sm px-3 py-1.5 rounded-lg hover:bg-white/30 transition-all flex items-center gap-1"
              >
                <Download size={12} />
                Export
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Dashboard;