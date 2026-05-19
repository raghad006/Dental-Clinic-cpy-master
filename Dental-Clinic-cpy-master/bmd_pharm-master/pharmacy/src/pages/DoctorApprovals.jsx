import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ClipboardList, AlertTriangle } from 'lucide-react';
import { useOrders } from '../contexts/OrdersContext';
import { useInventory } from '../contexts/InventoryContext';

function DoctorApprovals() {
  const navigate = useNavigate();
  const { orders, updateOrder } = useOrders();
  const { inventory, validateInventoryItem, getInventoryItemById } = useInventory();
  const [selectedRequestId, setSelectedRequestId] = useState(null);
  const [replacementSelections, setReplacementSelections] = useState({});
  const [rejectComment, setRejectComment] = useState('');
  const [processing, setProcessing] = useState(false);

  const pendingRequests = useMemo(() => {
    return orders.filter(order => order.isIncomingPrescription && order.approvalStatus === 'requested');
  }, [orders]);

  const selectedRequest = useMemo(() => {
    return pendingRequests.find(req => req.id === selectedRequestId) || pendingRequests[0] || null;
  }, [pendingRequests, selectedRequestId]);

  const resolvePatientName = (rx) => {
    if (rx.patientName && rx.patientName !== 'Unknown') return rx.patientName;
    return rx.patientReference?.replace('Patient/', 'Patient #') || 'Unknown Patient';
  };

  const resolvePrescriber = (rx) => {
    if (rx.prescriber && rx.prescriber !== 'Unknown') return rx.prescriber;
    return rx.originalFhirResources?.[0]?.requester?.display || 'Clinic Doctor';
  };

  const getUnavailableMedications = (rx) => {
    if (!rx?.medications) return [];
    return rx.medications.map((item) => ({
      ...item,
      validation: validateInventoryItem(item)
    })).filter(item => item.validation.status !== 'valid');
  };

  const handleApprove = async () => {
    if (!selectedRequest) return;
    try {
      setProcessing(true);
      const suggestions = selectedRequest.substitutionRequest?.suggestions || [];
      const manualSuggestions = selectedRequest.substitutionRequest?.manualSuggestions || [];
      let manualIndex = 0;

      const approvedMedications = (selectedRequest.medications || []).map((med) => {
        const suggestion = suggestions.find(
          (item) => item.originalName === med.name && item.originalDosage === med.dosage
        );

        if (suggestion) {
          return {
            ...med,
            medicineId: suggestion.suggestionId,
            substituteMedicineId: suggestion.suggestionId,
            substituteMedicine: suggestion.suggestionName,
            substitutedWith: suggestion.suggestionName,
            price: suggestion.suggestionPrice ?? med.price,
            total: (Number(med.quantity || 1) * Number(suggestion.suggestionPrice ?? med.price)),
            substituteNotes: `Doctor approved substitute: ${suggestion.suggestionName}`,
          };
        }

        const invalidMed = getUnavailableMedications(selectedRequest).find(
          unavailable => unavailable.name === med.name && unavailable.dosage === med.dosage
        );

        if (invalidMed && manualSuggestions[manualIndex]) {
          const manual = manualSuggestions[manualIndex++];
          return {
            ...med,
            medicineId: manual.suggestionId,
            substituteMedicineId: manual.suggestionId,
            substituteMedicine: manual.suggestionName,
            substitutedWith: manual.suggestionName,
            price: manual.suggestionPrice ?? med.price,
            total: (Number(med.quantity || 1) * Number(manual.suggestionPrice ?? med.price)),
            substituteNotes: `Doctor approved manual replacement: ${manual.suggestionName}`,
          };
        }

        return med;
      });

      const decision = {
        approvalStatus: 'approved',
        pharmacyStatus: 'substitution_approved',
        status: 'substitution_approved',
        approvedAt: new Date(),
        approvedBy: resolvePrescriber(selectedRequest),
        substitutionRequest: {
          ...selectedRequest.substitutionRequest,
          doctorDecision: 'approved',
          decidedAt: new Date().toISOString(),
          decidedBy: resolvePrescriber(selectedRequest),
        },
        medications: approvedMedications,
      };
      await updateOrder(selectedRequest.id, decision);
      alert('Substitution request approved. Pharmacy can now dispense approved substitute(s).');
    } catch (err) {
      console.error(err);
      alert(err.message || 'Unable to approve substitution request.');
    } finally {
      setProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!selectedRequest) return;
    const unavailable = getUnavailableMedications(selectedRequest);
    if (unavailable.length === 0) {
      return alert('No unavailable medications to reject.');
    }

    const missingSelection = unavailable.some((med, idx) => !replacementSelections[idx]);
    if (missingSelection) {
      return alert('Please choose a replacement medicine for every unavailable medication before rejecting.');
    }

    try {
      setProcessing(true);
      const replacementItems = unavailable.map((med, idx) => {
        const chosen = getInventoryItemById(replacementSelections[idx]);
        return {
          medicineId: chosen.id,
          name: chosen.name,
          dosage: chosen.strength || med.dosage,
          quantity: med.quantity || 1,
          price: chosen.price,
          total: Number(chosen.price) * Number(med.quantity || 1),
          substituteFrom: med.name,
          substituteMedicineId: chosen.id,
          substituteMedicine: chosen.name,
          substituteNotes: `Doctor replaced ${med.name} with ${chosen.name}`
        };
      });

      const updatedMedications = selectedRequest.medications.map((med) => {
        const replacementIndex = unavailable.findIndex(item => item.name === med.name && item.dosage === med.dosage);
        if (replacementIndex >= 0) {
          return replacementItems[replacementIndex];
        }
        return med;
      });

      const decisionUpdate = {
        approvalStatus: 'rejected',
        pharmacyStatus: 'pending',
        status: 'pending',
        rejectedAt: new Date(),
        rejectedBy: resolvePrescriber(selectedRequest),
        substitutionRequest: {
          ...selectedRequest.substitutionRequest,
          doctorDecision: 'rejected',
          rejectionReason: rejectComment || 'Doctor rejected suggested substitution and provided a replacement.',
          manualReplacements: replacementItems.map(item => ({
            originalName: item.substituteFrom,
            replacementName: item.name,
            replacementId: item.medicineId
          })),
          decidedAt: new Date().toISOString(),
          decidedBy: resolvePrescriber(selectedRequest)
        },
        medications: updatedMedications
      };

      await updateOrder(selectedRequest.id, decisionUpdate);
      alert('The substitution request was rejected and the order has been updated with the new prescribed medicine.');
      setReplacementSelections({});
      setRejectComment('');
    } catch (err) {
      console.error(err);
      alert(err.message || 'Unable to reject substitution request.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate(-1)} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
          <ArrowLeft size={20} className="text-gray-600" />
        </button>
        <div>
          <h2 className="text-xl font-semibold text-gray-900">Doctor Substitution Approvals</h2>
          <p className="text-sm text-gray-500">Review substitution requests from the pharmacy before any medicine is dispensed.</p>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[300px_1fr]">
        <div className="space-y-4">
          <div className="bg-white rounded-3xl border border-gray-200 p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-700 mb-4">Pending approval requests</h3>
            {pendingRequests.length === 0 ? (
              <div className="text-sm text-gray-500">No pending substitution requests right now.</div>
            ) : (
              <div className="space-y-2">
                {pendingRequests.map((rx) => (
                  <button
                    key={rx.id}
                    onClick={() => setSelectedRequestId(rx.id)}
                    className={`w-full text-left rounded-2xl p-3 border ${selectedRequest?.id === rx.id ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-white hover:bg-gray-50'}`}>
                    <div className="flex justify-between items-start gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-900 truncate">{resolvePatientName(rx)}</p>
                        <p className="text-xs text-gray-500 truncate">{resolvePrescriber(rx)}</p>
                      </div>
                      <span className="text-[11px] uppercase tracking-wide text-orange-700 bg-orange-100 px-2 py-1 rounded-full">Pending</span>
                    </div>
                    <p className="text-xs text-gray-400 mt-2">{rx.medications?.map(m => m.name).join(', ')}</p>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-3xl border border-gray-200 p-5 shadow-sm">
            <div className="flex items-center gap-3 mb-4">
              <ClipboardList size={16} className="text-blue-600" />
              <h4 className="text-sm font-semibold text-gray-700">Approval workflow</h4>
            </div>
            <ul className="space-y-3 text-sm text-gray-600">
              <li className="flex gap-2"><span className="text-blue-600">•</span> Pharmacy suggests valid substitutes and sends a request.</li>
              <li className="flex gap-2"><span className="text-blue-600">•</span> Doctor approves or rejects before dispensing.</li>
              <li className="flex gap-2"><span className="text-blue-600">•</span> Rejection must include a new available medicine.</li>
              <li className="flex gap-2"><span className="text-blue-600">•</span> Dispensing is blocked until approval.</li>
            </ul>
          </div>
        </div>

        <div className="space-y-4">
          {selectedRequest ? (
            <div className="bg-white rounded-3xl border border-gray-200 p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row justify-between gap-3 mb-5">
                <div>
                  <p className="text-xs text-gray-400 uppercase tracking-[0.18em]">Selected request</p>
                  <h3 className="mt-2 text-lg font-semibold text-gray-900">{resolvePatientName(selectedRequest)}</h3>
                  <p className="text-sm text-gray-500">Prescribed by {resolvePrescriber(selectedRequest)}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-gray-500">Request ID</p>
                  <p className="font-semibold text-gray-900">{selectedRequest.id}</p>
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-3 mb-6">
                <div className="rounded-3xl border border-gray-100 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-400">Patient</p>
                  <p className="mt-2 font-semibold text-gray-900">{resolvePatientName(selectedRequest)}</p>
                </div>
                <div className="rounded-3xl border border-gray-100 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-400">Doctor</p>
                  <p className="mt-2 font-semibold text-gray-900">{resolvePrescriber(selectedRequest)}</p>
                </div>
                <div className="rounded-3xl border border-gray-100 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-400">Requested</p>
                  <p className="mt-2 font-semibold text-gray-900">{selectedRequest.substitutionRequest?.requestedAt || selectedRequest.timestamp?.toLocaleString?.() || 'Unknown'}</p>
                </div>
              </div>

              <div className="space-y-5">
                <div className="rounded-3xl border border-gray-100 bg-slate-50 p-5">
                  <div className="flex items-center gap-2 mb-4">
                    <AlertTriangle size={18} className="text-orange-600" />
                    <h4 className="text-sm font-semibold text-gray-900">Original medication issue</h4>
                  </div>
                  <div className="space-y-3 text-sm text-gray-700">
                    {getUnavailableMedications(selectedRequest).map((med, idx) => (
                      <div key={idx} className="rounded-2xl bg-white border border-gray-200 p-3">
                        <div className="flex justify-between gap-3">
                          <div>
                            <p className="font-semibold text-gray-900">{med.name}{med.dosage ? ` — ${med.dosage}` : ''}</p>
                            <p className="text-xs text-gray-500">Quantity: {med.quantity || 1}</p>
                          </div>
                          <span className="text-xs uppercase tracking-[0.2em] font-semibold text-red-700 bg-red-100 px-2 py-1 rounded-full">
                            {med.validation.status.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="mt-2 text-xs text-gray-500">{med.validation.label}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-3xl border border-gray-100 p-5">
                  <h4 className="text-sm font-semibold text-gray-900 mb-3">Suggested substitutes</h4>
                  {selectedRequest.substitutionRequest?.suggestions?.length > 0 ? (
                    <div className="space-y-3 text-sm text-gray-700">
                      {selectedRequest.substitutionRequest.suggestions.map((suggestion, idx) => (
                        <div key={idx} className="rounded-2xl border border-blue-100 bg-blue-50 p-4">
                          <p className="font-semibold text-gray-900">{suggestion.originalName} → {suggestion.suggestionName}</p>
                          <p className="text-xs text-gray-500">Issue: {suggestion.issue.replace('_', ' ')}</p>
                          <p className="text-xs text-gray-500">Stock: {suggestion.suggestionStock}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-gray-500">No suggested substitutes were attached to this request.</p>
                  )}
                </div>

                <div className="rounded-3xl border border-gray-100 p-5 bg-slate-50">
                  <h4 className="text-sm font-semibold text-gray-900 mb-3">Doctor decision</h4>
                  <p className="text-sm text-gray-600 mb-3">Approve the proposed substitute(s) or reject them and prescribe replacements from inventory.</p>

                  <div className="space-y-4">
                    <div className="grid gap-3">
                      {getUnavailableMedications(selectedRequest).map((med, idx) => {
                        const availableOptions = inventory.filter(item => validateInventoryItem({ ...item, quantity: med.quantity }).status === 'valid');
                        return (
                          <div key={idx} className="rounded-2xl border border-gray-200 bg-white p-4">
                            <p className="text-sm font-semibold text-gray-900 mb-2">Replacement for {med.name}</p>
                            <p className="text-xs text-gray-500 mb-2">Choose an available medicine from inventory.</p>
                            <select
                              value={replacementSelections[idx] || ''}
                              onChange={(e) => setReplacementSelections(prev => ({ ...prev, [idx]: e.target.value }))}
                              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                              <option value="">Select replacement</option>
                              {availableOptions.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.name} {item.strength} • {item.stock} in stock
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                    <textarea
                      value={rejectComment}
                      onChange={(e) => setRejectComment(e.target.value)}
                      placeholder="Optional comment for the pharmacy..."
                      className="w-full rounded-3xl border border-gray-200 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      rows={3}
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
                <button
                  onClick={() => setSelectedRequestId(null)}
                  className="w-full sm:w-auto px-5 py-3 rounded-3xl border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >Switch Request</button>
                <button
                  onClick={handleReject}
                  disabled={processing}
                  className="w-full sm:w-auto px-5 py-3 rounded-3xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-70"
                >Reject & Prescribe New</button>
                <button
                  onClick={handleApprove}
                  disabled={processing}
                  className="w-full sm:w-auto px-5 py-3 rounded-3xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-70"
                >Approve Substitution</button>
              </div>
            </div>
          ) : (
            <div className="rounded-3xl border border-dashed border-gray-200 bg-white p-8 text-center text-gray-500">
              <ClipboardList size={36} className="mx-auto mb-4" />
              <p className="text-sm">Select a pending substitution request to review and decide.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default DoctorApprovals;
