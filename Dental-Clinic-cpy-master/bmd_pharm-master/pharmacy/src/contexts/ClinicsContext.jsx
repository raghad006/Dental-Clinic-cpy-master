import React, { createContext, useContext, useState, useEffect } from 'react';
import { clinicsService } from '../services/firebaseServices';

const ClinicsContext = createContext();

export const useClinics = () => {
  const context = useContext(ClinicsContext);
  if (!context) {
    throw new Error('useClinics must be used within a ClinicsProvider');
  }
  return context;
};

export const ClinicsProvider = ({ children }) => {
  const [clinics, setClinics] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [unsubscribeClinics, setUnsubscribeClinics] = useState(null);

  // Initialize clinics data
  useEffect(() => {
    setLoading(true);
    setError(null);

    // Use only the real-time listener — no need for getAll() separately
    const unsubscribe = clinicsService.subscribeToClinics((updatedClinics) => {
      setClinics(updatedClinics);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Create new clinic
  const createClinic = async (clinicData) => {
    try {
      setError(null);
      const newId = await clinicsService.create(clinicData);
      return newId;
      // real-time listener will update state automatically
    } catch (err) {
      console.error('Error creating clinic:', err);
      setError(err.message);
      throw err;
    }
  };

  // Update clinic
  const updateClinic = async (id, updateData) => {
    try {
      setError(null);
      await clinicsService.update(id, updateData);

      // Update local state immediately
      setClinics(prev =>
        prev.map(clinic =>
          clinic.id === id
            ? { ...clinic, ...updateData, updatedAt: new Date() }
            : clinic
        )
      );
    } catch (err) {
      console.error('Error updating clinic:', err);
      setError(err.message);
      throw err;
    }
  };

  // Delete clinic
  const deleteClinic = async (id) => {
    try {
      setError(null);
      await clinicsService.delete(id);

      // Remove from local state immediately
      setClinics(prev => prev.filter(clinic => clinic.id !== id));
    } catch (err) {
      console.error('Error deleting clinic:', err);
      setError(err.message);
      throw err;
    }
  };

  // Get clinic by ID
  const getClinicById = async (id) => {
    try {
      return await clinicsService.getById(id);
    } catch (err) {
      console.error('Error getting clinic:', err);
      setError(err.message);
      throw err;
    }
  };

  // Connect new clinic
  const connectClinic = async (clinicData) => {
    try {
      setError(null);

      const defaultClinicData = {
        status: 'active',
        subscription: 'Trial',
        joinedDate: new Date().toISOString().split('T')[0],
        totalOrders: 0,
        monthlyOrders: 0,
        ...clinicData, // spread last so user values win
      };

      return await createClinic(defaultClinicData);
    } catch (err) {
      console.error('Error connecting clinic:', err);
      setError(err.message);
      throw err;
    }
  };

  // Approve clinic connection
  const approveClinic = async (id) => {
    try {
      setError(null);
      await updateClinic(id, { status: 'active' });
    } catch (err) {
      console.error('Error approving clinic:', err);
      setError(err.message);
      throw err;
    }
  };

  // Reject clinic connection
  const rejectClinic = async (id) => {
    try {
      setError(null);
      await updateClinic(id, { status: 'rejected' });
    } catch (err) {
      console.error('Error rejecting clinic:', err);
      setError(err.message);
      throw err;
    }
  };

  const value = {
    clinics,
    loading,
    error,
    createClinic,
    updateClinic,
    deleteClinic,
    getClinicById,
    connectClinic,
    approveClinic,
    rejectClinic,
    clearError: () => setError(null)
  };

  return (
    <ClinicsContext.Provider value={value}>
      {children}
    </ClinicsContext.Provider>
  );
};