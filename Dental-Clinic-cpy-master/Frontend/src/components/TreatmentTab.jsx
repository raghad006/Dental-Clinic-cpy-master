import React, { useState, useEffect } from "react";
import { Plus, Edit2, History, Clock, X, Save, Trash2 } from "lucide-react";

// Local storage keys
const LOCAL_STORAGE_KEYS = {
  TREATMENT_PLANS: `treatment_plans_${window.location.pathname}`,
  LAST_SAVE_TIME: `treatment_last_save_${window.location.pathname}`,
  AUTO_SAVE: 'treatment_auto_save_enabled'
};

// Auto-save configuration
const AUTO_SAVE_CONFIG = {
  ENABLED: true,
  INTERVAL: 30000, // 30 seconds
  DEBOUNCE_TIME: 2000 // 2 seconds
};

const getPreciseDateTime = () => new Date().toLocaleString();

// Local storage service
const TreatmentStorage = {
  saveTreatmentPlans: (patientId, plans) => {
    try {
      const storageData = {
        patientId,
        plans,
        timestamp: new Date().toISOString(),
        count: plans.length
      };
      
      localStorage.setItem(LOCAL_STORAGE_KEYS.TREATMENT_PLANS, JSON.stringify(storageData));
      localStorage.setItem(LOCAL_STORAGE_KEYS.LAST_SAVE_TIME, new Date().toISOString());
      
      console.log('Treatment plans saved to local storage:', storageData);
      return true;
    } catch (error) {
      console.error('Error saving to local storage:', error);
      return false;
    }
  },

  loadTreatmentPlans: (patientId) => {
    try {
      const savedData = localStorage.getItem(LOCAL_STORAGE_KEYS.TREATMENT_PLANS);
      if (!savedData) return null;
      
      const parsedData = JSON.parse(savedData);
      
      // Check if data is for current patient
      if (parsedData.patientId !== patientId) {
        console.log('Local storage data is for different patient, clearing...');
        TreatmentStorage.clearTreatmentPlans();
        return null;
      }
      
      // Check if data is too old (more than 7 days)
      const savedTime = new Date(parsedData.timestamp);
      const currentTime = new Date();
      const daysDiff = (currentTime - savedTime) / (1000 * 60 * 60 * 24);
      
      if (daysDiff > 7) {
        console.log('Local storage data is too old, clearing...');
        TreatmentStorage.clearTreatmentPlans();
        return null;
      }
      
      console.log('Loaded treatment plans from local storage:', parsedData);
      return parsedData.plans || [];
    } catch (error) {
      console.error('Error loading from local storage:', error);
      return null;
    }
  },

  clearTreatmentPlans: () => {
    localStorage.removeItem(LOCAL_STORAGE_KEYS.TREATMENT_PLANS);
    localStorage.removeItem(LOCAL_STORAGE_KEYS.LAST_SAVE_TIME);
  },

  isAutoSaveEnabled: () => {
    try {
      const enabled = localStorage.getItem(LOCAL_STORAGE_KEYS.AUTO_SAVE);
      return enabled === null ? true : JSON.parse(enabled);
    } catch (error) {
      return true;
    }
  },

  setAutoSaveEnabled: (enabled) => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEYS.AUTO_SAVE, JSON.stringify(enabled));
    } catch (error) {
      console.error('Error setting auto-save:', error);
    }
  },

  getLastSaveTime: () => {
    try {
      return localStorage.getItem(LOCAL_STORAGE_KEYS.LAST_SAVE_TIME);
    } catch (error) {
      return null;
    }
  }
};

export default function TreatmentTab({ patient, setPatient }) {
    const [showAdd, setShowAdd] = useState(false);
    const [formData, setFormData] = useState({});
    const [editItem, setEditItem] = useState(null);
    const [modal, setModal] = useState(null);
    const [autoSaveEnabled, setAutoSaveEnabled] = useState(TreatmentStorage.isAutoSaveEnabled());
    const [lastSaveTime, setLastSaveTime] = useState(TreatmentStorage.getLastSaveTime());
    const [saveStatus, setSaveStatus] = useState('idle');
    const [unsavedChanges, setUnsavedChanges] = useState(false);
    const [autoSaveTimer, setAutoSaveTimer] = useState(null);

    // Export treatment plans - MOVED INSIDE COMPONENT
    const exportTreatmentPlans = () => {
      try {
        const exportData = {
          patientId: patient?.patient_id,
          patientName: patient?.name,
          exportDate: new Date().toISOString(),
          treatmentPlans: patient?.treatmentPlans || []
        };
        
        const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `treatment-plans-${patient?.patient_id || 'export'}-${new Date().toISOString().split('T')[0]}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        alert('Treatment plans exported successfully!');
        return true;
      } catch (error) {
        console.error('Error exporting treatment plans:', error);
        alert('Failed to export treatment plans.');
        return false;
      }
    };

    // Initialize treatment plans from local storage
    useEffect(() => {
        if (patient?.patient_id) {
            const savedPlans = TreatmentStorage.loadTreatmentPlans(patient.patient_id);
            if (savedPlans && savedPlans.length > 0) {
                // Merge with existing patient data
                setPatient(prev => ({
                    ...prev,
                    treatmentPlans: savedPlans
                }));
                console.log('Restored treatment plans from local storage');
            }
        }
    }, [patient?.patient_id, setPatient]);

    // Auto-save when treatment plans change
    useEffect(() => {
        if (!autoSaveEnabled || !patient?.patient_id || !unsavedChanges) return;
        
        // Clear existing timer
        if (autoSaveTimer) {
            clearTimeout(autoSaveTimer);
        }
        
        // Set new timer
        const timer = setTimeout(() => {
            saveToLocalStorage();
        }, AUTO_SAVE_CONFIG.DEBOUNCE_TIME);
        
        setAutoSaveTimer(timer);
        
        // Cleanup
        return () => {
            if (autoSaveTimer) {
                clearTimeout(autoSaveTimer);
            }
        };
    }, [patient?.treatmentPlans, autoSaveEnabled, patient?.patient_id, unsavedChanges]);

    // Set up auto-save interval
    useEffect(() => {
        if (!autoSaveEnabled) return;
        
        const interval = setInterval(() => {
            if (unsavedChanges) {
                saveToLocalStorage();
            }
        }, AUTO_SAVE_CONFIG.INTERVAL);
        
        return () => clearInterval(interval);
    }, [autoSaveEnabled, unsavedChanges]);

    // Save to local storage
    const saveToLocalStorage = () => {
        if (!patient?.patient_id) return;
        
        setSaveStatus('saving');
        
        const success = TreatmentStorage.saveTreatmentPlans(
            patient.patient_id, 
            patient.treatmentPlans || []
        );
        
        if (success) {
            setSaveStatus('saved');
            setUnsavedChanges(false);
            setLastSaveTime(new Date().toISOString());
            
            // Clear status after 3 seconds
            setTimeout(() => setSaveStatus('idle'), 3000);
        } else {
            setSaveStatus('error');
        }
    };

    // Manual save
    const handleManualSave = () => {
        saveToLocalStorage();
    };

    // Toggle auto-save
    const toggleAutoSave = () => {
        const newState = !autoSaveEnabled;
        setAutoSaveEnabled(newState);
        TreatmentStorage.setAutoSaveEnabled(newState);
    };

    // Clear local storage
    const clearLocalStorage = () => {
        if (window.confirm('Clear all locally saved treatment plans? This cannot be undone.')) {
            TreatmentStorage.clearTreatmentPlans();
            setLastSaveTime(null);
            alert('Local storage cleared.');
        }
    };

    const handleAddEdit = () => {
        const newItem = {
            ...formData,
            id: editItem ? patient.treatmentPlans[editItem.index].id : Date.now(),
            date: getPreciseDateTime(),
            history: editItem
                ? [...(patient.treatmentPlans[editItem.index].history || []), { 
                    ...patient.treatmentPlans[editItem.index], 
                    editDate: getPreciseDateTime(),
                    editedBy: 'User'
                }]
                : [],
            status: formData.status || "Scheduled",
            createdBy: 'User',
            lastModified: new Date().toISOString()
        };

        const updatedPlans = editItem
            ? patient.treatmentPlans.map((item, idx) => idx === editItem.index ? newItem : item)
            : [...(patient.treatmentPlans || []), newItem];

        setPatient({ ...patient, treatmentPlans: updatedPlans });
        setFormData({});
        setEditItem(null);
        setShowAdd(false);
        setUnsavedChanges(true);
    };

    const handleEditSetup = (index) => {
        setEditItem({ index });
        setFormData(patient.treatmentPlans[index]);
        setShowAdd(true);
    };

    const handleDeletePlan = (index) => {
        if (window.confirm('Delete this treatment plan?')) {
            const updatedPlans = patient.treatmentPlans.filter((_, idx) => idx !== index);
            setPatient({ ...patient, treatmentPlans: updatedPlans });
            setUnsavedChanges(true);
        }
    };

    const HistoryModal = ({ item }) => (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl p-6 space-y-4">
                <div className="flex justify-between items-center border-b pb-2">
                    <h2 className="text-2xl font-bold">Treatment Plan History</h2>
                    <button onClick={()=>setModal(null)} className="p-2 hover:bg-gray-100 rounded-full"><X className="w-5 h-5"/></button>
                </div>
                <h3 className="text-lg font-semibold flex items-center"><Clock className="w-5 h-5 mr-2 text-blue-500"/>Current Version ({item.date})</h3>
                <p className="border p-3 rounded-lg bg-blue-50">{item.text} | Status: {item.status}</p>
                <h3 className="text-lg font-semibold mt-4">Edit History ({item.history?.length || 0})</h3>
                <div className="max-h-96 overflow-y-auto space-y-3">
                    {item.history?.length > 0 ? item.history.map((h, idx)=>(
                        <div key={idx} className="border-l-4 border-gray-300 p-3 bg-gray-50 rounded-r-lg">
                            <p className="text-sm text-gray-500 font-medium flex items-center"><Clock className="w-3 h-3 mr-1"/>Recorded: {h.date} (Edited: {h.editDate})</p>
                            <p>{h.text} | Status: {h.status}</p>
                        </div>
                    )) : <p className="text-gray-500">No previous edits.</p>}
                </div>
                <div className="flex justify-end pt-4">
                    <button onClick={()=>setModal(null)} className="px-4 py-2 border rounded-lg hover:bg-gray-100">Close</button>
                </div>
            </div>
        </div>
    );

    return (
        <div className="space-y-4 p-4">
            {/* Save Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4 p-3 bg-gray-50 rounded-lg">
                <div className="flex items-center gap-2">
                    <button 
                        onClick={handleManualSave}
                        className="flex items-center gap-2 px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
                    >
                        <Save size={14} />
                        Save to Local Storage
                    </button>
                    
                    <button 
                        onClick={toggleAutoSave}
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm ${autoSaveEnabled ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-700'}`}
                    >
                        Auto-save: {autoSaveEnabled ? 'ON' : 'OFF'}
                    </button>
                    
                    <button 
                        onClick={exportTreatmentPlans}
                        className="flex items-center gap-2 px-3 py-1.5 bg-purple-100 text-purple-700 rounded-lg hover:bg-purple-200 text-sm"
                    >
                        Export Plans
                    </button>
                </div>
                
                <div className="flex items-center gap-3">
                    {lastSaveTime && (
                        <span className="text-xs text-gray-500">
                            Last save: {new Date(lastSaveTime).toLocaleTimeString()}
                        </span>
                    )}
                    
                    {unsavedChanges && (
                        <span className="text-xs text-amber-600 font-medium flex items-center gap-1">
                            <span className="w-2 h-2 bg-amber-500 rounded-full animate-pulse"></span>
                            Unsaved changes
                        </span>
                    )}
                </div>
            </div>

            {/* Save Status Indicator */}
            {saveStatus === 'saving' && (
                <div className="fixed bottom-4 right-4 bg-blue-100 text-blue-800 px-4 py-2 rounded-lg shadow-lg flex items-center gap-2 text-sm">
                    <div className="w-3 h-3 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                    Saving...
                </div>
            )}
            
            {saveStatus === 'saved' && (
                <div className="fixed bottom-4 right-4 bg-green-100 text-green-800 px-4 py-2 rounded-lg shadow-lg text-sm">
                    ✓ Saved to local storage
                </div>
            )}

            {/* Main Content */}
            <button 
                onClick={()=>{setShowAdd(true); setEditItem(null); setFormData({});}} 
                className="bg-blue-600 text-white px-4 py-2 rounded-xl flex items-center hover:bg-blue-700 transition-colors"
            >
                <Plus className="w-4 h-4 mr-1"/>Add New Treatment Plan
            </button>

            {showAdd && (
                <div className="p-4 border rounded-xl bg-gray-50 space-y-3 shadow-sm">
                    <h3 className="font-semibold text-gray-700">
                        {editItem ? 'Edit Treatment Plan' : 'New Treatment Plan'}
                    </h3>
                    
                    <textarea 
                        placeholder="Treatment plan details..." 
                        className="w-full border rounded-xl p-4 focus:ring-2 focus:ring-blue-500 focus:border-transparent" 
                        rows={3} 
                        value={formData.text||""} 
                        onChange={e=>setFormData({...formData,text:e.target.value})}
                    />
                    
                    <select 
                        className="border rounded-xl p-2 text-sm w-full focus:ring-2 focus:ring-blue-500 focus:border-transparent" 
                        value={formData.status||"Scheduled"} 
                        onChange={e=>setFormData({...formData,status:e.target.value})}
                    >
                        <option value="Scheduled">Scheduled</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Completed">Completed</option>
                        <option value="Cancelled">Cancelled</option>
                    </select>
                    
                    <div className="flex justify-end space-x-2 pt-2">
                        <button 
                            onClick={()=>{setShowAdd(false); setEditItem(null); setFormData({});}} 
                            className="px-4 py-2 border rounded-xl hover:bg-gray-100 transition-colors"
                        >
                            Cancel
                        </button>
                        <button 
                            onClick={handleAddEdit} 
                            className={`px-4 py-2 rounded-xl transition-colors ${formData.text?"bg-blue-600 hover:bg-blue-700 text-white":"bg-gray-300 cursor-not-allowed text-gray-500"}`} 
                            disabled={!formData.text}
                        >
                            {editItem?"Update Plan":"Save Plan"}
                        </button>
                    </div>
                </div>
            )}

            {/* Treatment Plans List */}
            <div className="space-y-4">
                {(patient?.treatmentPlans || []).length === 0 ? (
                    <div className="text-center py-8 text-gray-500 border-2 border-dashed border-gray-200 rounded-xl">
                        <p>No treatment plans yet</p>
                        <p className="text-sm mt-1">Click "Add New Treatment Plan" to get started</p>
                    </div>
                ) : (
                    (patient?.treatmentPlans || []).map((plan, idx)=>(
                        <div 
                            key={plan.id || idx} 
                            className={`border-l-4 ${plan.status==='Completed'?'border-green-500':plan.status==='In Progress'?'border-yellow-500':'border-blue-500'} p-4 bg-white rounded-r-xl shadow-sm hover:shadow-md transition-shadow`}
                        >
                            <div className="flex justify-between items-start">
                                <div className="flex-1 mr-4">
                                    <p className="text-sm text-gray-500 flex items-center mb-1">
                                        <Clock className="w-3 h-3 mr-1"/>{plan.date}
                                    </p>
                                    <p className="font-semibold text-gray-800 mb-2">{plan.text}</p>
                                    <div className="flex items-center gap-2">
                                        <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${plan.status==='Completed'?'bg-green-100 text-green-800':plan.status==='In Progress'?'bg-yellow-100 text-yellow-800':'bg-blue-100 text-blue-800'}`}>
                                            {plan.status}
                                        </span>
                                        {plan.history?.length > 0 && (
                                            <span className="text-xs text-gray-500">
                                                {plan.history.length} edit{plan.history.length !== 1 ? 's' : ''}
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <div className="flex space-x-2">
                                    <button 
                                        onClick={()=>setModal({type:'history', data:plan, index:idx})}
                                        className="p-1 hover:bg-blue-50 rounded"
                                        title="View History"
                                    >
                                        <History className="w-4 h-4 text-gray-500 hover:text-blue-500"/>
                                    </button>
                                    <button 
                                        onClick={()=>handleEditSetup(idx)}
                                        className="p-1 hover:bg-blue-50 rounded"
                                        title="Edit"
                                    >
                                        <Edit2 className="w-4 h-4 text-gray-500 hover:text-blue-500"/>
                                    </button>
                                    <button 
                                        onClick={()=>handleDeletePlan(idx)}
                                        className="p-1 hover:bg-red-50 rounded"
                                        title="Delete"
                                    >
                                        <Trash2 className="w-4 h-4 text-gray-500 hover:text-red-500"/>
                                    </button>
                                </div>
                            </div>
                        </div>
                    ))
                )}
            </div>

            {modal?.type==='history' && <HistoryModal item={modal.data}/>}

            {/* Storage Info Footer */}
            <div className="mt-6 pt-4 border-t border-gray-200 text-xs text-gray-500">
                <p className="flex items-center justify-between">
                    <span>
                        <span className="font-medium">Local Storage:</span> 
                        <span className={`ml-1 ${autoSaveEnabled ? 'text-green-600' : 'text-gray-600'}`}>
                            {autoSaveEnabled ? 'Auto-save enabled' : 'Auto-save disabled'}
                        </span>
                    </span>
                    <button 
                        onClick={clearLocalStorage}
                        className="text-red-600 hover:text-red-800 hover:underline"
                    >
                        Clear Local Storage
                    </button>
                </p>
                <p className="mt-1">
                    Data is automatically saved every 30 seconds. Changes are preserved even if you reload the page.
                </p>
            </div>
        </div>
    );
}