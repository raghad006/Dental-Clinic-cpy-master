// components/DashboardStats.jsx
import React from 'react';
import { Package, AlertCircle, TrendingUp, Clock } from 'lucide-react';

function DashboardStats({ stats }) {
  const statCards = [
    { 
      icon: Package, 
      label: 'Total Products', 
      value: stats.totalProducts, 
      change: '+5 this week',
      color: 'blue'
    },
    { 
      icon: AlertCircle, 
      label: 'Low Stock', 
      value: stats.lowStock, 
      change: 'Needs attention',
      color: 'orange'
    },
    { 
      icon: Clock, 
      label: 'Expiring Soon', 
      value: stats.expiringSoon, 
      change: 'Within 30 days',
      color: 'red'
    },
    { 
      icon: TrendingUp, 
      label: "Today's Orders", 
      value: stats.todayOrders, 
      change: `${stats.monthlyRevenue} EGP (monthly)`,
      color: 'green'
    },
  ];

  return (
    <div className="grid grid-cols-4 gap-4">
      {statCards.map((stat, index) => {
        const Icon = stat.icon;
        const colorClasses = {
          blue: 'bg-blue-50 text-blue-600',
          orange: 'bg-orange-50 text-orange-600',
          red: 'bg-red-50 text-red-600',
          green: 'bg-green-50 text-green-600'
        };

        return (
          <div key={index} className="bg-white border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-gray-500 mb-1">{stat.label}</p>
                <p className="text-2xl font-semibold text-gray-900">{stat.value}</p>
                <p className="text-xs text-gray-400 mt-1">{stat.change}</p>
              </div>
              <div className={`p-2 rounded-lg ${colorClasses[stat.color]}`}>
                <Icon size={20} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default DashboardStats;