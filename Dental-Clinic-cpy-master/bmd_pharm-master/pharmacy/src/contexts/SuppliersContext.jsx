import React, { createContext, useContext, useState, useEffect } from 'react';
import { suppliersService } from '../services/firebaseServices';

const SuppliersContext = createContext();

export const useSuppliers = () => {
  const context = useContext(SuppliersContext);
  if (!context) {
    throw new Error('useSuppliers must be used within a SuppliersProvider');
  }
  return context;
};

export const SuppliersProvider = ({ children }) => {
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [unsubscribeSuppliers, setUnsubscribeSuppliers] = useState(null);

  // Initialize suppliers data
  useEffect(() => {
    setLoading(true);
    setError(null);

    const unsubscribe = suppliersService.subscribeToSuppliers((updatedSuppliers) => {
      setSuppliers(updatedSuppliers);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Create new supplier
  const createSupplier = async (supplierData) => {
    try {
      setError(null);
      const newId = await suppliersService.create(supplierData);
      return newId;
      // real-time listener updates state automatically
    } catch (err) {
      console.error('Error creating supplier:', err);
      setError(err.message);
      throw err;
    }
  };

  // Update supplier
  const updateSupplier = async (id, updateData) => {
    try {
      setError(null);
      await suppliersService.update(id, updateData);

      // Update local state immediately
      setSuppliers(prev =>
        prev.map(supplier =>
          supplier.id === id
            ? { ...supplier, ...updateData, updatedAt: new Date() }
            : supplier
        )
      );
    } catch (err) {
      console.error('Error updating supplier:', err);
      setError(err.message);
      throw err;
    }
  };

  // Delete supplier
  const deleteSupplier = async (id) => {
    try {
      setError(null);
      await suppliersService.delete(id);

      // Remove from local state immediately
      setSuppliers(prev => prev.filter(supplier => supplier.id !== id));
    } catch (err) {
      console.error('Error deleting supplier:', err);
      setError(err.message);
      throw err;
    }
  };

  // Get supplier by ID
  const getSupplierById = async (id) => {
    try {
      return await suppliersService.getById(id);
    } catch (err) {
      console.error('Error getting supplier:', err);
      setError(err.message);
      throw err;
    }
  };

  // Restock medicine from supplier
  const restockFromSupplier = async (supplierId, medicineId, quantity, batchData = null, inventoryContext) => {
    try {
      setError(null);

      // Get supplier details
      const supplier = await suppliersService.getById(supplierId);
      if (!supplier) {
        throw new Error('Supplier not found');
      }

      // Add stock to inventory
      await inventoryContext.addStock(medicineId, quantity, batchData?.id, batchData?.expiryDate);

      // Update supplier's last order date
      await updateSupplier(supplierId, {
        lastOrder: new Date().toISOString().split('T')[0],
        totalOrders: (supplier.totalOrders || 0) + 1
      });

      return true;
    } catch (err) {
      console.error('Error restocking from supplier:', err);
      setError(err.message);
      throw err;
    }
  };

  const value = {
    suppliers,
    loading,
    error,
    createSupplier,
    updateSupplier,
    deleteSupplier,
    getSupplierById,
    restockFromSupplier,
    clearError: () => setError(null)
  };

  return (
    <SuppliersContext.Provider value={value}>
      {children}
    </SuppliersContext.Provider>
  );
};