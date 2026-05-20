const functions = require('firebase-functions');
const admin = require('firebase-admin');
admin.initializeApp();

const INCOMING_COLLECTION = 'incoming_prescriptions';
const VALID_STATUSES = new Set(['pending', 'received', 'preparing', 'dispensed', 'rejected']);

/**
 * FHIR Receiver Cloud Function
 *
 * Accepts two formats from the Django backend:
 *
 * 1. Single MedicationRequest  — one item prescription
 * 2. Bundle of MedicationRequests — multi-item prescription
 *
 * The Django backend also sends custom extension fields prefixed with "_":
 *   _approvalStatus, _selectedPharmacy, _deliveryAddress, _approvedAt,
 *   _selectedPharmacyName
 *
 * All items in a Bundle share the same prescriptionId (groupIdentifier).
 * We store ONE document per prescription (not per item) so the pharmacy
 * UI sees one card per prescription with a medications[] array.
 */
exports.fhirReceiver = functions.https.onRequest(async (req, res) => {
  // Allow CORS from any origin (clinic backend calls this)
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, application/fhir+json');

  if (req.method === 'OPTIONS') {
    return res.status(204).send('');
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const payload = req.body || {};
  const medicationRequests = extractMedicationRequests(payload);

  if (!medicationRequests.length) {
    return res.status(400).json({
      error: 'Invalid FHIR Resource',
      message: 'Expected MedicationRequest or Bundle containing MedicationRequest entries',
      received: payload.resourceType || null,
    });
  }

  try {
    // All items share the same prescription identity — read from the first one
    const first = medicationRequests[0];
    const prescriptionId = String(
      first.groupIdentifier?.value ||
      first.identifier?.[0]?.value ||
      first.id ||
      `rx-${Date.now()}`
    );

    // Build the medications array from all MedicationRequest items
    const medications = medicationRequests.map((resource) => {
      const med = resource.medicationCodeableConcept || {};
      const dosageItem = (resource.dosageInstruction || [{}])[0];
      return {
        name: med.text || med.coding?.[0]?.display || 'Unknown Medication',
        dosage: dosageItem.text || dosageItem.timing?.code?.text || '',
        price: 0,  // price is filled in by the Firestore REST write from Django
      };
    });

    // Patient / prescriber from first item
    const patientReference = first.subject?.reference || 'Unknown';
    const patientName      = first.subject?.display   || patientReference;
    const prescriber       = first.requester?.display  || first.requester?.reference || 'Unknown Prescriber';

    // Custom extension fields sent by Django backend
    const approvalStatus      = first._approvalStatus      || 'pending';
    const selectedPharmacy    = first._selectedPharmacy    || '';
    const selectedPharmacyName = first._selectedPharmacyName || '';
    const deliveryAddress     = first._deliveryAddress     || '';
    const approvedAt          = first._approvedAt          || '';

    const documentId = `prescription-${prescriptionId}`;
    const docRef = admin.firestore().collection(INCOMING_COLLECTION).doc(documentId);

    await docRef.set({
      // Raw FHIR for reference
      originalFhirResources: medicationRequests,
      resourceType: 'Prescription',

      // Identity
      prescriptionId,
      patientReference,
      patientName,
      prescriber,

      // Medications array (all items)
      medications,
      medicationCount: medications.length,
      // Keep single medicationName for backward compat
      medicationName: medications[0]?.name || 'Unknown Medication',
      dosageInstruction: medications[0]?.dosage || '',

      // Pharmacy workflow
      pharmacyStatus: 'pending',
      status: 'pending',

      // Patient approval (from WhatsApp flow)
      patientApprovalStatus: approvalStatus,
      approvalStatus,
      selectedPharmacy,
      selectedPharmacyName,
      deliveryAddress,
      approvedAt,

      // Metadata
      authoredOn: first.authoredOn || null,
      encounterReference: first.encounter?.reference || null,
      source: 'Dentix Clinic',
      isIncomingPrescription: true,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    return res.status(200).json({
      success: true,
      message: 'FHIR prescription received and stored',
      resourceType: payload.resourceType,
      pharmacyStatus: 'pending',
      prescriptionId,
      documentId,
      medicationCount: medications.length,
    });

  } catch (error) {
    console.error('Error processing FHIR resource:', error);
    return res.status(500).json({ error: error.message });
  }
});

/**
 * Update the pharmacy status of a stored prescription.
 */
exports.updatePrescriptionStatus = functions.https.onRequest(async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).send('');
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const { documentId, pharmacyStatus } = req.body || {};
  if (!documentId || !VALID_STATUSES.has(pharmacyStatus)) {
    return res.status(400).json({
      error: 'Invalid status update',
      allowedStatuses: Array.from(VALID_STATUSES),
    });
  }

  await admin.firestore().collection(INCOMING_COLLECTION).doc(documentId).update({
    pharmacyStatus,
    status: pharmacyStatus,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  return res.status(200).json({ success: true, documentId, pharmacyStatus });
});

/**
 * Health check endpoint.
 */
exports.healthCheck = functions.https.onRequest(async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  return res.status(200).json({
    status: 'healthy',
    service: 'fhirReceiver',
    timestamp: new Date().toISOString(),
  });
});

// ── Helpers ───────────────────────────────────────────────────────────────

function extractMedicationRequests(payload) {
  if (payload.resourceType === 'MedicationRequest') {
    return [payload];
  }
  if (payload.resourceType !== 'Bundle' || !Array.isArray(payload.entry)) {
    return [];
  }
  return payload.entry
    .map((entry) => entry && entry.resource)
    .filter((r) => r && r.resourceType === 'MedicationRequest');
}
