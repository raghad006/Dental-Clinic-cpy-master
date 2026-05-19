// components/InventoryTable.jsx
import React, { useState } from 'react';
import { AlertCircle, Eye, XCircle, Circle } from 'lucide-react';

function InventoryTable({ inventory }) {
  const [modalItem, setModalItem] = useState(null);

  const getStockStatus = (stock) => {
    if (stock <= 0) return { color: 'text-red-600', bg: 'bg-red-50', label: 'Out of stock' };
    if (stock < 10) return { color: 'text-red-600', bg: 'bg-red-100', label: 'Critical' };
    if (stock < 20) return { color: 'text-orange-600', bg: 'bg-orange-100', label: 'Low' };
    return { color: 'text-emerald-600', bg: 'bg-emerald-100', label: 'Healthy' };
  };

  const getExpiryStatus = (expiryDate) => {
    const today = new Date();
    const expiry = new Date(expiryDate);
    const daysUntilExpiry = Math.floor((expiry - today) / (1000 * 60 * 60 * 24));

    if (daysUntilExpiry < 0) return { color: 'text-red-600', bg: 'bg-red-100', label: 'Expired' };
    if (daysUntilExpiry <= 7) return { color: 'text-red-600', bg: 'bg-red-100', label: 'Urgent' };
    if (daysUntilExpiry <= 30) return { color: 'text-orange-600', bg: 'bg-orange-100', label: 'Critical' };
    if (daysUntilExpiry <= 60) return { color: 'text-yellow-600', bg: 'bg-yellow-100', label: 'Warning' };
    return { color: 'text-green-600', bg: 'bg-green-100', label: 'Good' };
  };

  const getClosestBatch = (item) => {
    const batches = item.batches && item.batches.length ? item.batches : [{ id: item.batch, expiryDate: item.expiryDate, stock: item.stock }];
    return batches.reduce((closest, batch) => {
      const a = new Date(closest.expiryDate);
      const b = new Date(batch.expiryDate);
      return b < a ? batch : closest;
    }, batches[0]);
  };

  const hasNoSoonExpiring = (item) => {
    const batchStatus = (item.batches || [{ expiryDate: item.expiryDate }]).map((b) => getExpiryStatus(b.expiryDate));
    return batchStatus.every((s) => s.label === 'Good');
  };

  const withExpiry = inventory.map((item) => {
    const closestBatch = getClosestBatch(item);
    const closestExpiryDate = new Date(closestBatch.expiryDate);
    const daysLeft = Math.floor((closestExpiryDate - new Date()) / (1000 * 60 * 60 * 24));
    const expiryStatus = getExpiryStatus(closestBatch.expiryDate);
    return {
      ...item,
      closestBatch,
      closestExpiryDate,
      daysLeft,
      expiryStatus,
      allGood: hasNoSoonExpiring(item),
      indicatorGood: daysLeft > 30,
    };
  });

  return (
    <>
      <div className="overflow-x-auto border border-gray-200 rounded-lg">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 sticky top-0">
            <tr>
              <th className="text-left p-3 text-gray-500 font-medium">Medicine</th>
              <th className="text-left p-3 text-gray-500 font-medium">Strength</th>
              <th className="text-left p-3 text-gray-500 font-medium">Category</th>
              <th className="text-left p-3 text-gray-500 font-medium">Stock</th>
              <th className="text-left p-3 text-gray-500 font-medium">Price</th>
              <th className="text-left p-3 text-gray-500 font-medium">Expiry</th>
              <th className="text-left p-3 text-gray-500 font-medium">Supplier</th>
              <th className="text-left p-3 text-gray-500 font-medium">Location</th>
              <th className="text-left p-3 text-gray-500 font-medium">Info</th>
            </tr>
          </thead>
          <tbody>
            {withExpiry.map((item) => {
              const stockStatus = getStockStatus(item.stock);
              const indicatorColor = item.allGood ? 'text-emerald-500' : 'text-orange-500';

              return (
                <tr key={item.id} className="border-t border-gray-200 hover:bg-gray-50">
                  <td className="p-3 font-medium text-gray-900 truncate max-w-[130px]">{item.name}</td>
                  <td className="p-3 text-gray-600 truncate max-w-[80px]">{item.strength}</td>
                  <td className="p-3">
                    <span className="px-2 py-1 bg-blue-50 text-blue-600 rounded-xl text-xs">{item.category}</span>
                  </td>
                  <td className="p-3">
                    <span className={`px-2 py-1 rounded-xl text-xs font-medium ${stockStatus.bg} ${stockStatus.color}`}>
                      {item.stock} {item.unit}
                    </span>
                    {item.stock < 20 && <AlertCircle size={14} className="text-orange-500 ml-1 inline" />}
                  </td>
                  <td className="p-3 font-medium text-gray-900">{item.price.toFixed(2)} EGP</td>
                      <td className="p-3 flex items-center gap-2">
                    <Circle className={`h-3 w-3 ${item.indicatorGood ? 'text-emerald-500' : 'text-red-500'}`} />
                    <span className={`px-2 py-1 rounded-xl text-xs font-medium ${item.expiryStatus.bg} ${item.expiryStatus.color}`}>
                      {item.expiryStatus.label}
                    </span>
                    <span className="text-xs text-gray-500">
                      {item.closestBatch?.expiryDate ? new Date(item.closestBatch.expiryDate).toLocaleDateString() : 'N/A'}
                      {' '}- {item.daysLeft < 0 ? 'Expired' : `${item.daysLeft}d`}
                    </span>
                  </td>
                  <td className="p-3 text-gray-600">{item.supplier}</td>
                  <td className="p-3 text-gray-600">{item.location}</td>
                  <td className="p-3">
                    <button
                      className="rounded-lg px-2 py-1 border border-gray-200 text-gray-700 hover:border-blue-300 hover:text-blue-600"
                      onClick={() => setModalItem(item)}
                    >
                      <Eye size={16} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {modalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <div>
              <h3 className="text-lg font-semibold">Expiry details: {modalItem.name}</h3>
              <p className="text-sm text-gray-500">Supplier: {modalItem.supplier}, Batch: {modalItem.batch}</p>
            </div>
              <button onClick={() => setModalItem(null)} className="text-gray-500 hover:text-gray-800">
                <XCircle size={20} />
              </button>
            </div>
            <p className="text-sm text-gray-600 mb-4">Review each batch with its expiry and stock. Use this to decide reorder or disposal.</p>

            <div className="overflow-x-auto">
              <table className="w-full text-sm border border-gray-200 rounded-lg">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="p-2 text-left text-gray-500 text-xs uppercase">Batch</th>
                    <th className="p-2 text-left text-gray-500 text-xs uppercase">Expiry</th>
                    <th className="p-2 text-left text-gray-500 text-xs uppercase">Stock</th>
                    <th className="p-2 text-left text-gray-500 text-xs uppercase">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(modalItem.batches || [{ id: modalItem.batch, expiryDate: modalItem.expiryDate, stock: modalItem.stock }]).map((b) => {
                    const status = getExpiryStatus(b.expiryDate);
                    return (
                      <tr key={b.id} className="border-t border-gray-200 hover:bg-gray-50">
                        <td className="p-2 text-gray-700 font-medium">{b.id}</td>
                        <td className="p-2 text-gray-600">{new Date(b.expiryDate).toLocaleDateString()}</td>
                        <td className="p-2 text-gray-600">{b.stock}</td>
                        <td className="p-2">
                          <span className={`px-2 py-1 rounded-full text-xs font-semibold ${status.bg} ${status.color}`}>{status.label}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setModalItem(null)} className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200">Close</button>
              <button className="px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700">Create Reorder</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default InventoryTable;
