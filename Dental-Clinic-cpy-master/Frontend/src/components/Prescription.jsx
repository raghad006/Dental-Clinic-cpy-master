import React, { useState, useEffect, useCallback } from "react";
import {
  Plus, Edit2, History, X, Pill, Trash2, Save,
  ClipboardList, CheckCircle2, Loader2, Calendar,
  MessageCircle, AlertTriangle, ExternalLink, Lock
} from "lucide-react";

const API_BASE = "http://127.0.0.1:8000/api";

// ─── WhatsApp Popup ──────────────────────────────────────────────────────────
function WhatsAppPopup({ data, onClose }) {
  // Strip everything except digits — wa.me needs digits only, no +
  const digits  = (data.phone || "").replace(/\D/g, "");
  const message = encodeURIComponent(
    `Please approve your prescription: ${data.approval_url}`
  );
  const url = `https://wa.me/${digits}?text=${message}`;

  const open = () => {
    console.log("WhatsApp URL:", url);
    // window.open must be called synchronously from a click handler
    // (not after await) so the browser treats it as a user gesture
    window.open(url, "_blank", "noopener,noreferrer");
    onClose();
  };

  const copy = () => {
    navigator.clipboard.writeText(url).then(() => alert("Link copied! Paste it in your browser."));
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[200] flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm p-8 space-y-5">
        <div className="flex items-center gap-3">
          <div className="bg-green-100 p-3 rounded-2xl"><MessageCircle className="text-green-600" size={28}/></div>
          <div>
            <h3 className="font-black text-slate-800 text-lg">Send Approval Request</h3>
            <p className="text-slate-400 text-xs">via WhatsApp</p>
          </div>
        </div>

        <div className="bg-slate-50 rounded-2xl p-4 space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-400 font-semibold">Patient</span>
            <span className="font-bold text-slate-800">{data.patient_name}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400 font-semibold">Phone (digits)</span>
            <span className="font-bold text-slate-800">{digits || "⚠ no digits found"}</span>
          </div>
        </div>

        {/* Show the actual URL so doctor can verify / paste manually */}
        <div className="bg-green-50 border border-green-200 rounded-2xl p-3">
          <p className="text-[10px] font-black text-green-600 uppercase mb-1">WhatsApp URL (verify)</p>
          <p className="text-[10px] text-slate-600 break-all font-mono leading-relaxed">{url}</p>
        </div>

        <p className="text-xs text-slate-500 leading-relaxed">
          Click <strong className="text-slate-700">Open WhatsApp</strong> — WhatsApp will open with the message pre-filled. Press Send to deliver it.
        </p>

        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 py-3 rounded-2xl border-2 border-slate-200 text-slate-600 font-bold hover:bg-slate-50 transition-all">
            Cancel
          </button>
          <button onClick={copy} className="px-4 py-3 rounded-2xl border-2 border-green-200 text-green-700 font-bold hover:bg-green-50 transition-all text-sm">
            Copy
          </button>
          <button onClick={open} className="flex-1 py-3 rounded-2xl bg-green-600 hover:bg-green-700 text-white font-black flex items-center justify-center gap-2 shadow-lg transition-all">
            <MessageCircle size={18}/> Open WhatsApp
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ──────────────────────────────────────────────────────────
export default function PrescriptionTab({ patient, setPatient }) {
  const availableMedicines = [
    "Paracetamol","Ibuprofen","Amoxicillin","Cefalexin",
    "Metronidazole","Azithromycin","Omeprazole","Cetirizine",
    "Cough Syrup","Vitamin D","Insulin",
  ];
  const dosages    = ["50mg","100mg","250mg","500mg","1g","1 Tablet","5ml"];
  const frequencies = ["Once a day (QD)","Twice a day (BID)","Three times a day (TID)","Every 6 hours","As needed (PRN)"];

  const [showAdd, setShowAdd]           = useState(false);
  const [formMedicines, setFormMedicines] = useState([]);
  const [prescriptionNotes, setPrescriptionNotes] = useState("");
  const [sendNow, setSendNow]           = useState(false);
  const [currentMedicine, setCurrentMedicine] = useState({ medicine:"", dosage:"", frequency:"", notes:"" });
  const [editItem, setEditItem]         = useState(null);
  const [modal, setModal]               = useState(null);
  const [loading, setLoading]           = useState(false);
  const [isSaving, setIsSaving]         = useState(false);

  // WhatsApp popup state
  const [whatsappPopup, setWhatsappPopup] = useState(null); // holds response data
  const [whatsappLoading, setWhatsappLoading] = useState({}); // { [id]: bool }

  // Inventory warnings
  const [inventoryWarnings, setInventoryWarnings] = useState([]);
  const [inventoryResults, setInventoryResults]   = useState([]);
  const [totalCost, setTotalCost]                 = useState(0);
  const [checkingInventory, setCheckingInventory] = useState(false);

  const hasCurrentMedicine = Boolean(
    currentMedicine.medicine?.trim() &&
    currentMedicine.dosage?.trim() &&
    currentMedicine.frequency?.trim()
  );
  const canSubmit = formMedicines.length > 0 || hasCurrentMedicine;
  const allFormMedicines = hasCurrentMedicine ? [...formMedicines, currentMedicine] : formMedicines;

  // ── Inventory check (debounced) ────────────────────────────────────────
  const checkInventory = useCallback(async (items) => {
    if (!items?.length) { setInventoryWarnings([]); return; }
    setCheckingInventory(true);
    try {
      const res = await fetch(`${API_BASE}/prescriptions/check-inventory/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: items.map(m => ({ medicine: m.medicine })) }),
      });
      if (res.ok) {
        const data = await res.json();
        // New format: { results, warnings, total_cost, unavailable }
        // Fall back to old format { warnings: [] } for safety
        setInventoryWarnings(data.warnings || data || []);
        setInventoryResults(data.results || []);
        setTotalCost(data.total_cost || 0);
      }
    } catch (_) {}
    finally { setCheckingInventory(false); }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => checkInventory(allFormMedicines), 600);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allFormMedicines.map(m => m.medicine).join(",")]);

  // ── Format audit history ───────────────────────────────────────────────
  const formatHistory = (arr) => {
    if (!Array.isArray(arr)) return [];
    return arr.map(h => ({
      editDate: h.changed_at ? new Date(h.changed_at).toLocaleString("en-US",{dateStyle:"short",timeStyle:"short"}) : "Recently",
      previousGeneralNotes: h.notes || "",
      medicines: h.previous_data || [],
    }));
  };

  // ── Fetch medical record ───────────────────────────────────────────────
  const fetchMedicalRecord = useCallback(async () => {
    if (!patient?.patient_id) return;
    setLoading(true);
    try {
      const res  = await fetch(`${API_BASE}/clinic-patient/${patient.patient_id}/medical-record/`);
      const data = await res.json();
      const prescriptions = (data.prescriptions || []).map(p => ({
        id: p.id,
        date: p.created_at ? new Date(p.created_at).toLocaleString("en-US",{dateStyle:"medium",timeStyle:"short"}) : "N/A",
        notes: p.notes || "",
        medicines: (p.items || []).map((i, idx) => ({ ...i, id: i.id || idx })),
        history: formatHistory(p.audit_history || []),
        pharmacy_status:   p.pharmacy_status   || null,
        sent_to_pharmacy:  p.sent_to_pharmacy  || false,
        approval_status:   p.approval_status   || "pending",
        approval_token:    p.approval_token    || null,
        whatsapp_sent:     p.whatsapp_sent      || false,
        selected_pharmacy: p.selected_pharmacy  || null,
        approved_at:       p.approved_at        || null,
      }));
      setPatient(prev => ({ ...prev, prescriptions }));
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [patient?.patient_id, setPatient]);

  useEffect(() => { fetchMedicalRecord(); }, [fetchMedicalRecord]);

  // ── Send WhatsApp (opens popup) ────────────────────────────────────────
  const handleSendWhatsApp = async (prescriptionId) => {
    setWhatsappLoading(prev => ({ ...prev, [prescriptionId]: true }));
    try {
      const res  = await fetch(`${API_BASE}/prescriptions/${prescriptionId}/send-whatsapp/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();
      if (!res.ok) { alert(data.error || "Failed to generate WhatsApp link."); return; }
      setWhatsappPopup(data);          // show popup with patient info + Open WhatsApp button
      await fetchMedicalRecord();
    } catch (_) {
      alert("Could not reach the server.");
    } finally {
      setWhatsappLoading(prev => ({ ...prev, [prescriptionId]: false }));
    }
  };

  // ── Manual send to pharmacy ────────────────────────────────────────────
  const handleManualSend = async (prescriptionId) => {
    try {
      const res = await fetch(`${API_BASE}/prescriptions/${prescriptionId}/send-to-pharmacy/`, {
        method: "POST", headers: { "Content-Type": "application/json" },
      });
      if (res.ok) { alert("Sent to pharmacy!"); await fetchMedicalRecord(); }
      else throw new Error(await res.text());
    } catch (err) { alert("Failed to send to pharmacy."); }
  };

  // ── Create / edit prescription ─────────────────────────────────────────
  const handleAddEdit = async () => {
    if (!patient?.patient_id) return;
    const medicinesToSubmit = hasCurrentMedicine
      ? [...formMedicines, { ...currentMedicine, id: Date.now() }]
      : formMedicines;
    if (!medicinesToSubmit.length) { alert("Add at least one medicine."); return; }

    setIsSaving(true);
    const payload = {
      notes: prescriptionNotes,
      items: medicinesToSubmit.map(({ medicine, dosage, frequency, notes }) => ({ medicine, dosage, frequency, notes })),
      send_now: sendNow,
    };
    try {
      const url    = editItem ? `${API_BASE}/prescriptions/${editItem.id}/` : `${API_BASE}/clinic-patient/${patient.patient_id}/prescriptions/`;
      const method = editItem ? "PATCH" : "POST";
      const res    = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (!res.ok) throw new Error(await res.text());
      const saved  = await res.json();
      await fetchMedicalRecord();

      const pharmacyResult = saved.pharmacy_send_result;
      if (sendNow && pharmacyResult && !pharmacyResult.success) {
        alert(`Saved, but pharmacy send failed: ${pharmacyResult.error || "Pharmacy endpoint unavailable"}`);
      }

      // Auto-trigger WhatsApp popup for new prescriptions
      if (!editItem && saved.id) {
        setTimeout(() => handleSendWhatsApp(saved.id), 400);
      }

      setFormMedicines([]); setPrescriptionNotes(""); setSendNow(false);
      setEditItem(null); setShowAdd(false); setInventoryWarnings([]);
      setCurrentMedicine({ medicine:"", dosage:"", frequency:"", notes:"" });
    } catch (err) {
      alert(`Failed to save: ${err.message}`);
    } finally { setIsSaving(false); }
  };

  // ── Helpers ────────────────────────────────────────────────────────────
  const approvalBadgeClass = (status) => ({
    approved: "bg-emerald-100 text-emerald-700",
    rejected: "bg-red-100 text-red-600",
    pending:  "bg-amber-100 text-amber-700",
  }[status] || "bg-amber-100 text-amber-700");

  const approvalLabel = (status) => ({
    approved: "✓ Patient Approved",
    rejected: "✗ Patient Rejected",
    pending:  "⏳ Awaiting Approval",
  }[status] || "⏳ Awaiting Approval");

  return (
    <div className="max-w-6xl mx-auto p-4 space-y-6 font-sans text-slate-900 antialiased">

      {/* WhatsApp popup */}
      {whatsappPopup && <WhatsAppPopup data={whatsappPopup} onClose={() => setWhatsappPopup(null)}/>}

      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between md:items-center bg-white p-6 rounded-3xl border border-slate-100 shadow-sm gap-4">
        <div>
          <h2 className="text-3xl font-black text-slate-800">Prescriptions</h2>
          <p className="text-slate-500 font-medium">Patient <span className="text-indigo-600 font-bold">#{patient.patient_id}</span></p>
        </div>
        {!showAdd && (
          <button
            onClick={() => { setShowAdd(true); setEditItem(null); setFormMedicines([]); setPrescriptionNotes(""); setSendNow(false); setInventoryWarnings([]); }}
            className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3 rounded-2xl font-bold shadow-lg active:scale-95 transition-all"
          >
            <Plus size={22}/> New Prescription
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">

        {/* ── Form sidebar ── */}
        {showAdd && (
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white border border-slate-200 rounded-[2.5rem] shadow-2xl overflow-hidden sticky top-4">
              <div className="bg-slate-900 p-5 flex justify-between items-center text-white">
                <div className="flex items-center gap-2 font-bold uppercase text-xs tracking-widest">
                  <ClipboardList size={18} className="text-indigo-400"/>
                  {editItem ? "Update Prescription" : "New Prescription"}
                </div>
                <button onClick={() => { setShowAdd(false); setInventoryWarnings([]); }} className="hover:bg-slate-800 p-1 rounded-full"><X size={20}/></button>
              </div>

              <div className="p-6 space-y-5">
                {/* Notes */}
                <div>
                  <label className="text-[10px] font-black text-indigo-600 uppercase mb-1 block">General Instructions</label>
                  <textarea value={prescriptionNotes} onChange={e => setPrescriptionNotes(e.target.value)} placeholder="e.g. Take 1 hour before breakfast…"
                    className="w-full p-4 rounded-2xl border-2 border-transparent focus:border-indigo-500 bg-slate-50 font-semibold text-sm outline-none min-h-[70px] transition-all"/>
                </div>
                <hr className="border-slate-100"/>

                {/* Medicine inputs */}
                <div className="space-y-3">
                  <input list="meds" value={currentMedicine.medicine} onChange={e => setCurrentMedicine({...currentMedicine, medicine:e.target.value})} placeholder="Medication Name" className="w-full p-4 rounded-2xl border-2 border-transparent focus:border-indigo-500 bg-slate-50 outline-none font-semibold"/>
                  <div className="grid grid-cols-2 gap-3">
                    <input list="doses" value={currentMedicine.dosage} onChange={e => setCurrentMedicine({...currentMedicine, dosage:e.target.value})} placeholder="Dosage" className="w-full p-4 rounded-2xl border-2 border-transparent focus:border-indigo-500 bg-slate-50 outline-none font-semibold"/>
                    <input list="freqs" value={currentMedicine.frequency} onChange={e => setCurrentMedicine({...currentMedicine, frequency:e.target.value})} placeholder="Frequency" className="w-full p-4 rounded-2xl border-2 border-transparent focus:border-indigo-500 bg-slate-50 outline-none font-semibold"/>
                  </div>
                  <button onClick={() => { if(!currentMedicine.medicine) return; setFormMedicines([...formMedicines, {...currentMedicine, id:Date.now()}]); setCurrentMedicine({medicine:"",dosage:"",frequency:"",notes:""}); }}
                    className="w-full py-3 bg-indigo-50 text-indigo-700 border-2 border-dashed border-indigo-200 rounded-2xl font-black text-sm">
                    + Add to List
                  </button>
                </div>

                {/* Added medicines list */}
                <div className="max-h-36 overflow-y-auto space-y-2">
                  {formMedicines.map(m => (
                    <div key={m.id} className="flex justify-between items-center p-3 bg-white rounded-xl border border-slate-100 shadow-sm">
                      <span className="font-bold text-xs">{m.medicine} — <span className="text-slate-400">{m.dosage}</span></span>
                      <button onClick={() => setFormMedicines(formMedicines.filter(x => x.id !== m.id))}><Trash2 size={15} className="text-slate-300 hover:text-red-500"/></button>
                    </div>
                  ))}
                </div>

                {/* Inventory warnings */}
                {checkingInventory && <p className="text-xs text-slate-400 flex items-center gap-1"><Loader2 size={11} className="animate-spin"/> Checking stock…</p>}

                {/* Total cost estimate */}
                {!checkingInventory && totalCost > 0 && (
                  <div className="flex items-center justify-between p-3 bg-emerald-50 border border-emerald-200 rounded-2xl">
                    <span className="text-xs font-black text-emerald-700 uppercase">Estimated Cost</span>
                    <span className="text-sm font-black text-emerald-700">{totalCost.toFixed(2)} EGP</span>
                  </div>
                )}

                {inventoryWarnings.map((w, i) => {
                  const isNotInStock = w.status === "not_in_stock";
                  const isOut        = w.status === "out_of_stock";
                  const isLow        = w.status === "low_stock";
                  const bgClass      = isNotInStock || isOut ? "bg-red-50 border-red-200" : "bg-amber-50 border-amber-200";
                  const iconColor    = isNotInStock || isOut ? "text-red-500" : "text-amber-500";
                  const textColor    = isNotInStock || isOut ? "text-red-700" : "text-amber-700";
                  const label        = isNotInStock
                    ? "Not in stock — unavailable"
                    : isOut
                    ? "Out of stock (0 units)"
                    : `Low stock (${w.stock} left, threshold: ${w.threshold})`;

                  return (
                    <div key={i} className={`p-3 rounded-2xl border text-xs ${bgClass}`}>
                      <div className="flex items-start gap-1.5 font-black mb-1">
                        <AlertTriangle size={11} className={`${iconColor} mt-0.5 flex-shrink-0`}/>
                        <div className="flex-1">
                          <span className={textColor}>{w.medicine}</span>
                          <span className="text-slate-400 font-normal ml-1">— {label}</span>
                          {w.snomed_code && (
                            <span className="ml-1 text-[9px] text-indigo-400 font-mono bg-indigo-50 px-1 rounded">
                              SNOMED:{w.snomed_code}
                            </span>
                          )}
                        </div>
                        {w.price > 0 && (
                          <span className="text-emerald-600 font-bold ml-auto">{w.price.toFixed(2)} EGP</span>
                        )}
                      </div>
                      {w.alternatives?.length > 0 && (
                        <div className="mt-1.5 pl-4">
                          <span className="text-slate-500 font-semibold">SNOMED alternatives in stock: </span>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {w.alternatives.map((a, j) => (
                              <span key={j} className="inline-flex items-center gap-1.5 bg-white border border-indigo-200 rounded-lg px-2 py-1 font-bold text-slate-700 text-[10px]">
                                <span className="w-2 h-2 rounded-full bg-indigo-400 flex-shrink-0"/>
                                {a.name}
                                <span className="text-slate-400 font-normal">({a.stock} {a.unit})</span>
                                {a.price > 0 && <span className="text-emerald-600">{a.price.toFixed(2)} EGP</span>}
                                {a.snomed_code && (
                                  <span className="text-[9px] text-indigo-400 font-mono bg-indigo-50 px-1 rounded">
                                    SNOMED:{a.snomed_code}
                                  </span>
                                )}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Per-medicine price breakdown when all available */}
                {!checkingInventory && inventoryResults.length > 0 && inventoryWarnings.length === 0 && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs space-y-1">
                    <p className="font-black text-emerald-700 uppercase mb-1">✓ All in stock</p>
                    {inventoryResults.filter(r => r.price > 0).map((r, i) => (
                      <div key={i} className="flex justify-between text-slate-600">
                        <span>{r.medicine}</span>
                        <span className="font-bold text-emerald-600">{r.price.toFixed(2)} EGP</span>
                      </div>
                    ))}
                    {totalCost > 0 && (
                      <div className="flex justify-between font-black text-emerald-700 border-t border-emerald-200 pt-1 mt-1">
                        <span>Total</span>
                        <span>{totalCost.toFixed(2)} EGP</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Submit */}
                <button onClick={handleAddEdit} disabled={isSaving || !canSubmit}
                  className="w-full py-4 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white rounded-[2rem] font-black flex items-center justify-center gap-2 shadow-xl transition-all">
                  {isSaving ? <Loader2 className="animate-spin"/> : <Save size={20}/>}
                  {editItem ? "Confirm Updates" : "Authorize & Send WhatsApp"}
                </button>

                {/* FHIR toggle */}
                <div className="flex items-center gap-2 p-3 bg-blue-50 rounded-xl">
                  <input type="checkbox" id="sendToPharmacy" checked={sendNow} onChange={e => setSendNow(e.target.checked)} className="w-4 h-4 text-blue-600 rounded"/>
                  <label htmlFor="sendToPharmacy" className="text-xs font-semibold text-blue-700">Also send to Pharmacy immediately (FHIR)</label>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Prescription history list ── */}
        <div className={`${showAdd ? "lg:col-span-7" : "lg:col-span-12"} space-y-6`}>
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-300">
              <Loader2 className="animate-spin mb-4" size={40}/>
              <p className="uppercase font-bold text-[10px] tracking-widest">Loading records…</p>
            </div>
          ) : !(patient.prescriptions || []).length ? (
            <div className="bg-white border-2 border-dashed border-slate-200 rounded-[3rem] p-20 text-center">
              <Pill className="mx-auto text-slate-100 mb-4" size={64}/>
              <p className="text-slate-400 font-bold">No clinical history found.</p>
            </div>
          ) : (patient.prescriptions || []).map(presc => (
            <div key={presc.id} className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-sm hover:shadow-md transition-shadow">

              {/* Card header */}
              <div className="flex justify-between items-start mb-4 flex-wrap gap-2">
                <div className="flex items-center gap-3">
                  <div className="bg-indigo-50 p-3 rounded-2xl text-indigo-600"><Calendar size={20}/></div>
                  <p className="font-black text-slate-800 text-lg">{presc.date}</p>
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${approvalBadgeClass(presc.approval_status)}`}>
                    {approvalLabel(presc.approval_status)}
                  </span>
                  <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                    presc.pharmacy_status === "completed" ? "bg-green-100 text-green-700" :
                    presc.pharmacy_status === "pending"   ? "bg-yellow-100 text-yellow-700" :
                    presc.sent_to_pharmacy                ? "bg-blue-100 text-blue-700" :
                    "bg-gray-100 text-gray-500"
                  }`}>
                    {presc.pharmacy_status?.replace(/_/g," ") || (presc.sent_to_pharmacy ? "SENT" : "LOCAL ONLY")}
                  </span>
                  <button onClick={() => setModal(presc)} className="p-3 text-slate-400 hover:bg-slate-50 hover:text-indigo-600 rounded-2xl"><History size={20}/></button>
                  {presc.approval_status !== "approved" && (
                    <button onClick={() => { setEditItem(presc); setFormMedicines(presc.medicines||[]); setPrescriptionNotes(presc.notes||""); setShowAdd(true); setInventoryWarnings([]); }}
                      className="p-3 text-slate-400 hover:bg-amber-50 hover:text-amber-600 rounded-2xl"><Edit2 size={20}/></button>
                  )}
                </div>
              </div>

              {/* Approved info */}
              {presc.approval_status === "approved" && (
                <div className="mb-4 flex flex-wrap gap-3">
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs font-semibold text-emerald-700 flex items-center gap-2">
                    <CheckCircle2 size={14}/> Approved {presc.approved_at ? new Date(presc.approved_at).toLocaleString("en-US",{dateStyle:"medium",timeStyle:"short"}) : ""}
                    {presc.selected_pharmacy && <span>· 📍 {presc.selected_pharmacy.replace(/_/g," ")}</span>}
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-500 font-semibold flex items-center gap-1">
                    <Lock size={12}/> Prescription locked — editing disabled
                  </div>
                </div>
              )}

              {/* WhatsApp action row */}
              <div className="mb-4 flex flex-wrap gap-2 items-center">
                {presc.approval_status !== "approved" && (
                  <button
                    onClick={() => handleSendWhatsApp(presc.id)}
                    disabled={whatsappLoading[presc.id]}
                    className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold transition-all"
                  >
                    {whatsappLoading[presc.id] ? <Loader2 size={13} className="animate-spin"/> : <MessageCircle size={13}/>}
                    {presc.whatsapp_sent ? "Resend WhatsApp" : "Send Approval via WhatsApp"}
                  </button>
                )}
                {presc.whatsapp_sent && presc.approval_status !== "approved" && (
                  <span className="text-xs text-green-600 font-semibold flex items-center gap-1"><CheckCircle2 size={11}/> WhatsApp sent</span>
                )}
                {presc.approval_token && presc.approval_status !== "approved" && (
                  <a href={`http://localhost:3000/approve/${presc.approval_token}`} target="_blank" rel="noreferrer"
                    className="flex items-center gap-1 text-xs text-indigo-500 hover:text-indigo-700 font-semibold underline">
                    <ExternalLink size={11}/> Approval Link
                  </a>
                )}
                {presc.approval_status === "approved" && !presc.sent_to_pharmacy && (
                  <button onClick={() => handleManualSend(presc.id)} className="text-xs text-blue-600 hover:text-blue-800 font-semibold underline">
                    Resend to Pharmacy
                  </button>
                )}
              </div>

              {presc.notes && (
                <div className="mb-5 p-4 bg-slate-50 border-l-4 border-indigo-400 rounded-r-2xl">
                  <p className="text-[10px] font-black text-slate-400 uppercase mb-1">Notes</p>
                  <p className="text-sm font-semibold text-slate-700 italic">"{presc.notes}"</p>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(presc.medicines || []).map((m, i) => (
                  <div key={i} className="p-5 bg-white border border-slate-100 rounded-3xl">
                    <p className="font-black text-slate-800">{m.medicine}</p>
                    <div className="flex gap-2 mt-2">
                      <span className="text-[10px] font-bold bg-slate-100 px-2 py-1 rounded text-slate-500 uppercase">{m.dosage}</span>
                      <span className="text-[10px] font-bold bg-indigo-600 px-2 py-1 rounded text-white uppercase">{m.frequency}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Audit log modal */}
      {modal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-[3rem] w-full max-w-2xl overflow-hidden shadow-2xl">
            <div className="p-6 border-b flex justify-between items-center bg-slate-50">
              <h3 className="text-xl font-black flex items-center gap-2"><History className="text-indigo-600"/> Audit Trail</h3>
              <button onClick={() => setModal(null)} className="p-2 hover:bg-slate-200 rounded-full"><X size={24}/></button>
            </div>
            <div className="p-8 max-h-[60vh] overflow-y-auto space-y-6">
              {(modal.history || []).length > 0 ? modal.history.map((h, i) => (
                <div key={i} className="relative pl-6 border-l-2 border-indigo-100 pb-4">
                  <div className="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-white border-4 border-indigo-600"/>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-tighter mb-3">{h.editDate}</p>
                  <div className="bg-slate-50 p-5 rounded-3xl space-y-3">
                    {h.previousGeneralNotes && (
                      <div className="p-3 bg-amber-50 rounded-xl border border-amber-100">
                        <p className="text-[10px] font-black text-amber-600 uppercase mb-1">Previous Notes</p>
                        <p className="text-xs text-slate-600 italic">"{h.previousGeneralNotes}"</p>
                      </div>
                    )}
                    <div className="space-y-2">
                      <p className="text-[10px] font-black text-slate-400 uppercase">Medications</p>
                      {(h.medicines || []).map((m, idx) => (
                        <div key={idx} className="text-xs font-bold text-slate-700 bg-white p-2 rounded-lg border border-slate-100 flex justify-between">
                          <span>{m.medicine}</span><span className="opacity-50">{m.dosage}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )) : (
                <div className="text-center py-10">
                  <CheckCircle2 size={40} className="mx-auto text-emerald-400 mb-2"/>
                  <p className="text-slate-400 font-bold italic">No edits since creation.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <datalist id="meds">{availableMedicines.map((m,i) => <option key={i} value={m}/>)}</datalist>
      <datalist id="doses">{dosages.map((d,i) => <option key={i} value={d}/>)}</datalist>
      <datalist id="freqs">{frequencies.map((f,i) => <option key={i} value={f}/>)}</datalist>
    </div>
  );
}
