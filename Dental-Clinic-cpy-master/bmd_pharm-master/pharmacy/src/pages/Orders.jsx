// pages/Orders.jsx — Clinic prescription orders (real-time from Firestore)
import React, { useState, useEffect, useCallback } from 'react';
import { Search, Download } from 'lucide-react';
import { db } from '../firebase';
import { collection, onSnapshot, updateDoc, doc, serverTimestamp, query, orderBy } from 'firebase/firestore';
import { useInventory } from '../contexts/InventoryContext';

const BRANCH_MAP = {
  pharmacy_october: { name: 'October Branch',      address: '6th of October City, Giza' },
  pharmacy_zayed:   { name: 'Sheikh Zayed Branch', address: 'Sheikh Zayed City, Giza'   },
};

const resolvePrescriber = (rx) => {
  if (rx.prescriber && rx.prescriber !== 'Unknown Prescriber' && rx.prescriber !== 'Unknown') return rx.prescriber;
  const d = rx.originalFhirResources?.[0]?.requester?.display;
  if (d && d !== 'Unknown') return d;
  return 'Clinic Doctor';
};

const resolvePatientName = (rx) => {
  if (rx.patientName && rx.patientName !== 'Unknown') return rx.patientName;
  return rx.patientReference?.replace('Patient/', 'Patient #') || 'Unknown Patient';
};

const STATUS_CONFIG = {
  pending:                { bg: 'bg-yellow-100', text: 'text-yellow-800', label: 'Pending',                icon: '⏳' },
  received:               { bg: 'bg-blue-100',   text: 'text-blue-800',   label: 'Received',               icon: '📥' },
  dispensed:              { bg: 'bg-green-100',  text: 'text-green-800',  label: 'Dispensed',              icon: '✅' },
  substitution_suggested: { bg: 'bg-orange-100', text: 'text-orange-800', label: 'Substitution Suggested', icon: '🔄' },
  rejected:               { bg: 'bg-red-100',    text: 'text-red-800',    label: 'Rejected',               icon: '❌' },
};

const SUBSTITUTIONS = {
  paracetamol: ['Panadol', 'Tylenol'],
  panadol: ['Paracetamol', 'Tylenol'],
  ibuprofen: ['Advil', 'Nurofen', 'Brufen'],
  advil: ['Ibuprofen', 'Nurofen'],
  amoxicillin: ['Keflex', 'Cefalexin', 'Augmentin'],
  cefalexin: ['Keflex', 'Amoxicillin'],
  cetirizine: ['Zyrtec', 'Loratadine', 'Fexofenadine'],
  loratadine: ['Cetirizine', 'Claritine'],
  azithromycin: ['Zithromax', 'Zmax'],
};

export default function Orders() {
  const branchId   = sessionStorage.getItem('pharmacy_branch')      || '';
  const branchName = sessionStorage.getItem('pharmacy_branch_name') || '';
  const branchKey  = `pharmacy_${branchId}`;

  const [allPrescriptions, setAllPrescriptions] = useState([]);
  const [loading, setLoading]                   = useState(true);
  const [search, setSearch]                     = useState('');
  const [statusFilter, setStatusFilter]         = useState('all');
  const [activeTab, setActiveTab]               = useState('approved');
  const [selectedRx, setSelectedRx]             = useState(null);
  const [substituteModal, setSubstituteModal]   = useState(false);
  const [substituteMedicine, setSubstituteMedicine] = useState('');
  const [suggestions, setSuggestions]           = useState([]);   // free-text search results
  const [groupedSubs, setGroupedSubs]           = useState([]);   // curated DB results per medicine
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [selectedSuggestion, setSelectedSuggestion] = useState(null);

  const API_BASE = 'http://127.0.0.1:8000/api';
  const { inventory, validateInventoryItem } = useInventory();

  const normalizeName = useCallback((value) => String(value || '').trim().toLowerCase(), []);
  const getMedicineQuantity = useCallback((med) => Number(med.quantity || med.qty || 1) || 1, []);
  const getMedicineValidation = useCallback((med) => validateInventoryItem({
    ...med,
    quantity: getMedicineQuantity(med),
  }), [validateInventoryItem, getMedicineQuantity]);
  const getUnavailableMedications = useCallback((meds) => (meds || []).filter(m => getMedicineValidation(m).status !== 'valid'), [getMedicineValidation]);

  const searchInventory = useCallback((query) => {
    const normalized = normalizeName(query);
    if (!normalized) return [];
    return inventory
      .filter(item => normalizeName(item.name).includes(normalized))
      .map(item => ({
        ...item,
        name: item.name,
        stock: item.stock,
        unit: item.unit || 'units',
        available: item.stock > 0,
        dosage: item.strength || item.dosage || '',
      }))
      .sort((a, b) => (b.stock || 0) - (a.stock || 0))
      .slice(0, 10);
  }, [inventory, normalizeName]);

  const getLocalSubstituteGroups = useCallback((meds) => {
    return (meds || []).map((med) => {
      const mappedNames = SUBSTITUTIONS[normalizeName(med.name || med.medicationName)];
      if (!mappedNames?.length) return null;
      const substitutes = mappedNames
        .map(name => inventory.find(item => normalizeName(item.name) === normalizeName(name)))
        .filter(Boolean)
        .map(item => ({
          ...item,
          name: item.name,
          available: item.stock > 0,
          unit: item.unit || 'units',
          dosage: item.strength || item.dosage || '',
        }));
      return substitutes.length ? {
        medicine: med.name || med.medicationName,
        generic: med.dosage || med.strength || '',
        substitutes,
      } : null;
    }).filter(Boolean);
  }, [inventory, normalizeName]);

  const mergeSubstituteGroups = useCallback((backendGroups, localGroups) => {
    const merged = [];
    const backendMap = new Map((backendGroups || []).map(group => [normalizeName(group.medicine), group]));

    for (const local of localGroups) {
      const key = normalizeName(local.medicine);
      const backend = backendMap.get(key);
      if (backend) {
        const existing = new Set((backend.substitutes || []).map(s => normalizeName(s.name)));
        const combined = [
          ...backend.substitutes,
          ...local.substitutes.filter(s => !existing.has(normalizeName(s.name))),
        ];
        merged.push({ ...backend, substitutes: combined });
      } else {
        merged.push(local);
      }
    }

    for (const backend of backendGroups || []) {
      if (!backendMap.has(normalizeName(backend.medicine))) {
        merged.push(backend);
      }
    }

    return merged;
  }, [normalizeName]);

  // ── On modal open: fetch curated substitutes for unavailable medicines first ──────────
  useEffect(() => {
    if (!substituteModal || !selectedRx) { setGroupedSubs([]); setSuggestions([]); return; }

    const meds = selectedRx.medications || [];
    const unavailable = getUnavailableMedications(meds);
    const names = (unavailable.length ? unavailable : meds).map(m => m.name).filter(Boolean);
    if (!names.length && selectedRx.medicationName) names.push(selectedRx.medicationName);
    if (!names.length) return;

    setSuggestionsLoading(true);
    const localGroups = getLocalSubstituteGroups(unavailable.length ? unavailable : meds);
    fetch(`${API_BASE}/medicines/substitutes/?names=${encodeURIComponent(names.join(','))}`)
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        const backendGroups = data?.results || [];
        setGroupedSubs(mergeSubstituteGroups(backendGroups, localGroups));
      })
      .catch(() => {
        setGroupedSubs(localGroups);
      })
      .finally(() => setSuggestionsLoading(false));
  }, [substituteModal, selectedRx, getUnavailableMedications]);

  // ── Free-text search (debounced) ────────────────────────────────────────
  useEffect(() => {
    if (!substituteModal) { setSuggestions([]); return; }
    if (substituteMedicine.length < 2) { setSuggestions([]); return; }
    const t = setTimeout(async () => {
      const localResults = searchInventory(substituteMedicine);
      let remoteResults = [];
      try {
        const res = await fetch(`${API_BASE}/medicines/suggestions/?q=${encodeURIComponent(substituteMedicine)}`);
        if (res.ok) {
          const data = await res.json();
          remoteResults = (data?.suggestions || []).map(item => ({
            ...item,
            available: item.available ?? (item.stock > 0),
            unit: item.unit || 'units',
          }));
        }
      } catch (_) {
        // ignore network errors and fallback to local inventory
      }

      const dedup = new Map();
      [...localResults, ...remoteResults].forEach(item => {
        const key = normalizeName(item.name);
        if (!dedup.has(key)) dedup.set(key, item);
      });
      setSuggestions(Array.from(dedup.values()));
    }, 300);
    return () => clearTimeout(t);
  }, [substituteMedicine, substituteModal]);

  // Real-time Firestore listener — branch-filtered
  useEffect(() => {
    if (!branchId) return;
    const q = query(collection(db, 'incoming_prescriptions'), orderBy('createdAt', 'desc'));
    return onSnapshot(q, (snap) => {
      setAllPrescriptions(snap.docs.map(d => ({
        id: d.id,
        ...d.data(),
        timestamp: d.data().timestamp?.toDate?.() || d.data().createdAt?.toDate?.() || new Date(),
      })));
      setLoading(false);
    });
  }, [branchId]);

  const isApproved = (rx) => rx.patientApprovalStatus === 'approved' || rx.approvalStatus === 'approved';

  // Filter to this branch only (pickup + delivery orders for this branch)
  const branchRx = allPrescriptions.filter(
    rx => rx.selectedPharmacy === branchKey
  );

  // Tab filter
  const tabFiltered = activeTab === 'approved' ? branchRx.filter(isApproved) : branchRx;

  // Search + status filter
  const displayed = tabFiltered.filter(rx => {
    const matchSearch = !search ||
      resolvePatientName(rx).toLowerCase().includes(search.toLowerCase()) ||
      resolvePrescriber(rx).toLowerCase().includes(search.toLowerCase()) ||
      (rx.medications || []).some(m => m.name.toLowerCase().includes(search.toLowerCase()));
    const matchStatus = statusFilter === 'all' || rx.pharmacyStatus === statusFilter;
    return matchSearch && matchStatus;
  });

  // Stats
  const totalOrders     = branchRx.length;
  const dispensed       = branchRx.filter(r => r.pharmacyStatus === 'dispensed').length;
  const pending         = branchRx.filter(r => r.pharmacyStatus === 'pending' || !r.pharmacyStatus).length;
  const approvedCount   = branchRx.filter(isApproved).length;
  const totalRevenue = branchRx
    .filter(r => r.pharmacyStatus === 'dispensed')
    .reduce((s, r) => {
      const medsTotal = (r.medications || []).reduce((sum, m) => sum + ((m.quantity || 1) * (m.price || 0)), 0);
      const hasDelivery = !!(r.deliveryAddress && r.deliveryAddress.trim().length > 0);
      return s + medsTotal + (hasDelivery ? 25 : 0);
    }, 0);

  const handleDispense = async (id, rx) => {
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
        substitutionNotes: `Suggested: ${substituteMedicine}${selectedSuggestion?.snomed_code ? ` (SNOMED:${selectedSuggestion.snomed_code})` : ''}`,
        updatedAt: serverTimestamp(),
      });
      setSubstituteModal(false);
      setSubstituteMedicine('');
      setSelectedRx(null);
      setSuggestions([]);
      setSelectedSuggestion(null);
    } catch { alert('Failed to suggest substitution'); }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto"/>
          <p className="mt-4 text-gray-600">Loading orders…</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Prescription Orders</h2>
          {branchName && <p className="text-sm text-blue-600 font-medium mt-0.5">📍 {branchName}</p>}
        </div>
        <button
          onClick={() => { const csv = branchRx.map(r => `${resolvePatientName(r)},${resolvePrescriber(r)},${r.pharmacyStatus},${r.timestamp?.toLocaleDateString?.()}`).join('\n'); const b = new Blob([`Patient,Prescriber,Status,Date\n${csv}`],{type:'text/csv'}); const a = document.createElement('a'); a.href=URL.createObjectURL(b); a.download='orders.csv'; a.click(); }}
          className="px-4 py-2 bg-blue-500 text-white rounded-lg flex items-center gap-1.5 text-sm hover:bg-blue-600"
        >
          <Download size={16}/> Export CSV
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <div className="p-4 bg-blue-50 rounded-xl">
          <p className="text-xs text-blue-500 font-medium">Total Orders</p>
          <p className="text-2xl font-bold text-blue-700">{totalOrders}</p>
        </div>
        <div className="p-4 bg-emerald-50 rounded-xl">
          <p className="text-xs text-emerald-500 font-medium">Dispensed</p>
          <p className="text-2xl font-bold text-emerald-700">{dispensed}</p>
          <p className="text-xs text-emerald-400">{totalOrders ? ((dispensed/totalOrders)*100).toFixed(0) : 0}% rate</p>
        </div>
        <div className="p-4 bg-yellow-50 rounded-xl">
          <p className="text-xs text-yellow-500 font-medium">Pending</p>
          <p className="text-2xl font-bold text-yellow-700">{pending}</p>
        </div>
        <div className="p-4 bg-purple-50 rounded-xl">
          <p className="text-xs text-purple-500 font-medium">Revenue</p>
          <p className="text-2xl font-bold text-purple-700">{totalRevenue.toFixed(2)} EGP</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-4">
        <button onClick={() => setActiveTab('approved')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all ${activeTab === 'approved' ? 'bg-emerald-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
          ✅ Patient Approved ({approvedCount})
        </button>
        <button onClick={() => setActiveTab('all')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all ${activeTab === 'all' ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
          📋 All ({branchRx.length})
        </button>
      </div>

      {/* Filters */}
      <div className="flex gap-3 mb-6">
        <div className="flex-1 relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
          <input type="text" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search patient, doctor, medicine…"
            className="w-full py-2.5 pl-9 pr-4 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-blue-500"/>
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
          className="px-3 py-2.5 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:border-blue-500">
          <option value="all">All Status</option>
          <option value="pending">Pending</option>
          <option value="dispensed">Dispensed</option>
          <option value="substitution_suggested">Substitution</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {/* Orders list */}
      {displayed.length === 0 ? (
        <div className="bg-white rounded-xl shadow p-12 text-center">
          <div className="text-5xl mb-3">📋</div>
          <p className="text-gray-500 font-medium">No orders found for this branch</p>
          <p className="text-gray-400 text-sm mt-1">Orders appear here once patients approve their prescriptions</p>
        </div>
      ) : (
        <div className="space-y-4">
          {displayed.map(rx => {
            const cfg        = STATUS_CONFIG[rx.pharmacyStatus] || STATUS_CONFIG.pending;
            const approved   = isApproved(rx);
            const branch     = BRANCH_MAP[rx.selectedPharmacy];
            const meds       = rx.medications || [];
            const isDelivery = !!(rx.deliveryAddress && rx.deliveryAddress.trim().length > 0);
            const DELIVERY_FEE = 25;

            // Total: sum of (qty × price) per med + delivery fee if applicable
            const medsTotal  = meds.reduce((sum, m) => sum + ((getMedicineQuantity(m)) * (m.price || 0)), 0);
            const orderTotal = medsTotal + (isDelivery ? DELIVERY_FEE : 0);
            const invalidMeds = meds.filter(m => getMedicineValidation(m).status !== 'valid');
            const hasInvalidItems = invalidMeds.length > 0;

            return (
              <div key={rx.id} className={`bg-white rounded-xl shadow-sm border-l-4 p-5 hover:shadow-md transition-shadow ${approved ? 'border-emerald-400' : 'border-gray-200'}`}>
                <div className="flex justify-between items-start gap-4 flex-wrap">
                  <div className="flex-1 min-w-0">

                    {/* Top row */}
                    <div className="flex flex-wrap items-center gap-2 mb-3">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${cfg.bg} ${cfg.text}`}>
                        {cfg.icon} {cfg.label}
                      </span>
                      {approved && (
                        <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">
                          ✓ Patient Approved
                        </span>
                      )}
                      {/* Fulfillment type badge */}
                      {isDelivery ? (
                        <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-700">
                          🚚 Home Delivery
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">
                          🏪 Branch Pickup
                        </span>
                      )}
                      <span className="text-xs text-gray-400 ml-auto">
                        {rx.timestamp?.toLocaleString?.() || 'Just now'}
                      </span>
                    </div>

                    {/* Medications list with quantity × price */}
                    {meds.length > 0 ? (
                      <>
                        <div className="mb-3">
                          <p className="text-xs text-gray-400 font-medium mb-1.5">💊 Medications ({meds.length})</p>
                          <div className="space-y-1">
                            {meds.map((med, i) => {
                              const qty        = getMedicineQuantity(med);
                              const unitPrice  = med.price || 0;
                              const lineTotal  = qty * unitPrice;
                              const validation = getMedicineValidation(med);
                              const isValid    = validation.status === 'valid';
                              return (
                                <div key={i} className={`flex items-center gap-2 rounded-lg px-3 py-1.5 ${isValid ? 'bg-blue-50 border border-blue-100' : 'bg-red-50 border border-red-200'}`}>
                                  <span className={`w-5 h-5 ${isValid ? 'bg-blue-600 text-white' : 'bg-red-600 text-white'} text-[10px] font-black rounded-full flex items-center justify-center flex-shrink-0`}>{i+1}</span>
                                  <div className="flex-1 min-w-0">
                                    <p className={`font-semibold text-sm ${isValid ? 'text-gray-800' : 'text-red-700'}`}>{med.name}</p>
                                    {med.dosage && <p className="text-[11px] text-gray-400">{med.dosage}</p>}
                                  </div>
                                  <div className="text-right text-xs">
                                    {unitPrice > 0 && (
                                      <div className="text-gray-400">{qty} × {unitPrice.toFixed(2)}</div>
                                    )}
                                    <div className={`${isValid ? 'text-emerald-600' : 'text-red-600'} font-semibold`}>{validation.label}</div>
                                  </div>
                                  {lineTotal > 0 && (
                                    <span className={`text-xs font-bold ${isValid ? 'text-emerald-600 bg-emerald-50' : 'text-red-700 bg-red-100'} px-2 py-0.5 rounded-lg`}> {lineTotal.toFixed(2)} EGP </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                          {/* Order total with delivery fee breakdown */}
                          {medsTotal > 0 && (
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-600">
                              <span className="font-semibold">Items total:</span>
                              <span className="text-purple-700 font-black">{medsTotal.toFixed(2)} EGP</span>
                            </div>
                          )}
                          {(() => {
                            return orderTotal > 0 ? (
                              <div className="mt-2 space-y-1">
                                {isDelivery && (
                                  <div className="flex justify-end items-center gap-2 text-xs text-gray-400">
                                    <span>Delivery fee:</span>
                                    <span className="font-semibold text-blue-600">{DELIVERY_FEE.toFixed(2)} EGP</span>
                                  </div>
                                )}
                                <div className="flex justify-end items-center gap-2">
                                  <span className="text-xs text-gray-400">Order total:</span>
                                  <span className="bg-emerald-600 text-white text-xs font-black px-3 py-1 rounded-lg">
                                    {orderTotal.toFixed(2)} EGP
                                  </span>
                                </div>
                              </div>
                            ) : null;
                          })()}
                        </div>
                        {hasInvalidItems && (
                          <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
                            ⚠ Some items are unavailable, expired, or have insufficient stock. Substitute or restock before dispensing.
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="font-semibold text-gray-800 mb-3">💊 {rx.medicationName || 'Unknown Medication'}</p>
                    )}

                    {/* Info grid */}
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
                      <div>
                        <p className="text-xs text-gray-400">Patient</p>
                        <p className="font-semibold text-gray-800">{resolvePatientName(rx)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-400">Prescriber</p>
                        <p className="font-semibold text-gray-800">{resolvePrescriber(rx)}</p>
                      </div>
                      {branch && (
                        <div>
                          <p className="text-xs text-gray-400">
                            {isDelivery ? '🚚 Dispatching Branch' : '📍 Pickup Branch'}
                          </p>
                          <p className="font-semibold text-emerald-700">{branch.name}</p>
                        </div>
                      )}
                      {rx.approvedAt && (
                        <div>
                          <p className="text-xs text-gray-400">Approved</p>
                          <p className="font-semibold text-gray-700 text-xs">
                            {rx.approvedAt?.toDate?.()?.toLocaleString?.() || String(rx.approvedAt)}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Delivery address — shown below the grid */}
                    {isDelivery && rx.deliveryAddress && (
                      <div className="mt-3 p-3 bg-blue-50 border border-blue-200 rounded-xl text-sm">
                        <p className="text-xs font-black text-blue-600 uppercase mb-1">🚚 Delivery Address</p>
                        <p className="font-semibold text-gray-800">{rx.deliveryAddress}</p>
                      </div>
                    )}

                    {rx.pharmacyStatus === 'substitution_suggested' && (
                      <div className="mt-3 p-3 bg-orange-50 border border-orange-200 rounded-lg text-sm text-orange-800">
                        🔄 <strong>Substitution:</strong> {rx.substituteMedicine}
                      </div>
                    )}
                    {rx.pharmacyStatus === 'dispensed' && (
                      <div className="mt-3 p-3 bg-green-50 border border-green-200 rounded-lg text-sm text-green-800">
                        ✅ Dispensed by {rx.dispensedBy} at {rx.dispensedAt?.toDate?.()?.toLocaleString?.()}
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex flex-col gap-2 min-w-[130px]">
                    {(rx.pharmacyStatus === 'pending' || rx.pharmacyStatus === 'received' || !rx.pharmacyStatus) && (
                      <>
                        <button onClick={() => handleDispense(rx.id, rx)}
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
                      <button onClick={() => handleDispense(rx.id, rx)}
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

      {/* Substitute modal — curated DB + free-text search */}
      {substituteModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 max-w-xl w-full mx-4 shadow-2xl max-h-[90vh] flex flex-col">
            <h2 className="text-xl font-bold text-gray-800 mb-1">Suggest Substitution</h2>
            <p className="text-xs text-gray-400 mb-4">Curated substitutes shown per medication</p>

            {/* Original medications */}
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl flex-shrink-0">
              <p className="text-xs font-black text-red-600 uppercase mb-1">Original Prescription</p>
              {(selectedRx?.medications || []).map((m, i) => {
                const validation = getMedicineValidation(m);
                return (
                  <p key={i} className={`text-sm font-semibold ${validation.status === 'valid' ? 'text-gray-800' : 'text-red-700'}`}>
                    • {m.name}{m.dosage && <span className="text-gray-400 font-normal ml-1">— {m.dosage}</span>}
                    <span className={`ml-2 text-xs font-semibold ${validation.status === 'valid' ? 'text-emerald-600' : 'text-red-600'}`}>
                      {validation.label}
                    </span>
                  </p>
                );
              })}
              {!selectedRx?.medications?.length && (
                <p className="text-sm font-semibold text-gray-800">• {selectedRx?.medicationName}</p>
              )}
            </div>

            <div className="overflow-y-auto flex-1 space-y-4 pr-1">

              {/* Curated substitutes grouped by medicine */}
              {suggestionsLoading ? (
                <div className="flex items-center gap-2 text-sm text-gray-400 py-4 justify-center">
                  <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin"/>
                  Loading substitutes…
                </div>
              ) : groupedSubs.length > 0 ? (
                groupedSubs.map((group, gi) => (
                  <div key={gi}>
                    <p className="text-xs font-black text-gray-500 uppercase mb-2">
                      Substitutes for <span className="text-blue-600">{group.medicine}</span>
                      {group.generic && <span className="text-gray-400 font-normal ml-1">(Generic: {group.generic})</span>}
                    </p>
                    {group.substitutes.length === 0 ? (
                      <p className="text-xs text-gray-400 italic pl-2">No substitutes found in database</p>
                    ) : (
                      <div className="space-y-1.5">
                        {group.substitutes.map((s, si) => (
                          <button
                            key={si}
                            onClick={() => { setSubstituteMedicine(s.name); setSelectedSuggestion(s); }}
                            disabled={!s.available}
                            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all ${
                              selectedSuggestion?.name === s.name
                                ? 'bg-blue-600 text-white'
                                : s.available
                                ? 'bg-white hover:bg-blue-50 border border-gray-100'
                                : 'bg-gray-50 opacity-50 cursor-not-allowed border border-gray-100'
                            }`}
                          >
                            <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                              s.available
                                ? selectedSuggestion?.name === s.name ? 'bg-white' : 'bg-emerald-400'
                                : 'bg-red-400'
                            }`}/>
                            <div className="flex-1 min-w-0">
                              <p className={`font-bold text-sm ${selectedSuggestion?.name === s.name ? 'text-white' : 'text-gray-800'}`}>
                                {s.name}
                              </p>
                              <p className={`text-[10px] ${selectedSuggestion?.name === s.name ? 'text-blue-100' : 'text-gray-400'}`}>
                                {s.available ? `${s.stock} ${s.unit} in stock` : 'Out of stock'} · {s.dosage}
                              </p>
                            </div>
                            {s.price > 0 && (
                              <span className={`text-xs font-black flex-shrink-0 ${selectedSuggestion?.name === s.name ? 'text-white' : 'text-emerald-600'}`}>
                                {s.price.toFixed(2)} EGP
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <div className="text-xs text-gray-500 italic py-3 px-2 border border-dashed border-gray-200 rounded-xl">
                  No in-stock substitutes found for unavailable items. Search manually below.
                </div>
              )}

              {/* Free-text search */}
              <div>
                <p className="text-xs font-black text-gray-500 uppercase mb-2">Or search inventory manually</p>
                <div className="relative mb-2">
                  <input
                    type="text"
                    value={substituteMedicine}
                    onChange={e => { setSubstituteMedicine(e.target.value); setSelectedSuggestion(null); }}
                    placeholder="Search medicine name in inventory…"
                    className="w-full px-4 py-3 border-2 border-gray-200 focus:border-blue-500 rounded-xl outline-none font-semibold text-gray-800 text-sm"
                  />
                </div>
                {suggestions.length > 0 ? (
                  <div className="space-y-1">
                    {suggestions.map((s, i) => (
                      <button key={i}
                        onClick={() => { setSubstituteMedicine(s.name); setSelectedSuggestion(s); }}
                        disabled={!s.available}
                        className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left transition-all ${
                          selectedSuggestion?.name === s.name ? 'bg-blue-600 text-white' :
                          s.available ? 'bg-white hover:bg-blue-50 border border-gray-100' :
                          'bg-gray-50 opacity-50 cursor-not-allowed border border-gray-100'
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${s.available ? (selectedSuggestion?.name === s.name ? 'bg-white' : 'bg-emerald-400') : 'bg-red-400'}`}/>
                        <span className={`font-semibold text-sm flex-1 ${selectedSuggestion?.name === s.name ? 'text-white' : 'text-gray-800'}`}>{s.name}</span>
                        <span className={`text-[10px] ${selectedSuggestion?.name === s.name ? 'text-blue-100' : 'text-gray-400'}`}>
                          {s.available ? `${s.stock} ${s.unit}` : 'Out of stock'}
                        </span>
                        {s.price > 0 && (
                          <span className={`text-xs font-black ${selectedSuggestion?.name === s.name ? 'text-white' : 'text-emerald-600'}`}>
                            {s.price.toFixed(2)} EGP
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                ) : substituteMedicine.length < 2 ? (
                  <p className="text-xs text-gray-500">Type at least 2 characters to search inventory.</p>
                ) : (
                  <p className="text-xs text-gray-500">No inventory matches found for this search.</p>
                )}
              </div>
            </div>

            {/* Selected medicine display */}
            {substituteMedicine && (
              <div className="mt-3 p-3 bg-blue-50 border border-blue-200 rounded-xl text-sm flex-shrink-0">
                <span className="text-xs text-blue-500 font-semibold">Selected: </span>
                <span className="font-bold text-blue-800">{substituteMedicine}</span>
              </div>
            )}

            <div className="flex gap-3 mt-4 flex-shrink-0">
              <button
                onClick={() => { setSubstituteModal(false); setSubstituteMedicine(''); setSelectedRx(null); setSuggestions([]); setGroupedSubs([]); setSelectedSuggestion(null); }}
                className="flex-1 px-4 py-3 bg-gray-100 text-gray-700 rounded-xl hover:bg-gray-200 font-semibold"
              >Cancel</button>
              <button
                onClick={handleSubstituteConfirm}
                disabled={!substituteMedicine.trim()}
                className="flex-1 px-4 py-3 bg-yellow-500 hover:bg-yellow-600 disabled:bg-gray-300 text-white rounded-xl font-bold"
              >Suggest Substitution</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
