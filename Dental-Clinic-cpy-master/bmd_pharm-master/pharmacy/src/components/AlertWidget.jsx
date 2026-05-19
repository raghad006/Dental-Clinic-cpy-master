// components/AlertWidget.jsx
import React from 'react';
import { AlertCircle, Package } from 'lucide-react';
import { Link } from 'react-router-dom';

function AlertWidget({ type, title, count, items }) {
  const isExpiry = type === 'expiry';

  return (
    <div className={`p-4 rounded-lg border ${
      isExpiry ? 'bg-orange-50 border-orange-200' : 'bg-red-50 border-red-200'
    }`}>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          {isExpiry ? <AlertCircle size={18} className="text-orange-600" /> : <Package size={18} className="text-red-600" />}
          <h4 className="font-medium text-gray-900">{title}</h4>
          <span className={`px-2 py-0.5 rounded-full text-xs ${
            isExpiry ? 'bg-orange-200 text-orange-700' : 'bg-red-200 text-red-700'
          }`}>
            {count}
          </span>
        </div>
        <Link to={isExpiry ? '/alerts' : '/inventory'} className="text-xs text-gray-500 hover:text-gray-700">
          View All
        </Link>
      </div>

      <div className="space-y-2">
        {items.map((item, index) => (
          <div key={index} className="flex justify-between items-center text-sm bg-white/50 p-2 rounded">
            <span className="font-medium text-gray-900">{item.name}</span>
            {isExpiry ? (
              <span className="text-xs text-orange-600">Expires: {item.expiry}</span>
            ) : (
              <span className="text-xs text-red-600">Stock: {item.stock} (Reorder: {item.reorder})</span>
            )}
          </div>
        ))}
      </div>

      <button className={`w-full mt-3 py-2 text-sm rounded-md transition-colors ${
        isExpiry 
          ? 'bg-orange-100 text-orange-700 hover:bg-orange-200' 
          : 'bg-red-100 text-red-700 hover:bg-red-200'
      }`}>
        Take Action
      </button>
    </div>
  );
}

export default AlertWidget;