// Firebase services for pharmacy management system
import {
  collection,
  doc,
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  onSnapshot,
  Timestamp
} from 'firebase/firestore';
import { db } from '../firebase';

// Collection names
const COLLECTIONS = {
  INVENTORY: 'inventory',
  ORDERS: 'orders',
  SUPPLIERS: 'suppliers',
  CLINICS: 'clinics',
  PATIENTS: 'patients'
};

// ==================== INVENTORY SERVICES ====================

export const inventoryService = {
  // Get all inventory items
  async getAll() {
    try {
      const querySnapshot = await getDocs(collection(db, COLLECTIONS.INVENTORY));
      return querySnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
        // Convert Firestore Timestamp to Date
        expiryDate: doc.data().expiryDate?.toDate?.() || doc.data().expiryDate,
        createdAt: doc.data().createdAt?.toDate?.() || doc.data().createdAt,
        updatedAt: doc.data().updatedAt?.toDate?.() || doc.data().updatedAt
      }));
    } catch (error) {
      console.error('Error getting inventory:', error);
      throw error;
    }
  },

  // Get inventory item by ID
  async getById(id) {
    try {
      const docRef = doc(db, COLLECTIONS.INVENTORY, id);
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          ...data,
          expiryDate: data.expiryDate?.toDate?.() || data.expiryDate,
          createdAt: data.createdAt?.toDate?.() || data.createdAt,
          updatedAt: data.updatedAt?.toDate?.() || data.updatedAt
        };
      } else {
        throw new Error('Inventory item not found');
      }
    } catch (error) {
      console.error('Error getting inventory item:', error);
      throw error;
    }
  },

  // Add new inventory item
  async create(itemData) {
    try {
      const now = Timestamp.now();
      const docRef = await addDoc(collection(db, COLLECTIONS.INVENTORY), {
        ...itemData,
        createdAt: now,
        updatedAt: now
      });
      return docRef.id;
    } catch (error) {
      console.error('Error creating inventory item:', error);
      throw error;
    }
  },

  // Update inventory item
  async update(id, updateData) {
    try {
      const docRef = doc(db, COLLECTIONS.INVENTORY, id);
      await updateDoc(docRef, {
        ...updateData,
        updatedAt: Timestamp.now()
      });
    } catch (error) {
      console.error('Error updating inventory item:', error);
      throw error;
    }
  },

  // Delete inventory item
  async delete(id) {
    try {
      await deleteDoc(doc(db, COLLECTIONS.INVENTORY, id));
    } catch (error) {
      console.error('Error deleting inventory item:', error);
      throw error;
    }
  },

  // Add stock to existing item
  async addStock(id, quantity, batchData = null) {
    try {
      const item = await this.getById(id);
      const newStock = item.stock + quantity;

      let updateData = { stock: newStock };

      if (batchData) {
        const batches = item.batches || [];
        const existingBatchIndex = batches.findIndex(batch => batch.id === batchData.id);

        if (existingBatchIndex >= 0) {
          batches[existingBatchIndex].stock += quantity;
        } else {
          batches.push({
            id: batchData.id,
            expiryDate: batchData.expiryDate,
            stock: quantity
          });
        }
        updateData.batches = batches;
      }

      await this.update(id, updateData);
      return newStock;
    } catch (error) {
      console.error('Error adding stock:', error);
      throw error;
    }
  },

  // Deduct stock from item (FIFO)
  async deductStock(id, quantity) {
    try {
      const item = await this.getById(id);
      const newStock = Math.max(0, item.stock - quantity);

      let updateData = { stock: newStock };

      if (item.batches && item.batches.length > 0) {
        let remainingQuantity = quantity;
        const updatedBatches = [...item.batches];

        for (let i = 0; i < updatedBatches.length && remainingQuantity > 0; i++) {
          if (updatedBatches[i].stock > 0) {
            const deductAmount = Math.min(updatedBatches[i].stock, remainingQuantity);
            updatedBatches[i].stock -= deductAmount;
            remainingQuantity -= deductAmount;
          }
        }

        updateData.batches = updatedBatches;
      }

      await this.update(id, updateData);
      return newStock;
    } catch (error) {
      console.error('Error deducting stock:', error);
      throw error;
    }
  },

  // Get low stock items
  async getLowStock(threshold = 20) {
    try {
      const querySnapshot = await getDocs(
        query(collection(db, COLLECTIONS.INVENTORY),
        where('stock', '<=', threshold))
      );
      return querySnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
    } catch (error) {
      console.error('Error getting low stock items:', error);
      throw error;
    }
  },

  // Get expiring items
  async getExpiring(daysAhead = 30) {
    try {
      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + daysAhead);

      const querySnapshot = await getDocs(collection(db, COLLECTIONS.INVENTORY));
      return querySnapshot.docs
        .map(doc => ({
          id: doc.id,
          ...doc.data(),
          expiryDate: doc.data().expiryDate?.toDate?.() || doc.data().expiryDate
        }))
        .filter(item => {
          const expiryDate = new Date(item.expiryDate);
          return expiryDate <= futureDate;
        });
    } catch (error) {
      console.error('Error getting expiring items:', error);
      throw error;
    }
  },

  // Real-time listener for inventory changes
  subscribeToInventory(callback) {
    return onSnapshot(
      collection(db, COLLECTIONS.INVENTORY),
      (querySnapshot) => {
        const items = querySnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data(),
          expiryDate: doc.data().expiryDate?.toDate?.() || doc.data().expiryDate,
          createdAt: doc.data().createdAt?.toDate?.() || doc.data().createdAt,
          updatedAt: doc.data().updatedAt?.toDate?.() || doc.data().updatedAt
        }));
        callback(items);
      },
      (err) => {
        console.error('Inventory listener error:', err);
        callback([]);
      }
    );
  }
};

// ==================== ORDERS SERVICES ====================

export const ordersService = {
  // Get all orders
  async getAll() {
    try {
      const querySnapshot = await getDocs(collection(db, COLLECTIONS.ORDERS));
      return querySnapshot.docs
        .map(doc => ({
          id: doc.id,
          ...doc.data(),
          createdAt: doc.data().createdAt?.toDate?.() || doc.data().createdAt,
          updatedAt: doc.data().updatedAt?.toDate?.() || doc.data().updatedAt
        }))
        .sort((a, b) => {
          const ta = a.createdAt instanceof Date ? a.createdAt.getTime() : 0;
          const tb = b.createdAt instanceof Date ? b.createdAt.getTime() : 0;
          return tb - ta;
        });
    } catch (error) {
      console.error('Error getting orders:', error);
      throw error;
    }
  },

  // Get order by ID
  async getById(id) {
    try {
      const docRef = doc(db, COLLECTIONS.ORDERS, id);
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          ...data,
          createdAt: data.createdAt?.toDate?.() || data.createdAt,
          updatedAt: data.updatedAt?.toDate?.() || data.updatedAt
        };
      } else {
        throw new Error('Order not found');
      }
    } catch (error) {
      console.error('Error getting order:', error);
      throw error;
    }
  },

  // Create new order
  async create(orderData) {
    try {
      const now = Timestamp.now();
      const docRef = await addDoc(collection(db, COLLECTIONS.ORDERS), {
        ...orderData,
        createdAt: now,
        updatedAt: now
      });
      return docRef.id;
    } catch (error) {
      console.error('Error creating order:', error);
      throw error;
    }
  },

  // Update order
  async update(id, updateData) {
    try {
      const docRef = doc(db, COLLECTIONS.ORDERS, id);
      await updateDoc(docRef, {
        ...updateData,
        updatedAt: Timestamp.now()
      });
    } catch (error) {
      console.error('Error updating order:', error);
      throw error;
    }
  },

  // Delete order
  async delete(id) {
    try {
      await deleteDoc(doc(db, COLLECTIONS.ORDERS, id));
    } catch (error) {
      console.error('Error deleting order:', error);
      throw error;
    }
  },

  // Get orders by status — filters client-side to avoid composite index requirement
  async getByStatus(status) {
    try {
      const querySnapshot = await getDocs(collection(db, COLLECTIONS.ORDERS));
      return querySnapshot.docs
        .map(doc => ({
          id: doc.id,
          ...doc.data(),
          createdAt: doc.data().createdAt?.toDate?.() || doc.data().createdAt
        }))
        .filter(doc => doc.status === status)
        .sort((a, b) => {
          const ta = a.createdAt instanceof Date ? a.createdAt.getTime() : 0;
          const tb = b.createdAt instanceof Date ? b.createdAt.getTime() : 0;
          return tb - ta;
        });
    } catch (error) {
      console.error('Error getting orders by status:', error);
      throw error;
    }
  },

  // Real-time listener for orders — sorts client-side to avoid needing a composite index
  subscribeToOrders(callback) {
    return onSnapshot(
      collection(db, COLLECTIONS.ORDERS),
      (querySnapshot) => {
        const orders = querySnapshot.docs
          .map(doc => ({
            id: doc.id,
            ...doc.data(),
            createdAt: doc.data().createdAt?.toDate?.() || doc.data().createdAt,
            updatedAt: doc.data().updatedAt?.toDate?.() || doc.data().updatedAt
          }))
          .sort((a, b) => {
            const ta = a.createdAt instanceof Date ? a.createdAt.getTime() : 0;
            const tb = b.createdAt instanceof Date ? b.createdAt.getTime() : 0;
            return tb - ta;
          });
        callback(orders);
      },
      (err) => {
        console.error('Orders listener error:', err);
        callback([]);
      }
    );
  }
};

export const incomingPrescriptionService = {
  async updateStatus(id, pharmacyStatus) {
    const allowedStatuses = ['pending', 'received', 'preparing', 'dispensed', 'rejected'];
    if (!allowedStatuses.includes(pharmacyStatus)) {
      throw new Error(`Invalid pharmacy status: ${pharmacyStatus}`);
    }

    const docRef = doc(db, 'incoming_prescriptions', id);
    await updateDoc(docRef, {
      pharmacyStatus,
      status: pharmacyStatus,
      updatedAt: Timestamp.now()
    });
  },

  async updatePrescription(id, updateData) {
    const docRef = doc(db, 'incoming_prescriptions', id);
    await updateDoc(docRef, {
      ...updateData,
      updatedAt: Timestamp.now()
    });
  },

  subscribeToIncomingPrescriptions(callback) {
    // No orderBy — avoids requiring a composite Firestore index.
    // Sort client-side instead.
    const incomingQuery = collection(db, 'incoming_prescriptions');

    const normalizeItem = (item) => {
      const raw = item?.mapValue?.fields || item || {};
      return {
        name: raw?.medicine?.stringValue || raw?.medicine || raw?.name?.stringValue || raw?.name || 'Medication'
      };
    };

    const parseDateValue = (value) => {
      if (!value) return new Date();
      if (value instanceof Date) return value;
      if (value?.toDate) return value.toDate();
      return new Date(value);
    };

    const readValue = (value) => {
      if (value?.stringValue !== undefined) return value.stringValue;
      return value;
    };

    const getNested = (obj, path) => {
      return path.reduce((current, key) => {
        if (!current) return undefined;
        return readValue(current[key]);
      }, obj);
    };

    const resolvePatientName = (data) => {
      const explicitName = readValue(data.patientName);
      const originalFhir = data.originalFhirResource || {};
      const fhirDisplay = getNested(originalFhir, ['subject', 'display']) ||
        getNested(data, ['subject', 'display']);
      const patientReference = readValue(data.patientReference) ||
        getNested(originalFhir, ['subject', 'reference']) ||
        getNested(data, ['subject', 'reference']);

      if (explicitName && explicitName !== 'Unknown') return explicitName;
      if (fhirDisplay && fhirDisplay !== 'Unknown') return fhirDisplay;
      if (patientReference && patientReference !== 'Unknown') return patientReference;
      return 'Unknown';
    };

    return onSnapshot(incomingQuery, (querySnapshot) => {
      const incomingOrders = querySnapshot.docs
        .map(doc => {
          const data = doc.data();
          const createdAt = parseDateValue(data.createdAt);
          const timestamp = parseDateValue(data.timestamp);
          const dateObj = timestamp || createdAt;
          const rawItems = Array.isArray(data.items) ? data.items : [];

          const items = rawItems.map(normalizeItem);
          const rawStatus = data.pharmacyStatus?.stringValue || data.pharmacyStatus || 'pending';
          const status = rawStatus === 'pending' || rawStatus === 'received'
            ? 'Pending'
            : rawStatus === 'preparing'
            ? 'Processing'
            : rawStatus === 'dispensed'
            ? 'Completed'
            : rawStatus === 'rejected'
            ? 'Cancelled'
            : 'Pending';
          const medicationName = data.medicationName?.stringValue || data.medicationName || 'Medication';
          const dosageInstruction = data.dosageInstruction?.stringValue || data.dosageInstruction || '';
          const prescriber = data.prescriber?.stringValue || data.prescriber || '';

          return {
            id: doc.id,
            prescriptionId: data.prescriptionId?.stringValue || data.prescriptionId || doc.id,
            date: dateObj.toLocaleDateString(),
            time: dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            patientName: resolvePatientName(data),
            items: items.length ? items : [{ name: medicationName, dosage: dosageInstruction }],
            medicationName,
            dosageInstruction,
            prescriber,
            pharmacyStatus: rawStatus,
            total: 0,
            status,
            paymentMethod: data.paymentMethod?.stringValue || data.payment?.stringValue || 'N/A',
            pharmacist: prescriber,
            createdAt: dateObj,
            updatedAt: dateObj,
            isIncomingPrescription: true
          };
        })
        // Sort newest-first client-side (no Firestore index needed)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

      callback(incomingOrders);
    }, (err) => {
      console.error('Incoming prescriptions listener error:', err);
      callback([]);
    });
  }
};

// ==================== SUPPLIERS SERVICES ====================

export const suppliersService = {
  // Get all suppliers
  async getAll() {
    try {
      const querySnapshot = await getDocs(collection(db, COLLECTIONS.SUPPLIERS));
      return querySnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
        createdAt: doc.data().createdAt?.toDate?.() || doc.data().createdAt,
        updatedAt: doc.data().updatedAt?.toDate?.() || doc.data().updatedAt
      }));
    } catch (error) {
      console.error('Error getting suppliers:', error);
      throw error;
    }
  },

  // Get supplier by ID
  async getById(id) {
    try {
      const docRef = doc(db, COLLECTIONS.SUPPLIERS, id);
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          ...data,
          createdAt: data.createdAt?.toDate?.() || data.createdAt,
          updatedAt: data.updatedAt?.toDate?.() || data.updatedAt
        };
      } else {
        throw new Error('Supplier not found');
      }
    } catch (error) {
      console.error('Error getting supplier:', error);
      throw error;
    }
  },

  // Create new supplier
  async create(supplierData) {
    try {
      const now = Timestamp.now();
      const docRef = await addDoc(collection(db, COLLECTIONS.SUPPLIERS), {
        ...supplierData,
        createdAt: now,
        updatedAt: now
      });
      return docRef.id;
    } catch (error) {
      console.error('Error creating supplier:', error);
      throw error;
    }
  },

  // Update supplier
  async update(id, updateData) {
    try {
      const docRef = doc(db, COLLECTIONS.SUPPLIERS, id);
      await updateDoc(docRef, {
        ...updateData,
        updatedAt: Timestamp.now()
      });
    } catch (error) {
      console.error('Error updating supplier:', error);
      throw error;
    }
  },

  // Delete supplier
  async delete(id) {
    try {
      await deleteDoc(doc(db, COLLECTIONS.SUPPLIERS, id));
    } catch (error) {
      console.error('Error deleting supplier:', error);
      throw error;
    }
  },

  // Real-time listener for suppliers
  subscribeToSuppliers(callback) {
    return onSnapshot(
      collection(db, COLLECTIONS.SUPPLIERS),
      (querySnapshot) => {
        const suppliers = querySnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data(),
          createdAt: doc.data().createdAt?.toDate?.() || doc.data().createdAt,
          updatedAt: doc.data().updatedAt?.toDate?.() || doc.data().updatedAt
        }));
        callback(suppliers);
      },
      (err) => {
        console.error('Suppliers listener error:', err);
        callback([]);
      }
    );
  }
};

// ==================== CLINICS SERVICES ====================

export const clinicsService = {
  // Get all clinics
  async getAll() {
    try {
      const querySnapshot = await getDocs(collection(db, COLLECTIONS.CLINICS));
      return querySnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
        createdAt: doc.data().createdAt?.toDate?.() || doc.data().createdAt,
        updatedAt: doc.data().updatedAt?.toDate?.() || doc.data().updatedAt
      }));
    } catch (error) {
      console.error('Error getting clinics:', error);
      throw error;
    }
  },

  // Get clinic by ID
  async getById(id) {
    try {
      const docRef = doc(db, COLLECTIONS.CLINICS, id);
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          ...data,
          createdAt: data.createdAt?.toDate?.() || data.createdAt,
          updatedAt: data.updatedAt?.toDate?.() || data.updatedAt
        };
      } else {
        throw new Error('Clinic not found');
      }
    } catch (error) {
      console.error('Error getting clinic:', error);
      throw error;
    }
  },

  // Create new clinic
  async create(clinicData) {
    try {
      const now = Timestamp.now();
      const docRef = await addDoc(collection(db, COLLECTIONS.CLINICS), {
        ...clinicData,
        createdAt: now,
        updatedAt: now
      });
      return docRef.id;
    } catch (error) {
      console.error('Error creating clinic:', error);
      throw error;
    }
  },

  // Update clinic
  async update(id, updateData) {
    try {
      const docRef = doc(db, COLLECTIONS.CLINICS, id);
      await updateDoc(docRef, {
        ...updateData,
        updatedAt: Timestamp.now()
      });
    } catch (error) {
      console.error('Error updating clinic:', error);
      throw error;
    }
  },

  // Delete clinic
  async delete(id) {
    try {
      await deleteDoc(doc(db, COLLECTIONS.CLINICS, id));
    } catch (error) {
      console.error('Error deleting clinic:', error);
      throw error;
    }
  },

  // Real-time listener for clinics
  subscribeToClinics(callback) {
    return onSnapshot(
      collection(db, COLLECTIONS.CLINICS),
      (querySnapshot) => {
        const clinics = querySnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data(),
          createdAt: doc.data().createdAt?.toDate?.() || doc.data().createdAt,
          updatedAt: doc.data().updatedAt?.toDate?.() || doc.data().updatedAt
        }));
        callback(clinics);
      },
      (err) => {
        console.error('Clinics listener error:', err);
        callback([]);
      }
    );
  }
};

// ==================== BACKEND API SERVICES ====================

const BACKEND_API_BASE = process.env.REACT_APP_BACKEND_API_BASE_URL || '';

export const backendService = {
  async sendPrescriptionToPharmacy(prescriptionId) {
    const url = `${BACKEND_API_BASE}/api/prescriptions/${prescriptionId}/send-to-pharmacy/`;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        }
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to send prescription to pharmacy');
      }

      return await response.json();
    } catch (error) {
      console.error('Error sending prescription to pharmacy:', error);
      throw error;
    }
  }
};

// ==================== UTILITY FUNCTIONS ====================

export const initializeCollections = async () => {
  try {
    // Check if collections exist and have data
    const inventorySnapshot = await getDocs(collection(db, COLLECTIONS.INVENTORY));
    const ordersSnapshot = await getDocs(collection(db, COLLECTIONS.ORDERS));
    const suppliersSnapshot = await getDocs(collection(db, COLLECTIONS.SUPPLIERS));
    const clinicsSnapshot = await getDocs(collection(db, COLLECTIONS.CLINICS));

    // If collections are empty, you might want to seed with initial data
    // This is optional and depends on your requirements

    console.log('Firebase collections initialized successfully');
    return {
      inventoryCount: inventorySnapshot.size,
      ordersCount: ordersSnapshot.size,
      suppliersCount: suppliersSnapshot.size,
      clinicsCount: clinicsSnapshot.size
    };
  } catch (error) {
    console.error('Error initializing collections:', error);
    throw error;
  }
};
