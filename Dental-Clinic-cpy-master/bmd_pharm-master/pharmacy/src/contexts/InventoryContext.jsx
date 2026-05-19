import React, { createContext, useContext, useState, useEffect } from 'react';
import { inventoryService, initializeCollections } from '../services/firebaseServices';

// Initial inventory data (for seeding Firebase if empty)
const initialInventory = [
  {
    name: 'Amoxicillin', strength: '500mg', category: 'Antibiotic', form: 'Capsules',
    stock: 150, unit: 'capsules', price: 15.99, cost: 8.00,
    supplier: 'PharmaCo', batch: 'B001', batchNumber: 'B001',
    expiryDate: '2026-12-31', location: 'A-12', reorderLevel: 20,
    requiresPrescription: true, notes: '',
    batches: [
      { id: 'B001-1', expiryDate: '2026-12-31', stock: 80 },
      { id: 'B001-2', expiryDate: '2027-02-28', stock: 70 },
    ],
  },
  {
    name: 'Cefalexin', strength: '500mg', category: 'Antibiotic', form: 'Capsules',
    stock: 85, unit: 'capsules', price: 18.50, cost: 9.00,
    supplier: 'PharmaCo', batch: 'B006', batchNumber: 'B006',
    expiryDate: '2026-11-30', location: 'A-13', reorderLevel: 20,
    requiresPrescription: true, notes: '',
    batches: [
      { id: 'B006-1', expiryDate: '2026-11-30', stock: 85 },
    ],
  },
  {
    name: 'Cetirizine', strength: '250mg', category: 'Antihistamine', form: 'Tablets',
    stock: 0, unit: 'tablets', price: 7.99, cost: 3.50,
    supplier: 'AllergyMed', batch: 'B007', batchNumber: 'B007',
    expiryDate: '2026-07-15', location: 'B-06', reorderLevel: 20,
    requiresPrescription: false, notes: 'Out of stock',
    batches: [],
  },
  {
    name: 'Loratadine', strength: '10mg', category: 'Antihistamine', form: 'Tablets',
    stock: 120, unit: 'tablets', price: 8.99, cost: 4.00,
    supplier: 'AllergyMed', batch: 'B008', batchNumber: 'B008',
    expiryDate: '2026-09-30', location: 'B-07', reorderLevel: 15,
    requiresPrescription: false, notes: 'Good substitute for Cetirizine',
    batches: [
      { id: 'B008-1', expiryDate: '2026-09-30', stock: 120 },
    ],
  },
  {
    name: 'Ibuprofen', strength: '400mg', category: 'Pain Relief', form: 'Tablets',
    stock: 45, unit: 'tablets', price: 8.50, cost: 4.00,
    supplier: 'MediSupply', batch: 'B002', batchNumber: 'B002',
    expiryDate: '2026-08-15', location: 'B-04', reorderLevel: 20,
    requiresPrescription: false, notes: '',
    batches: [
      { id: 'B002-1', expiryDate: '2026-06-25', stock: 10 },
      { id: 'B002-2', expiryDate: '2026-09-01', stock: 35 },
    ],
  },
  {
    name: 'Paracetamol', strength: '500mg', category: 'Pain Relief', form: 'Tablets',
    stock: 12, unit: 'tablets', price: 5.75, cost: 2.50,
    supplier: 'HealthPharm', batch: 'B003', batchNumber: 'B003',
    expiryDate: '2026-06-30', location: 'B-05', reorderLevel: 20,
    requiresPrescription: false, notes: '',
    batches: [{ id: 'B003', expiryDate: '2026-06-30', stock: 12 }],
  },
  {
    name: 'Omeprazole', strength: '20mg', category: 'Gastric', form: 'Capsules',
    stock: 30, unit: 'capsules', price: 12.25, cost: 6.00,
    supplier: 'GastroCare', batch: 'B004', batchNumber: 'B004',
    expiryDate: '2026-04-30', location: 'C-08', reorderLevel: 20,
    requiresPrescription: false, notes: '',
    batches: [{ id: 'B004', expiryDate: '2026-04-30', stock: 30 }],
  },
  {
    name: 'Metformin', strength: '850mg', category: 'Diabetes', form: 'Tablets',
    stock: 8, unit: 'tablets', price: 9.99, cost: 5.00,
    supplier: 'DiabeMed', batch: 'B005', batchNumber: 'B005',
    expiryDate: '2026-03-15', location: 'D-02', reorderLevel: 20,
    requiresPrescription: true, notes: '',
    batches: [{ id: 'B005', expiryDate: '2026-03-15', stock: 8 }],
  },
];

const InventoryContext = createContext();

export const useInventory = () => {
  const context = useContext(InventoryContext);
  if (!context) {
    throw new Error('useInventory must be used within an InventoryProvider');
  }
  return context;
};

export const InventoryProvider = ({ children }) => {
  const [inventory, setInventory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  

  // Initialize Firebase data
  useEffect(() => {
    let unsubscribe = null;
    const initializeData = async () => {
      try {
        setLoading(true);
        setError(null);

        // Initialize collections and check if they have data
        const counts = await initializeCollections();

        // If inventory is empty, seed with initial data
        if (counts.inventoryCount === 0) {
          console.log('Seeding Firebase with initial inventory data...');
          for (const item of initialInventory) {
            await inventoryService.create(item);
          }
        }

        // Load inventory data
        const inventoryData = await inventoryService.getAll();
        setInventory(inventoryData);

        // Set up real-time listener
        // keep unsubscribe in closure to avoid listing it as effect dependency
        unsubscribe = inventoryService.subscribeToInventory((updatedInventory) => {
          setInventory(updatedInventory);
        });

      } catch (err) {
        console.error('Error initializing inventory:', err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    initializeData();

    // Cleanup listener on unmount
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  const normalizeName = (value) => String(value || '').trim().toLowerCase();

  const isItemExpired = (item) => {
    if (!item) return false;
    const now = new Date();
    if (Array.isArray(item.batches) && item.batches.length > 0) {
      return item.batches.every(batch => new Date(batch.expiryDate) < now);
    }
    return item.expiryDate ? new Date(item.expiryDate) < now : false;
  };

  const findInventoryItem = (name, strength) => {
    const normalizedName = normalizeName(name);
    const normalizedStrength = normalizeName(strength);
    if (!normalizedName) return null;

    const exactMatch = inventory.find(item =>
      normalizeName(item.name) === normalizedName &&
      (!normalizedStrength || normalizeName(item.strength) === normalizedStrength)
    );
    if (exactMatch) return exactMatch;

    const closeMatch = inventory.find(item =>
      normalizeName(item.name) === normalizedName ||
      normalizeName(item.name).includes(normalizedName) ||
      normalizedName.includes(normalizeName(item.name))
    );
    if (closeMatch) return closeMatch;

    return inventory.find(item => item.id === name || item.id === strength || item.id === String(name));
  };

  const validateInventoryItem = (item) => {
    const quantity = Number(item.quantity || item.qty || 1);
    const inventoryItem = findInventoryItem(item.name || item.medicine || item.medicationName, item.dosage || item.strength);
    if (!inventoryItem) {
      return {
        status: 'not_found',
        inventoryItem: null,
        label: 'Item not found in inventory',
        quantity,
      };
    }
    if (isItemExpired(inventoryItem)) {
      return {
        status: 'expired',
        inventoryItem,
        label: 'Expired item',
        quantity,
      };
    }
    if (inventoryItem.stock <= 0) {
      return {
        status: 'out_of_stock',
        inventoryItem,
        label: 'Out of stock',
        quantity,
      };
    }
    if (inventoryItem.stock < quantity) {
      return {
        status: 'insufficient_stock',
        inventoryItem,
        label: 'Insufficient stock',
        quantity,
      };
    }
    return {
      status: 'valid',
      inventoryItem,
      label: `${inventoryItem.stock} ${inventoryItem.unit || ''} in stock`,
      quantity,
    };
  };

  const SUBSTITUTE_MAP = {
    paracetamol: ['Panadol'],
    amoxicillin: ['Cefalexin', 'Keflex'],
    cefalexin: ['Amoxicillin'],
    cetirizine: ['Loratadine'],
    ibuprofen: ['Advil'],
  };

  const getMappedSubstituteCandidates = (item) => {
    const normalizedName = normalizeName(item.name || item.medicine || item.medicationName);
    const substitutes = SUBSTITUTE_MAP[normalizedName] || [];
    if (!substitutes.length) return [];

    const candidates = substitutes
      .map(name => inventory.find(inv => normalizeName(inv.name) === normalizeName(name)))
      .filter(Boolean)
      .filter(inv => inv.stock > 0 && !isItemExpired(inv));

    return candidates;
  };

  const getMappedSubstituteNames = (item) => {
    const normalizedName = normalizeName(item.name || item.medicine || item.medicationName);
    return SUBSTITUTE_MAP[normalizedName] || [];
  };

  const getSubstituteCandidates = (item, limit = 6) => {
    const mappedCandidates = getMappedSubstituteCandidates(item);
    return (mappedCandidates || []).slice(0, limit);
  };

  const getInventoryItemById = (id) => inventory.find(item => item.id === id);

  // Function to add stock (used by suppliers)
  const addStock = async (medicineId, quantity, batchId = null, expiryDate = null) => {
    try {
      setError(null);
      const newStock = await inventoryService.addStock(medicineId, quantity, batchId && expiryDate ? {
        id: batchId,
        expiryDate: new Date(expiryDate)
      } : null);

      // Update local state immediately for better UX
      setInventory(prevInventory =>
        prevInventory.map(item => {
          if (item.id === medicineId) {
            const updatedStock = item.stock + quantity;
            let updatedBatches = item.batches || [];

            if (batchId && expiryDate) {
              const existingBatchIndex = updatedBatches.findIndex(batch => batch.id === batchId);
              if (existingBatchIndex >= 0) {
                updatedBatches[existingBatchIndex].stock += quantity;
              } else {
                updatedBatches.push({
                  id: batchId,
                  expiryDate: expiryDate,
                  stock: quantity
                });
              }
            }

            return {
              ...item,
              stock: updatedStock,
              batches: updatedBatches
            };
          }
          return item;
        })
      );

      return newStock;
    } catch (err) {
      console.error('Error adding stock:', err);
      setError(err.message);
      throw err;
    }
  };

  // Function to deduct stock (used by orders)
  const deductStock = async (medicineId, quantity) => {
    try {
      setError(null);
      const newStock = await inventoryService.deductStock(medicineId, quantity);

      // Update local state immediately for better UX
      setInventory(prevInventory =>
        prevInventory.map(item => {
          if (item.id === medicineId) {
            const updatedStock = Math.max(0, item.stock - quantity);

            // Deduct from batches (FIFO - First In, First Out)
            let remainingQuantity = quantity;
            const updatedBatches = [...(item.batches || [])];

            for (let i = 0; i < updatedBatches.length && remainingQuantity > 0; i++) {
              if (updatedBatches[i].stock > 0) {
                const deductAmount = Math.min(updatedBatches[i].stock, remainingQuantity);
                updatedBatches[i].stock -= deductAmount;
                remainingQuantity -= deductAmount;
              }
            }

            return {
              ...item,
              stock: updatedStock,
              batches: updatedBatches
            };
          }
          return item;
        })
      );

      return newStock;
    } catch (err) {
      console.error('Error deducting stock:', err);
      setError(err.message);
      throw err;
    }
  };

  // Function to check if stock is available
  const checkStock = (medicineId, quantity) => {
    const item = inventory.find(item => item.id === medicineId);
    return item ? item.stock >= quantity : false;
  };

  // Function to get low stock items
  const getLowStockItems = (threshold = 20) => {
    return inventory.filter(item => item.stock <= threshold);
  };

  // Function to get expired or expiring soon items
  const getExpiringItems = (daysAhead = 30) => {
    const today = new Date();
    const futureDate = new Date();
    futureDate.setDate(today.getDate() + daysAhead);

    return inventory.filter(item => {
      const expiryDate = new Date(item.expiryDate);
      return expiryDate <= futureDate;
    });
  };

  // Function to add new medicine
  const addMedicine = async (medicineData) => {
    try {
      setError(null);
      const firebaseData = {
        ...medicineData,
        expiryDate: new Date(medicineData.expiryDate),
        stock: parseInt(medicineData.stock) || 0,
        price: parseFloat(medicineData.price) || 0
      };

      const newId = await inventoryService.create(firebaseData);

      // Add to local state immediately
      const newMedicine = {
        id: newId,
        ...firebaseData,
        createdAt: new Date(),
        updatedAt: new Date()
      };
      setInventory(prev => [...prev, newMedicine]);

      return newId;
    } catch (err) {
      console.error('Error adding medicine:', err);
      setError(err.message);
      throw err;
    }
  };

  // Function to update medicine
  const updateMedicine = async (id, updateData) => {
    try {
      setError(null);
      const firebaseData = {
        ...updateData,
        ...(updateData.expiryDate && { expiryDate: new Date(updateData.expiryDate) }),
        ...(updateData.stock && { stock: parseInt(updateData.stock) }),
        ...(updateData.price && { price: parseFloat(updateData.price) })
      };

      await inventoryService.update(id, firebaseData);

      // Update local state immediately
      setInventory(prev =>
        prev.map(item =>
          item.id === id
            ? { ...item, ...firebaseData, updatedAt: new Date() }
            : item
        )
      );
    } catch (err) {
      console.error('Error updating medicine:', err);
      setError(err.message);
      throw err;
    }
  };

  // Function to delete medicine
  const deleteMedicine = async (id) => {
    try {
      setError(null);
      await inventoryService.delete(id);

      // Remove from local state immediately
      setInventory(prev => prev.filter(item => item.id !== id));
    } catch (err) {
      console.error('Error deleting medicine:', err);
      setError(err.message);
      throw err;
    }
  };

  const value = {
    inventory,
    loading,
    error,
    addStock,
    deductStock,
    checkStock,
    getLowStockItems,
    getExpiringItems,
    addMedicine,
    updateMedicine,
    deleteMedicine,
    validateInventoryItem,
    findInventoryItem,
    getSubstituteCandidates,
    getMappedSubstituteNames,
    getInventoryItemById,
    isItemExpired,
    // Utility functions
    clearError: () => setError(null)
  };

  return (
    <InventoryContext.Provider value={value}>
      {children}
    </InventoryContext.Provider>
  );
};