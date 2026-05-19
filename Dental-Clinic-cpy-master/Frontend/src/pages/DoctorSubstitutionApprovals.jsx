import React, { useContext, useEffect, useMemo, useState } from "react";
import { UserContext } from "../context/UserContext";
import { CheckCircle2, AlertTriangle, Loader2, PillBottle } from "lucide-react";

const API_BASE = "http://127.0.0.1:8000/api";

export default function DoctorSubstitutionApprovals() {
  const { user, getAccessToken } = useContext(UserContext);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [replacements, setReplacements] = useState({});
  const [busyIds, setBusyIds] = useState([]);
  const [statusMessage, setStatusMessage] = useState("");

  const authHeaders = useMemo(() => {
    const token = getAccessToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, [getAccessToken]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    fetch(`${API_BASE}/substitutions/pending/`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error("Failed to load pending substitution requests.");
        return response.json();
      })
      .then((data) => setRequests(Array.isArray(data) ? data : []))
      .catch((err) => {
        if (err.name !== "AbortError") setError(err.message || "Unable to load data.");
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [authHeaders]);

  const setReplacement = (id, value) => {
    setReplacements((prev) => ({ ...prev, [id]: value }));
  };

  const setBusy = (id, value) => {
    setBusyIds((prev) => (value ? [...prev, id] : prev.filter((item) => item !== id)));
  };

  const processAction = async (id, action) => {
    const request = requests.find((item) => item.id === id);
    if (!request) return;
    const body = { action };

    if (action === "reject") {
      const replacement = (replacements[id] || "").trim();
      if (!replacement) {
        alert("Please enter a replacement medicine before rejecting.");
        return;
      }
      body.replacement_medicine = replacement;
    }

    setBusy(id, true);
    setStatusMessage("");

    try {
      const url = `${API_BASE}/substitutions/${id}/${action}/`;
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify(body),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || data.error || "Could not process the request.");
      }

      setRequests((prev) =>
        prev.map((item) => (item.id === id ? { ...item, status: action === "approve" ? "approved" : "rejected" } : item))
      );
      setStatusMessage(`Request ${action === "approve" ? "approved" : "rejected"} successfully.`);
    } catch (err) {
      alert(err.message || "Action failed.");
    } finally {
      setBusy(id, false);
    }
  };

  if (!user || user.role !== "doctor") {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-xl w-full bg-white rounded-3xl shadow-lg p-10 text-center">
          <AlertTriangle className="mx-auto text-amber-500 mb-4" size={48} />
          <h2 className="text-2xl font-bold text-slate-800 mb-3">Access Restricted</h2>
          <p className="text-slate-500">Only users with a doctor role can manage substitution approvals.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="bg-white rounded-3xl shadow-lg p-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.25em] text-slate-400">Doctor approval dashboard</p>
              <h1 className="text-3xl font-black text-slate-900">Substitution Requests</h1>
              <p className="text-slate-500 mt-2">Review pharmacy substitution proposals and respond with approval or an alternate medicine.</p>
            </div>
            <div className="rounded-3xl bg-slate-100 px-4 py-3 text-sm text-slate-600">
              Logged in as <strong>{user.name || "Doctor"}</strong>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          {loading ? (
            <div className="rounded-3xl bg-white shadow-lg p-10 text-center">
              <Loader2 className="animate-spin mx-auto text-blue-600 mb-4" size={40} />
              <p className="text-slate-500">Loading pending substitutions...</p>
            </div>
          ) : error ? (
            <div className="rounded-3xl bg-white shadow-lg p-10 text-center">
              <AlertTriangle className="mx-auto text-red-500 mb-4" size={40} />
              <p className="text-slate-500">{error}</p>
            </div>
          ) : requests.length === 0 ? (
            <div className="rounded-3xl bg-white shadow-lg p-10 text-center">
              <PillBottle className="mx-auto text-emerald-500 mb-4" size={40} />
              <p className="text-slate-700 font-semibold">No substitution requests are pending.</p>
              <p className="text-slate-500 mt-2">Pharmacy substitution alerts will appear here once a medicine is unavailable.</p>
            </div>
          ) : (
            requests.map((request) => (
              <div key={request.id} className="rounded-3xl bg-white shadow-lg p-8">
                <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-3 items-center">
                      <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">
                        {request.status || "pending"}
                      </span>
                      <span className="text-sm text-slate-500">Request ID {request.id}</span>
                      <span className="text-sm text-slate-500">• {request.issue || "unavailable medicine"}</span>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="rounded-3xl bg-slate-50 p-4 border border-slate-100">
                        <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Patient</p>
                        <p className="mt-2 font-semibold text-slate-900">{request.patient_name || "Unknown"}</p>
                      </div>
                      <div className="rounded-3xl bg-slate-50 p-4 border border-slate-100">
                        <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Pharmacist</p>
                        <p className="mt-2 font-semibold text-slate-900">{request.pharmacist_name || "Pharmacy"}</p>
                      </div>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="rounded-3xl bg-slate-50 p-4 border border-slate-100">
                        <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Original medicine</p>
                        <p className="mt-2 font-semibold text-slate-900">{request.original_medicine || "N/A"}</p>
                      </div>
                      <div className="rounded-3xl bg-slate-50 p-4 border border-slate-100">
                        <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Suggested substitute</p>
                        <p className="mt-2 font-semibold text-slate-900">{request.suggested_substitute || "No substitute"}</p>
                      </div>
                    </div>

                    <div className="rounded-3xl bg-slate-50 p-4 border border-slate-100">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Reason</p>
                      <p className="mt-2 text-slate-700">{request.issue_description || "The pharmacy cannot dispense the original medicine."}</p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="rounded-3xl border border-slate-100 bg-slate-50 p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Recommended action</p>
                      <p className="mt-2 text-slate-700">Choose whether to approve the suggested substitute or reject it and provide a different medicine.</p>
                    </div>

                    <div className="space-y-4">
                      <label className="block text-sm font-semibold text-slate-700">
                        Alternate medicine if rejecting
                      </label>
                      <input
                        type="text"
                        value={replacements[request.id] || ""}
                        onChange={(e) => setReplacement(request.id, e.target.value)}
                        placeholder="Enter replacement medicine name"
                        className="w-full rounded-3xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-blue-400"
                      />
                    </div>

                    <div className="flex flex-col gap-3 sm:flex-row">
                      <button
                        type="button"
                        disabled={busyIds.includes(request.id) || request.status !== "pending"}
                        onClick={() => processAction(request.id, "reject")}
                        className="flex-1 rounded-3xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-red-300 hover:text-red-600 disabled:opacity-50"
                      >
                        {busyIds.includes(request.id) ? "Processing..." : "Reject & replace"}
                      </button>
                      <button
                        type="button"
                        disabled={busyIds.includes(request.id) || request.status !== "pending"}
                        onClick={() => processAction(request.id, "approve")}
                        className="flex-1 rounded-3xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {busyIds.includes(request.id) ? "Processing..." : "Approve substitute"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}

          {statusMessage && (
            <div className="rounded-3xl bg-emerald-50 border border-emerald-200 p-4 text-slate-700">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={18} className="text-emerald-600" />
                <span>{statusMessage}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
