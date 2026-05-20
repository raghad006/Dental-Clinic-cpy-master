import React, { createContext, useContext, useState, useEffect } from 'react';
import { ordersService, clinicsService, incomingPrescriptionService } from '../services/firebaseServices';

const OrdersContext = createContext();

export const useOrders = () => {
  const context = useContext(OrdersContext);
  if (!context) {
    throw new Error('useOrders must be used within an OrdersProvider');
  }
  return context;
};

export const OrdersProvider = ({ children }) => {
  const [orders, setOrders] = useState([]);
  const [backendOrders, setBackendOrders] = useState([]);
  const [incomingOrders, setIncomingOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const getTimestampMs = (value) => {
    if (!value) return 0;
    if (value instanceof Date) return value.getTime();
    if (value?.toDate) {
      const date = value.toDate();
      return date instanceof Date ? date.getTime() : new Date(date).getTime();
    }
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
  };

  // Initialize orders data and incoming prescriptions
  useEffect(() => {
    setLoading(true);
    setError(null);

    const unsubscribeOrders = ordersService.subscribeToOrders((updatedOrders) => {
      setBackendOrders(updatedOrders);
      setLoading(false);
    });

    // Only subscribe to incoming prescriptions when a branch is selected
    const branchId = sessionStorage.getItem('pharmacy_branch');
    let unsubscribeIncoming = () => {};
    if (branchId) {
      unsubscribeIncoming = incomingPrescriptionService.subscribeToIncomingPrescriptions((updatedIncoming) => {
        setIncomingOrders(updatedIncoming);
        setLoading(false);
      });
    } else {
      setLoading(false);
    }

    return () => {
      unsubscribeOrders();
      unsubscribeIncoming();
    };
  }, []);

  useEffect(() => {
    const mergedOrders = [...backendOrders, ...incomingOrders].sort(
      (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
    );
    setOrders(mergedOrders);
  }, [backendOrders, incomingOrders]);

  // Create new order
  const createOrder = async (orderData) => {
    try {
      setError(null);
      const newId = await ordersService.create(orderData);

      // If linked to a clinic, increment its order counts and update lastOrder
      if (orderData.clinicId) {
        const clinic = await clinicsService.getById(orderData.clinicId);
        await clinicsService.update(orderData.clinicId, {
          totalOrders: (clinic.totalOrders || 0) + 1,
          monthlyOrders: (clinic.monthlyOrders || 0) + 1,
          lastOrder: new Date().toISOString(),
        });
      }

      return newId;
    } catch (err) {
      console.error('Error creating order:', err);
      setError(err.message);
      throw err;
    }
  };

  // Update order
  const updateOrder = async (id, updateData) => {
    try {
      setError(null);
      const existingOrder = orders.find(order => order.id === id);
      if (existingOrder?.isIncomingPrescription) {
        const statusToPharmacyStatus = {
          Pending: 'pending',
          Processing: 'preparing',
          Completed: 'dispensed',
          Cancelled: 'rejected'
        };
        const pharmacyStatus = updateData.pharmacyStatus ||
          statusToPharmacyStatus[updateData.status] ||
          existingOrder.pharmacyStatus ||
          'pending';

        if (Object.keys(updateData).length > 0) {
          await incomingPrescriptionService.updatePrescription(id, {
            ...updateData,
            pharmacyStatus,
            status: pharmacyStatus
          });
        } else {
          await incomingPrescriptionService.updateStatus(id, pharmacyStatus);
        }
      } else {
        await ordersService.update(id, updateData);
      }

      // Update local state immediately
      setOrders(prev =>
        prev.map(order =>
          order.id === id
            ? { ...order, ...updateData, updatedAt: new Date() }
            : order
        )
      );
    } catch (err) {
      console.error('Error updating order:', err);
      setError(err.message);
      throw err;
    }
  };

  // Delete order
  const deleteOrder = async (id) => {
    try {
      setError(null);
      await ordersService.delete(id);

      // Remove from local state immediately
      setOrders(prev => prev.filter(order => order.id !== id));
    } catch (err) {
      console.error('Error deleting order:', err);
      setError(err.message);
      throw err;
    }
  };

  // Get order by ID
  const getOrderById = async (id) => {
    try {
      return await ordersService.getById(id);
    } catch (err) {
      console.error('Error getting order:', err);
      setError(err.message);
      throw err;
    }
  };

  // Get orders by status
  const getOrdersByStatus = async (status) => {
    try {
      return await ordersService.getByStatus(status);
    } catch (err) {
      console.error('Error getting orders by status:', err);
      setError(err.message);
      throw err;
    }
  };

  // Process order (update status and deduct inventory)
  const processOrder = async (orderId, inventoryContext) => {
    try {
      setError(null);

      // Get order details
      const localOrder = orders.find(order => order.id === orderId);
      if (localOrder?.isIncomingPrescription) {
        await updateOrder(orderId, {
          status: 'Processing',
          pharmacyStatus: 'preparing'
        });
        return true;
      }

      const order = await ordersService.getById(orderId);
      if (!order) {
        throw new Error('Order not found');
      }

      // Check stock availability for all items
      for (const item of order.items) {
        const available = inventoryContext.checkStock(item.medicineId, item.quantity);
        if (!available) {
          throw new Error(`Insufficient stock for ${item.name}`);
        }
      }

      // Deduct stock for all items
      for (const item of order.items) {
        await inventoryContext.deductStock(item.medicineId, item.quantity);
      }

      // Update order status
      await updateOrder(orderId, { status: 'Completed' });

      return true;
    } catch (err) {
      console.error('Error processing order:', err);
      setError(err.message);
      throw err;
    }
  };

  const value = {
    orders,
    loading,
    error,
    createOrder,
    updateOrder,
    deleteOrder,
    getOrderById,
    getOrdersByStatus,
    processOrder,
    clearError: () => setError(null)
  };

  return (
    <OrdersContext.Provider value={value}>
      {children}
    </OrdersContext.Provider>
  );
};
