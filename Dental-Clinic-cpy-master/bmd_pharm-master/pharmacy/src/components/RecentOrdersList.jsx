// components/RecentOrdersList.jsx
import React from 'react';
import { Clock } from 'lucide-react';
import { Link } from 'react-router-dom';

function RecentOrdersList() {
  const recentOrders = [
    { id: 'ORD-001', patient: 'Ahmed Hassan', time: '10 mins ago', amount: 24.49, status: 'Completed' },
    { id: 'ORD-002', patient: 'Fatima Ali', time: '25 mins ago', amount: 12.00, status: 'Processing' },
    { id: 'ORD-003', patient: 'Omar Mahmoud', time: '40 mins ago', amount: 9.99, status: 'Pending' },
    { id: 'ORD-004', patient: 'Nora Salem', time: '1 hour ago', amount: 23.75, status: 'Completed' },
  ];

  return (
    <div className="bg-white border border-gray-200 rounded-lg divide-y divide-gray-200">
      {recentOrders.map((order, index) => (
        <div key={index} className="p-3 flex items-center justify-between hover:bg-gray-50">
          <div className="flex items-center gap-3">
            <div>
              <Link to={`/orders/${order.id}`} className="font-medium text-blue-600 hover:text-blue-700">
                {order.id}
              </Link>
              <div className="text-sm text-gray-900">{order.patient}</div>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="text-sm font-medium text-gray-900">{order.amount.toFixed(2)} EGP</div>
              <div className="flex items-center gap-1 text-xs text-gray-500">
                <Clock size={12} />
                {order.time}
              </div>
            </div>
            <span className={`px-2 py-1 rounded-full text-xs font-medium ${
              order.status === 'Completed' ? 'bg-green-100 text-green-600' :
              order.status === 'Processing' ? 'bg-yellow-100 text-yellow-600' :
              'bg-blue-100 text-blue-600'
            }`}>
              {order.status}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

export default RecentOrdersList;