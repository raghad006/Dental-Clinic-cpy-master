import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../firebase';
import {
  collection, onSnapshot, updateDoc, doc,
  serverTimestamp, query, orderBy,
} from 'firebase/firestore';
import Header from '../components/Header';
import Sidebar from '../components/Sidebar';

// Must match the IDs used in PrescriptionApprovalPage
const BRANCH_MAP = {
  pharmacy_october: { name: 'October Branch',       address: '6th of October City, Giza' },
  pharmacy_zayed:   { name: 'Sheikh Zayed Branch',  address: 'Sheikh Zayed City, Giza'   },
};

// Resolve prescriber name from all possible Firestore field locations
const resolvePrescriber = (rx) => {
  // Direct field set by services.py _firestore_document_for_medication_request
  if (rx.prescriber && rx.prescriber !== 'Unknown Prescriber' && rx.prescriber !== 'Unknown') {
    return rx.prescriber;
  }
  // Inside the original FHIR resource
  const fhirDisplay = rx.originalFhirResource?.requester?.display;
  if (fhirDisplay && fhirDisplay !== 'Unknown') return fhirDisplay;
  // Fallback to reference string
  const fhirRef = rx.originalFhirResource?.requester?.reference;
  if (fhirRef) return fhirRef.replace('Practitioner/', 'Dr. #');
  return 'Clinic Doctor';
};

const resolvePatientName = (rx) => {
  if (rx.patientName && rx.patientName !== 'Unknown') return rx.patientName;
  const d = rx.originalFhirResource?.subject?.display;
  if (d && d !== 'Unknown') return d;
  return rx.patientReference?.replace('Patient/', 'Patient #') || 'Unknown Patient';
};

const statusBadge = (status) => ({
  pending:                { bg: 'bg-yellow-100', text: 'text-yellow-800', label: 'Pending'                },
  received:               { bg: 'bg-blue-100',   text: 'text-blue-800',   label: 'Received'               },
  dispensed:              { bg: 'bg-green-100',  text: 'text-green-800',  label: 'Dispensed'              },
  substitution_suggested: { bg: 'bg-orange-100', text: 'text-orange-800', label: 'Substitution Suggested' },
  rejected:               { bg: 'bg-red-100',    text: 'text-red-800',    label: 'Rejected'               },
}[status] || { bg: 'bg-yellow-100', text: 'text-yellow-800', label: 'Pending' });

export default function PharmacistView() {
  const navigate = useNavigate();

  // Read branch from session
  const branchId   = sessionStorage.getItem('pharmacy_branch')      || '';
  const branchName = sessionStorage.getItem('pharmacy_branch_name') || 'Unknown Branch';

  const [prescriptions, setPrescriptions]   = useState([]);
  const [loading, setLoading]               = useState(true);
  const [activeTab, setActiveTab]           = useState('approved');
  const [selectedRx, setSelectedRx]         = useState(null);
  const [substituteModal, setSubstituteModal] = useState(false);
  const [substituteMedicine, setSubstituteMedicine] = useState('');

  // Redirect to login if no branch in session
  useEffect(() => {
    if (!branchId) navigate('/login');
  }, [branchId, navigate]);

  // Real-time Firestore listener
  useEffect(() => {
    if (!branchId) return;
    const q = query(collection(db, 'incoming_prescriptions'), orderBy('createdAt', 'desc'));
    return onSnapshot(q, (snap) => {
      setPrescriptions(snap.docs.map(d => ({
        id: d.id,
        ...d.data(),
        timestamp: d.data().timestamp?.toDate?.() || d.data().createdAt?.toDate?.() || new Date(),
      })));
      setLoading(false);
    });
  }, [branchId]);

  const handleLogout = () => {
    sessionStorage.removeItem('pharmacy_branch');
    sessionStorage.removeItem('pharmacy_branch_name');
    navigate('/login');
  };

  const handleDispense = async (id) => {
    try {
      await updateDoc(doc(db, 'incoming_prescriptions', id), {
        pharmacyStatus: 'dispensed',
        dispensedAt: serverTimestamp(),
        dispensedBy: `Pharmacist — ${branchName}`,
      });
    } catch { alert('Failed to update status'); }
  };

  const handleSubstituteConfirm = async () => {
    if (!substituteMedicine.trim()) { alert('Enter a substitute medicine name'); return; }
    try {
      await updateDoc(doc(db, 'incoming_prescriptions', selectedRx.id), {
        pharmacyStatus: 'substitution_suggested',
        substituteMedicine,
        substitutionNotes: `Original: ${selectedRx.medicationName}. Suggested: ${substituteMedicine}`,
        updatedAt: serverTimestamp(),
      });
      // Do not notify Django — substitution stays local in Firestore
      setSubstituteModal(false); setSubstituteMedicine(''); setSelectedRx(null);
    } catch { alert('Failed to suggest substitution'); }
  };

  // Filter by branch: only show prescriptions where selectedPharmacy matches this branch
  const branchKey = `pharmacy_${branchId}`; // e.g. "pharmacy_october"
  const branchPrescriptions = prescriptions.filter(
    rx => rx.selectedPharmacy === branchKey
  );

  const isApproved = (rx) =>
    rx.patientApprovalStatus === 'approved' || rx.approvalStatus === 'approved';

  const displayed = activeTab === 'approved'
    ? branchPrescriptions.filter(isApproved)
    : branchPrescriptions;

  const approvedCount = branchPrescriptions.filter(isApproved).length;

  if (!branchId) return null;

  return (
    <div className="flex h-screen bg-gray-100">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        <Header />
        <main className="flex-1 overflow-x-hidden overflow-y-auto p-6">
          <div className="container mx-auto">

            {/* Page header */}
            <div className="flex justify-between items-start mb-6 flex-wrap gap-3">
              <div>
                <h1 className="text-3xl font-bold text-gray-800">Pharmacist View</h1>
                <div className="flex items-center gap-2 mt-1">
                  <span className="bg-blue-100 text-blue-700 text-xs font-bold px-3 py-1 rounded-full">
                    📍 {branchName}
                  </span>
                  <button onClick={handleLogout} className="text-xs text-gray-400 hover:text-red-500 underline">
                    Switch Branch
                  </button>
                </div>
              </div>
              <div className="flex gap-3">
                <div className="bg-white px-4 py-2 rounded-lg shadow text-center">
                  <p className="text-xs text-gray-400">This Branch</p>
                  <p className="text-xl font-bold text-blue-600">{branchPrescriptions.length}</p>
                </div>
                <div className="bg-emerald-50 border border-emerald-200 px-4 py-2 rounded-lg shadow text-center">
                  <p className="text-xs text-emerald-500">Approved</p>
                  <p className="text-xl font-bold text-emerald-600">{approvedCount}</p>
                </div>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex gap-2 mb-6">
              <button onClick={() => setActiveTab('approved')}
                className={`px-5 py-2 rounded-xl font-semibold text-sm transition-all ${activeTab === 'approved' ? 'bg-emerald-600 text-white shadow' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
                ✅ Patient Approved ({approvedCount})
              </button>
              <button onClick={() => setActiveTab('all')}
                className={`px-5 py-2 rounded-xl font-semibold text-sm transition-all ${activeTab === 'all' ? 'bg-blue-600 text-white shadow' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
                📋 All for This Branch ({branchPrescriptions.length})
              </button>
            </div>

            {loading ? (
              <div className="text-center py-10">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"/>
                <p className="mt-4 text-gray-600">Loading prescriptions…</p>
              </div>
            ) : displayed.length === 0 ? (
              <div className="bg-white rounded-xl shadow p-10 text-center">
                <div className="text-gray-300 text-6xl mb-4">📋</div>
                <h2 className="text-xl font-semibold text-gray-600">
                  {activeTab === 'approved' ? 'No approved prescriptions for this branch yet' : 'No prescriptions for this branch yet'}
                </h2>
                <p className="text-gray-400 mt-2 text-sm">
                  Only prescriptions where the patient selected <strong>{branchName}</strong> will appear here.
                </p>
              </div>
            ) : (
              <div className="grid gap-4">
                {displayed.map((rx) => {
                  const badge      = statusBadge(rx.pharmacyStatus);
                  const approved   = isApproved(rx);
                  const branchInfo = BRANCH_MAP[rx.selectedPharmacy];

                  return (
                    <div key={rx.id} className={`bg-white rounded-xl shadow-md p-6 hover:shadow-lg transition-shadow border-l-4 ${approved ? 'border-emerald-400' : 'border-gray-200'}`}>
                      <div className="flex justify-between items-start flex-wrap gap-4">
                        <div className="flex-1 min-w-0">

                          {/* Status badges */}
                          <div className="flex flex-wrap items-center gap-2 mb-3">
                            <span className={`px-3 py-1 rounded-full text-xs font-semibold ${badge.bg} ${badge.text}`}>
                              {badge.label}
                            </span>
                            {approved && (
                              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">
                                ✓ Patient Approved
                              </span>
                            )}
                            <span className="text-xs text-gray-400">
                              {rx.timestamp?.toLocaleString?.() || 'Just now'}
                            </span>
                          </div>

                          {/* Medications heading — show all if array exists, else single name */}
                          <div className="mb-3">
                            {rx.medications && rx.medications.length > 0 ? (
                              <div>
                                <p className="text-xs text-gray-400 font-medium mb-2">
                                  💊 Medications ({rx.medications.length})
                                </p>
                                <div className="space-y-1">
                                  {rx.medications.map((med, i) => (
                                    <div key={i} className="flex items-center gap-2 bg-blue-50 border border-blue-100 rounded-lg px-3 py-1.5">
                                      <span className="w-5 h-5 bg-blue-600 text-white text-[10px] font-black rounded-full flex items-center justify-center flex-shrink-0">
                                        {i + 1}
                                      </span>
                                      <span className="font-semibold text-gray-800 text-sm">{med.name}</span>
                                      {med.dosage && (
                                        <span className="text-xs text-gray-400 ml-auto">{med.dosage}</span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ) : (
                              <h3 className="text-lg font-bold text-gray-800">
                                💊 {rx.medicationName || 'Unknown Medication'}
                              </h3>
                            )}
                          </div>

                          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
                            <div>
                              <p className="text-xs text-gray-400 font-medium">Patient</p>
                              <p className="font-semibold text-gray-800">{resolvePatientName(rx)}</p>
                            </div>
                            <div>
                              <p className="text-xs text-gray-400 font-medium">Dosage</p>
                              <p className="font-semibold text-gray-800">{rx.dosageInstruction || rx.dosage || 'As directed'}</p>
                            </div>
                            <div>
                              <p className="text-xs text-gray-400 font-medium">Prescriber</p>
                              <p className="font-semibold text-gray-800">{resolvePrescriber(rx)}</p>
                            </div>
                            {branchInfo && (
                              <div className="col-span-2 md:col-span-3">
                                <p className="text-xs text-gray-400 font-medium">📍 Pickup Branch</p>
                                <p className="font-bold text-emerald-700">{branchInfo.name}</p>
                                <p className="text-xs text-gray-400">{branchInfo.address}</p>
                              </div>
                            )}
                            {rx.approvedAt && (
                              <div>
                                <p className="text-xs text-gray-400 font-medium">Approved At</p>
                                <p className="font-semibold text-gray-700 text-xs">
                                  {rx.approvedAt?.toDate?.()?.toLocaleString?.() || String(rx.approvedAt)}
                                </p>
                              </div>
                            )}
                          </div>

                          {rx.pharmacyStatus === 'substitution_suggested' && (
                            <div className="mt-3 p-3 bg-orange-50 border border-orange-200 rounded-lg text-sm text-orange-800">
                              <strong>Substitution:</strong> {rx.substituteMedicine}
                            </div>
                          )}
                          {rx.pharmacyStatus === 'dispensed' && (
                            <div className="mt-3 p-3 bg-green-50 border border-green-200 rounded-lg text-sm text-green-800">
                              ✅ Dispensed by {rx.dispensedBy} at {rx.dispensedAt?.toDate?.()?.toLocaleString?.()}
                            </div>
                          )}
                        </div>

                        {/* Actions */}
                        <div className="flex flex-col gap-2 min-w-[140px]">
                          {(rx.pharmacyStatus === 'pending' || rx.pharmacyStatus === 'received') && (
                            <>
                              <button onClick={() => handleDispense(rx.id)}
                                className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm font-semibold">
                                ✅ Dispense
                              </button>
                              <button onClick={() => { setSelectedRx(rx); setSubstituteModal(true); }}
                                className="px-4 py-2 bg-yellow-500 text-white rounded-lg hover:bg-yellow-600 text-sm font-semibold">
                                🔄 Substitute
                              </button>
                            </>
                          )}
                          {rx.pharmacyStatus === 'substitution_suggested' && (
                            <button onClick={() => handleDispense(rx.id)}
                              className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm font-semibold">
                              ✅ Accept & Dispense
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Substitute modal */}
      {substituteModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 max-w-md w-full mx-4 shadow-2xl">
            <h2 className="text-xl font-bold text-gray-800 mb-4">Apply Substitution</h2>
            <p className="text-sm text-gray-500 mb-1">Original:</p>
            <p className="font-semibold text-gray-800 mb-4">{selectedRx?.medicationName}</p>
            <label className="block text-sm font-medium text-gray-700 mb-2">Substitute Medicine</label>
            <input type="text" value={substituteMedicine} onChange={e => setSubstituteMedicine(e.target.value)}
              placeholder="Enter substitute medicine…"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 mb-4"/>
            <div className="flex gap-3">
              <button onClick={() => { setSubstituteModal(false); setSubstituteMedicine(''); setSelectedRx(null); }}
                className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300">Cancel</button>
              <button onClick={handleSubstituteConfirm}
                className="flex-1 px-4 py-2 bg-yellow-500 text-white rounded-lg hover:bg-yellow-600 font-semibold">Apply</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
