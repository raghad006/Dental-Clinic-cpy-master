// pages/Orders.jsx — Pharmacy prescription orders with multi-medicine substitution
import React, { useState, useEffect, useMemo } from 'react';
import { Search, Download, X, ChevronDown } from 'lucide-react';
import { db } from '../firebase';
import {
  collection, onSnapshot, updateDoc, doc,
  serverTimestamp, query, orderBy,
} from 'firebase/firestore';

const API_BASE = 'http://127.0.0.1:8000/api';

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

// ── Substitute Modal ──────────────────────────────────────────────────────────
// Shows original prescription, per-medicine substitute selection,
// searchable manual entry, live price total.
function SubstituteModal({ rx, onClose, onConfirm }) {
  const meds = rx?.medications || (rx?.medicationName ? [{ name: rx.medicationName, dosage: '', price: 0 }] : []);

  // perMedicine: [{ medicine, dosage, originalPrice, substitutes: [{name,stock,unit,price}] }]
  const [perMedicine, setPerMedicine]   = useState([]);
  const [loading, setLoading]           = useState(false);

  // selections: { [originalName]: { name, price } | null }
  const [selections, setSelections]     = useState({});

  // manual search state: { [originalName]: { query, results, open } }
  const [manualSearch, setManualSearch] = useState({});

  // Fetch substitutes from backend
  useEffect(() => {
    if (!meds.length) return;
    setLoading(true);
    fetch(`${API_BASE}/prescriptions/alternatives/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ medicines: meds.map(m => m.name) }),
    })
      .then(r => r.ok ? r.json() : { per_medicine: [] })
      .then(data => {
        const pm = (data.per_medicine || []).map(entry => {
          const orig = meds.find(m => m.name === entry.medicine) || {};
          return {
            medicine:      entry.medicine,
            dosage:        orig.dosage || '',
            originalPrice: orig.price || 0,
            substitutes:   entry.substitutes || [],
          };
        });
        setPerMedicine(pm);
        // Pre-select first substitute for each medicine that has one
        const init = {};
        pm.forEach(({ medicine, substitutes }) => {
          if (substitutes.length > 0) init[medicine] = { name: substitutes[0].name, price: substitutes[0].price };
        });
        setSelections(init);
      })
      .catch(() => setPerMedicine(meds.map(m => ({ medicine: m.name, dosage: m.dosage || '', originalPrice: m.price || 0, substitutes: [] }))))
      .finally(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rx?.id]);

  // Search inventory for manual entry
  const searchInventory = async (medicineName, q) => {
    if (!q || q.length < 2) {
      setManualSearch(prev => ({ ...prev, [medicineName]: { ...prev[medicineName], results: [], open: false } }));
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/prescriptions/alternatives/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ medicines: [q] }),
      });
      const data = res.ok ? await res.json() : { per_medicine: [] };
      // Flatten all substitutes from the search result as candidates
      const allSubs = (data.per_medicine || []).flatMap(e => e.substitutes || []);
      // Also include the searched name itself if it came back as a medicine
      const results = allSubs.length > 0 ? allSubs : [];
      setManualSearch(prev => ({ ...prev, [medicineName]: { ...prev[medicineName], results, open: results.length > 0 } }));
    } catch {
      setManualSearch(prev => ({ ...prev, [medicineName]: { ...prev[medicineName], results: [], open: false } }));
    }
  };

  const setManualQuery = (medicineName, q) => {
    setManualSearch(prev => ({ ...prev, [medicineName]: { query: q, results: prev[medicineName]?.results || [], open: false } }));
    searchInventory(medicineName, q);
  };

  const selectManualItem = (medicineName, item) => {
    setSelections(prev => ({ ...prev, [medicineName]: { name: item.name, price: item.price } }));
    setManualSearch(prev => ({ ...prev, [medicineName]: { query: item.name, results: [], open: false } }));
  };

  const clearSelection = (medicineName) => {
    setSelections(prev => ({ ...prev, [medicineName]: null }));
    setManualSearch(prev => ({ ...prev, [medicineName]: { query: '', results: [], open: false } }));
  };

  // Live total: sum of selected substitute prices (fall back to original price if no sub selected)
  const liveTotal = useMemo(() => {
    return perMedicine.reduce((sum, { medicine, originalPrice }) => {
      const sel = selections[medicine];
      return sum + (sel ? (sel.price || 0) : (originalPrice || 0));
    }, 0);
  }, [perMedicine, selections]);

  const hasAnySelection = Object.values(selections).some(v => v && v.name);

  const handleConfirm = () => {
    if (!hasAnySelection) { alert('Select at least one substitute medicine'); return; }
    const result = perMedicine
      .filter(({ medicine }) => selections[medicine]?.name)
      .map(({ medicine }) => ({ original: medicine, substitute: selections[medicine].name, price: selections[medicine].price || 0 }));
    onConfirm(result);
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl flex flex-col max-h-[92vh]">

        {/* ── Header ── */}
        <div className="px-6 py-5 border-b border-gray-100 flex-shrink-0">
          <h2 className="text-lg font-bold text-gray-900">Suggest Substitution</h2>
          <p className="text-xs text-gray-400 mt-0.5">Curated substitutes shown per medication</p>
        </div>

        <div className="overflow-y-auto flex-1 px-6 py-5 space-y-5">

          {/* ── Original Prescription ── */}
          <div className="bg-red-50 border border-red-200 rounded-xl p-4">
            <p className="text-xs font-bold text-red-600 uppercase tracking-wide mb-2">Original Prescription</p>
            {meds.map((m, i) => (
              <div key={i} className="flex items-center gap-2 text-sm text-gray-700 py-0.5">
                <span className="text-red-400">•</span>
                <span className="font-semibold">{m.name}</span>
                {m.dosage && <span className="text-gray-400">— {m.dosage}</span>}
                {m.frequency && <span className="text-gray-400">— {m.frequency}</span>}
              </div>
            ))}
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-10">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-600"/>
              <span className="ml-3 text-sm text-gray-500">Loading substitutes…</span>
            </div>
          ) : (
            perMedicine.map(({ medicine, dosage, substitutes }) => {
              const sel = selections[medicine];
              const ms  = manualSearch[medicine] || {};
              return (
                <div key={medicine} className="border border-gray-200 rounded-xl overflow-visible">
                  {/* Medicine label */}
                  <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-100">
                    <p className="text-sm font-semibold text-gray-800">
                      {medicine}{dosage ? <span className="text-gray-400 font-normal"> — {dosage}</span> : ''}
                    </p>
                    <p className="text-xs text-gray-400 mt-0.5">Which substitute should replace this medication?</p>
                  </div>

                  <div className="p-4 space-y-3">
                    {/* Mapped substitute buttons */}
                    {substitutes.length > 0 && (
                      <div className="space-y-2">
                        {substitutes.map(sub => {
                          const isSelected = sel?.name === sub.name;
                          return (
                            <button
                              key={sub.name}
                              onClick={() => setSelections(prev => ({
                                ...prev,
                                [medicine]: isSelected ? null : { name: sub.name, price: sub.price },
                              }))}
                              className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border-2 text-sm font-semibold transition-all ${
                                isSelected
                                  ? 'border-purple-600 bg-purple-600 text-white'
                                  : 'border-gray-200 bg-white text-gray-700 hover:border-purple-400 hover:bg-purple-50'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${isSelected ? 'bg-white' : 'bg-emerald-400'}`}/>
                                <span className="truncate">{sub.name}</span>
                                <span className={`text-xs font-normal ${isSelected ? 'text-purple-200' : 'text-gray-400'}`}>
                                  in stock: {sub.stock} {sub.unit}
                                </span>
                              </div>
                              <span className={`font-bold flex-shrink-0 ml-2 ${isSelected ? 'text-white' : 'text-purple-700'}`}>
                                {sub.price > 0 ? `${sub.price.toFixed(2)} EGP` : '—'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Selected label */}
                    {sel && (
                      <div className="flex items-center justify-between text-xs text-purple-700 font-semibold bg-purple-50 rounded-lg px-3 py-1.5">
                        <span>Selected substitute: <strong>{sel.name}</strong> ({sel.price > 0 ? `${sel.price.toFixed(2)} EGP` : 'no price'})</span>
                        <button onClick={() => clearSelection(medicine)} className="ml-2 text-purple-400 hover:text-purple-700">
                          <X size={13}/>
                        </button>
                      </div>
                    )}

                    {/* Manual search */}
                    <div className="pt-1">
                      <p className="text-xs text-gray-400 font-medium mb-1.5">Or add manual entry</p>
                      <div className="relative">
                        <input
                          type="text"
                          value={ms.query || ''}
                          onChange={e => setManualQuery(medicine, e.target.value)}
                          placeholder="Medication name"
                          className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-purple-400 pr-8"
                        />
                        <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"/>
                        {ms.open && ms.results.length > 0 && (
                          <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden">
                            {ms.results.map(item => (
                              <button
                                key={item.name}
                                onClick={() => selectManualItem(medicine, item)}
                                className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-purple-50 text-sm text-left"
                              >
                                <div>
                                  <span className="font-semibold text-gray-800">{item.name}</span>
                                  <span className="text-xs text-gray-400 ml-2">in stock: {item.stock} {item.unit}</span>
                                </div>
                                <span className="text-purple-700 font-bold text-xs">
                                  {item.price > 0 ? `${item.price.toFixed(2)} EGP` : '—'}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* ── Price summary + actions ── */}
        <div className="border-t border-gray-100 px-6 py-4 flex-shrink-0 space-y-3">
          {/* Per-medicine price rows */}
          <div className="space-y-1">
            {perMedicine.map(({ medicine, originalPrice }) => {
              const sel = selections[medicine];
              const price = sel ? (sel.price || 0) : (originalPrice || 0);
              return (
                <div key={medicine} className="flex justify-between text-sm text-gray-600">
                  <span>{sel ? sel.name : medicine}</span>
                  <span className="font-medium">{price > 0 ? `${price.toFixed(2)} EGP` : '0.00 EGP'}</span>
                </div>
              );
            })}
          </div>
          {/* Divider + total */}
          <div className="border-t border-gray-200 pt-2 flex justify-between items-center">
            <span className="text-sm text-gray-500">Medicines subtotal</span>
            <span className="text-sm font-semibold text-gray-700">{liveTotal.toFixed(2)} EGP</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-base font-bold text-gray-900">Total</span>
            <span className="text-base font-bold text-purple-700">{liveTotal.toFixed(2)} EGP</span>
          </div>
          {/* Buttons */}
          <div className="flex gap-3 pt-1">
            <button
              onClick={onClose}
              className="flex-1 px-4 py-2.5 bg-gray-100 text-gray-700 rounded-xl hover:bg-gray-200 font-semibold text-sm"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirm}
              disabled={!hasAnySelection || loading}
              className="flex-1 px-4 py-2.5 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-200 disabled:text-gray-400 text-white rounded-xl font-bold text-sm transition-all"
            >
              Suggest Substitution
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main Orders component ─────────────────────────────────────────────────────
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

  // Real-time Firestore listener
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

  // Apply substitutions → update Firestore
  const handleSubstituteConfirm = async (substitutionList) => {
    try {
      const currentMeds = selectedRx.medications || [];
      const updatedMeds = currentMeds.map(med => {
        const sub = substitutionList.find(s => s.original === med.name);
        if (!sub) return med;
        return { ...med, name: sub.substitute, originalMedicine: med.name, price: sub.price ?? med.price ?? 0, substituted: true };
      });
      const newTotal = updatedMeds.reduce((sum, m) => sum + (m.price || 0), 0);
      const summary  = substitutionList.map(s => `${s.original} → ${s.substitute}`).join(', ');
      await updateDoc(doc(db, 'incoming_prescriptions', selectedRx.id), {
        pharmacyStatus:      'substitution_suggested',
        medications:         updatedMeds,
        totalCost:           parseFloat(newTotal.toFixed(2)),
        substitutionSummary: summary,
        updatedAt:           serverTimestamp(),
      });
      setSubstituteModal(false);
      setSelectedRx(null);
    } catch { alert('Failed to apply substitutions'); }
  };

  const handleDispense = async (id, rx) => {
    try {
      await updateDoc(doc(db, 'incoming_prescriptions', id), {
        pharmacyStatus: 'dispensed',
        dispensedAt:    serverTimestamp(),
        dispensedBy:    `Pharmacist — ${branchName}`,
      });
    } catch { alert('Failed to update status'); }
  };

  const isApproved = (rx) => rx.patientApprovalStatus === 'approved' || rx.approvalStatus === 'approved';

  const branchRx    = allPrescriptions.filter(rx => rx.selectedPharmacy === branchKey);
  const tabFiltered = activeTab === 'approved' ? branchRx.filter(isApproved) : branchRx;
  const displayed   = tabFiltered.filter(rx => {
    const matchSearch = !search ||
      resolvePatientName(rx).toLowerCase().includes(search.toLowerCase()) ||
      resolvePrescriber(rx).toLowerCase().includes(search.toLowerCase()) ||
      (rx.medications || []).some(m => m.name?.toLowerCase().includes(search.toLowerCase()));
    return matchSearch && (statusFilter === 'all' || rx.pharmacyStatus === statusFilter);
  });

  const totalOrders   = branchRx.length;
  const dispensed     = branchRx.filter(r => r.pharmacyStatus === 'dispensed').length;
  const pending       = branchRx.filter(r => r.pharmacyStatus === 'pending' || !r.pharmacyStatus).length;
  const approvedCount = branchRx.filter(isApproved).length;
  const totalRevenue  = branchRx
    .filter(r => r.pharmacyStatus === 'dispensed' && r.totalCost)
    .reduce((s, r) => s + (r.totalCost || 0), 0);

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
          onClick={() => {
            const csv = branchRx.map(r => `${resolvePatientName(r)},${resolvePrescriber(r)},${r.pharmacyStatus},${r.timestamp?.toLocaleDateString?.()}`).join('\n');
            const b = new Blob([`Patient,Prescriber,Status,Date\n${csv}`], { type: 'text/csv' });
            const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'orders.csv'; a.click();
          }}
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
            const cfg      = STATUS_CONFIG[rx.pharmacyStatus] || STATUS_CONFIG.pending;
            const approved = isApproved(rx);
            const branch   = BRANCH_MAP[rx.selectedPharmacy];
            const meds     = rx.medications || [];
            const rxTotal  = meds.reduce((s, m) => s + (m.price || 0), 0);

            return (
              <div key={rx.id} className={`bg-white rounded-xl shadow-sm border-l-4 p-5 hover:shadow-md transition-shadow ${approved ? 'border-emerald-400' : 'border-gray-200'}`}>
                <div className="flex justify-between items-start gap-4 flex-wrap">
                  <div className="flex-1 min-w-0">

                    {/* Status row */}
                    <div className="flex flex-wrap items-center gap-2 mb-3">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${cfg.bg} ${cfg.text}`}>
                        {cfg.icon} {cfg.label}
                      </span>
                      {approved && (
                        <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">✓ Patient Approved</span>
                      )}
                      <span className="text-xs text-gray-400 ml-auto">{rx.timestamp?.toLocaleString?.() || 'Just now'}</span>
                    </div>

                    {/* Medications */}
                    {meds.length > 0 ? (
                      <div className="mb-3">
                        <p className="text-xs text-gray-400 font-medium mb-1.5">💊 Medications ({meds.length})</p>
                        <div className="space-y-1">
                          {meds.map((med, i) => (
                            <div key={i} className={`flex items-center gap-2 border rounded-lg px-3 py-1.5 ${med.substituted ? 'bg-orange-50 border-orange-200' : 'bg-blue-50 border-blue-100'}`}>
                              <span className="w-5 h-5 bg-blue-600 text-white text-[10px] font-black rounded-full flex items-center justify-center flex-shrink-0">{i+1}</span>
                              <div className="flex-1 min-w-0">
                                <span className="font-semibold text-gray-800 text-sm">{med.name}</span>
                                {med.substituted && med.originalMedicine && (
                                  <span className="text-xs text-orange-600 ml-2">(was: {med.originalMedicine})</span>
                                )}
                              </div>
                              {med.dosage && <span className="text-xs text-gray-400">{med.dosage}</span>}
                              <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-lg flex-shrink-0">
                                {med.price > 0 ? `${Number(med.price).toFixed(2)} EGP` : '0.00 EGP'}
                              </span>
                            </div>
                          ))}
                        </div>
                        {/* Total row */}
                        <div className="mt-2 flex items-center justify-between px-1">
                          <span className="text-xs text-gray-400">Medicines total</span>
                          <div className="flex items-center gap-3">
                            <span className="text-xs text-gray-500">total</span>
                            <span className="bg-emerald-600 text-white text-xs font-black px-3 py-1 rounded-lg">
                              {(rx.totalCost ?? rxTotal).toFixed(2)} EGP
                            </span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="font-semibold text-gray-800 mb-3">💊 {rx.medicationName || 'Unknown Medication'}</p>
                    )}

                    {/* Info grid */}
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
                      <div><p className="text-xs text-gray-400">Patient</p><p className="font-semibold text-gray-800">{resolvePatientName(rx)}</p></div>
                      <div><p className="text-xs text-gray-400">Prescription</p><p className="font-semibold text-gray-800">{resolvePrescriber(rx)}</p></div>
                      {branch && <div><p className="text-xs text-gray-400">📍 Pickup Branch</p><p className="font-semibold text-emerald-700">{branch.name}</p></div>}
                    </div>

                    {rx.pharmacyStatus === 'substitution_suggested' && rx.substitutionSummary && (
                      <div className="mt-3 p-3 bg-orange-50 border border-orange-200 rounded-lg text-sm text-orange-800">
                        🔄 <strong>Substitutions:</strong> {rx.substitutionSummary}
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
                      <>
                        <button onClick={() => handleDispense(rx.id, rx)}
                          className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm font-semibold">
                          ✅ Accept & Dispense
                        </button>
                        <button onClick={() => { setSelectedRx(rx); setSubstituteModal(true); }}
                          className="px-4 py-2 bg-yellow-500 text-white rounded-lg hover:bg-yellow-600 text-sm font-semibold">
                          🔄 Re-substitute
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Substitution modal */}
      {substituteModal && selectedRx && (
        <SubstituteModal
          rx={selectedRx}
          onClose={() => { setSubstituteModal(false); setSelectedRx(null); }}
          onConfirm={handleSubstituteConfirm}
        />
      )}
    </div>
  );
}
