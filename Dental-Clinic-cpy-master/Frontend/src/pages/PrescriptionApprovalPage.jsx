import React, { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import {
  CheckCircle2, XCircle, Pill, User, Stethoscope,
  MapPin, Loader2, AlertTriangle, Clock
} from "lucide-react";

const API_BASE = "http://127.0.0.1:8000/api";

const PHARMACIES = [
  { id: "pharmacy_october", name: "October Branch",      address: "6th of October City, Giza" },
  { id: "pharmacy_zayed",   name: "Sheikh Zayed Branch", address: "Sheikh Zayed City, Giza"   },
];

export default function PrescriptionApprovalPage() {
  const { token } = useParams();

  const [prescription, setPrescription] = useState(null);
  const [loading, setLoading]           = useState(true);
  const [error, setError]               = useState("");
  const [selectedPharmacy, setSelectedPharmacy] = useState("");
  const [submitting, setSubmitting]     = useState(false);
  const [done, setDone]                 = useState(null); // "approved" | "rejected"

  // ── Fetch prescription details ──────────────────────────────────────────
  useEffect(() => {
    if (!token) return;
    fetch(`${API_BASE}/prescriptions/approve/${token}/`)
      .then(r => {
        if (!r.ok) throw new Error("Invalid or expired approval link.");
        return r.json();
      })
      .then(data => {
        setPrescription(data);
        // If already actioned, show the final state immediately
        if (data.approval_status === "approved") setDone("approved");
        if (data.approval_status === "rejected") setDone("rejected");
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [token]);

  // ── Submit approve / reject ─────────────────────────────────────────────
  const handleAction = async (action) => {
    if (action === "approve" && !selectedPharmacy) {
      alert("Please select a pharmacy before approving.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/prescriptions/approve/${token}/action/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, selected_pharmacy: selectedPharmacy }),
      });
      const data = await res.json();
      if (!res.ok) {
        // Already approved
        if (data.approval_status === "approved") { setDone("approved"); return; }
        throw new Error(data.error || "Something went wrong.");
      }
      setDone(action === "approve" ? "approved" : "rejected");
    } catch (e) {
      alert(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  // ── Loading ─────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-indigo-50 to-blue-100 flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="animate-spin mx-auto text-indigo-500 mb-4" size={48} />
          <p className="text-slate-500 font-semibold">Loading your prescription…</p>
        </div>
      </div>
    );
  }

  // ── Error ───────────────────────────────────────────────────────────────
  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-red-50 to-rose-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl shadow-xl p-10 max-w-md w-full text-center">
          <AlertTriangle className="mx-auto text-red-400 mb-4" size={56} />
          <h2 className="text-2xl font-black text-slate-800 mb-2">Link Not Found</h2>
          <p className="text-slate-500">{error}</p>
        </div>
      </div>
    );
  }

  // ── Already approved ────────────────────────────────────────────────────
  if (done === "approved") {
    const pharmacy = PHARMACIES.find(p => p.id === (prescription?.selected_pharmacy || selectedPharmacy));
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-50 to-green-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl shadow-xl p-10 max-w-md w-full text-center">
          <CheckCircle2 className="mx-auto text-emerald-500 mb-4" size={72} />
          <h2 className="text-3xl font-black text-slate-800 mb-2">Prescription Authorized</h2>
          <p className="text-slate-500 mb-6">
            Your prescription has been approved and sent to the pharmacy.
          </p>
          {pharmacy && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-left">
              <p className="text-xs font-black text-emerald-600 uppercase mb-1">Pickup Location</p>
              <p className="font-bold text-slate-800">{pharmacy.name}</p>
              <p className="text-sm text-slate-500 flex items-center gap-1 mt-1">
                <MapPin size={12} /> {pharmacy.address}
              </p>
            </div>
          )}
          <p className="text-xs text-slate-400 mt-6">
            You may close this window.
          </p>
        </div>
      </div>
    );
  }

  // ── Rejected ────────────────────────────────────────────────────────────
  if (done === "rejected") {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-gray-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl shadow-xl p-10 max-w-md w-full text-center">
          <XCircle className="mx-auto text-slate-400 mb-4" size={72} />
          <h2 className="text-3xl font-black text-slate-800 mb-2">Prescription Declined</h2>
          <p className="text-slate-500">
            You have declined this prescription. Please contact your doctor if you have questions.
          </p>
          <p className="text-xs text-slate-400 mt-6">You may close this window.</p>
        </div>
      </div>
    );
  }

  // ── Main review page ────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-blue-50 py-10 px-4">
      <div className="max-w-2xl mx-auto space-y-6">

        {/* Header card */}
        <div className="bg-white rounded-3xl shadow-lg p-8">
          <div className="flex items-center gap-3 mb-1">
            <div className="bg-indigo-100 p-3 rounded-2xl">
              <Pill className="text-indigo-600" size={28} />
            </div>
            <div>
              <h1 className="text-2xl font-black text-slate-800">Prescription Review</h1>
              <p className="text-slate-400 text-sm">Please review and approve your prescription</p>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-4">
            <div className="bg-slate-50 rounded-2xl p-4">
              <p className="text-[10px] font-black text-slate-400 uppercase mb-1 flex items-center gap-1">
                <User size={10} /> Patient
              </p>
              <p className="font-bold text-slate-800">{prescription.patient?.name}</p>
              <p className="text-xs text-slate-400">ID: {prescription.patient?.patient_id}</p>
            </div>
            <div className="bg-slate-50 rounded-2xl p-4">
              <p className="text-[10px] font-black text-slate-400 uppercase mb-1 flex items-center gap-1">
                <Stethoscope size={10} /> Prescribing Doctor
              </p>
              <p className="font-bold text-slate-800">{prescription.doctor}</p>
            </div>
            <div className="bg-slate-50 rounded-2xl p-4 col-span-2">
              <p className="text-[10px] font-black text-slate-400 uppercase mb-1 flex items-center gap-1">
                <Clock size={10} /> Issued
              </p>
              <p className="font-semibold text-slate-700">
                {prescription.created_at
                  ? new Date(prescription.created_at).toLocaleString("en-US", {
                      dateStyle: "medium", timeStyle: "short",
                    })
                  : "N/A"}
              </p>
            </div>
          </div>

          {prescription.notes && (
            <div className="mt-4 p-4 bg-amber-50 border-l-4 border-amber-400 rounded-r-2xl">
              <p className="text-[10px] font-black text-amber-600 uppercase mb-1">Doctor's Notes</p>
              <p className="text-sm text-slate-700 italic">"{prescription.notes}"</p>
            </div>
          )}
        </div>

        {/* Medications */}
        <div className="bg-white rounded-3xl shadow-lg p-8">
          <h2 className="text-lg font-black text-slate-800 mb-4 flex items-center gap-2">
            <Pill size={18} className="text-indigo-500" /> Prescribed Medications
          </h2>
          <div className="space-y-3">
            {(prescription.items || []).map((item, i) => (
              <div key={i} className="flex items-start gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                <div className="bg-indigo-100 text-indigo-700 font-black text-sm w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0">
                  {i + 1}
                </div>
                <div className="flex-1">
                  <p className="font-black text-slate-800">{item.medicine}</p>
                  <div className="flex flex-wrap gap-2 mt-1">
                    <span className="text-[10px] font-bold bg-slate-200 px-2 py-1 rounded-lg text-slate-600 uppercase">
                      {item.dosage}
                    </span>
                    <span className="text-[10px] font-bold bg-indigo-600 px-2 py-1 rounded-lg text-white uppercase">
                      {item.frequency}
                    </span>
                  </div>
                  {item.notes && (
                    <p className="text-xs text-slate-400 mt-1 italic">{item.notes}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Pharmacy selection */}
        <div className="bg-white rounded-3xl shadow-lg p-8">
          <h2 className="text-lg font-black text-slate-800 mb-4 flex items-center gap-2">
            <MapPin size={18} className="text-indigo-500" /> Select Pickup Pharmacy
          </h2>
          <div className="space-y-3">
            {PHARMACIES.map(ph => (
              <label
                key={ph.id}
                className={`flex items-start gap-4 p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                  selectedPharmacy === ph.id
                    ? "border-indigo-500 bg-indigo-50"
                    : "border-slate-100 hover:border-indigo-200 bg-slate-50"
                }`}
              >
                <input
                  type="radio"
                  name="pharmacy"
                  value={ph.id}
                  checked={selectedPharmacy === ph.id}
                  onChange={() => setSelectedPharmacy(ph.id)}
                  className="mt-1 accent-indigo-600"
                />
                <div>
                  <p className="font-bold text-slate-800">{ph.name}</p>
                  <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                    <MapPin size={10} /> {ph.address}
                  </p>
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Action buttons */}
        <div className="bg-white rounded-3xl shadow-lg p-8">
          <p className="text-sm text-slate-500 mb-6 text-center">
            By approving, you confirm you have reviewed this prescription and consent to its dispensing at the selected pharmacy.
          </p>
          <div className="flex flex-col sm:flex-row gap-4">
            <button
              onClick={() => handleAction("reject")}
              disabled={submitting}
              className="flex-1 py-4 rounded-2xl border-2 border-slate-200 text-slate-600 font-black hover:bg-red-50 hover:border-red-300 hover:text-red-600 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <XCircle size={20} /> Decline
            </button>
            <button
              onClick={() => handleAction("approve")}
              disabled={submitting || !selectedPharmacy}
              className="flex-2 flex-1 py-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-black shadow-lg transition-all flex items-center justify-center gap-2 disabled:bg-slate-300 disabled:cursor-not-allowed"
            >
              {submitting
                ? <Loader2 className="animate-spin" size={20} />
                : <CheckCircle2 size={20} />
              }
              Approve Prescription
            </button>
          </div>
          {!selectedPharmacy && (
            <p className="text-center text-xs text-amber-500 mt-3 font-semibold">
              ⚠ Please select a pharmacy to approve
            </p>
          )}
        </div>

      </div>
    </div>
  );
}
