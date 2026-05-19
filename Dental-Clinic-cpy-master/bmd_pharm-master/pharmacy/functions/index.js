const functions = require('firebase-functions');
const admin = require('firebase-admin');
admin.initializeApp();

const INCOMING_COLLECTION = 'incoming_prescriptions';
const VALID_STATUSES = new Set(['pending', 'received', 'preparing', 'dispensed', 'rejected']);

/**
 * FHIR Receiver Cloud Function
 *
 * Receives FHIR R4 MedicationRequest resources from Dentix Clinic. A request
 * may be a single MedicationRequest or a Bundle containing MedicationRequest
 * entries. Each MedicationRequest is stored separately for the pharmacy UI.
 */
exports.fhirReceiver = functions.https.onRequest(async (req, res) => {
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
    const saved = [];
    const batch = admin.firestore().batch();

    medicationRequests.forEach((resource) => {
      const parsed = parseMedicationRequest(resource);
      const documentId = `${parsed.prescriptionId}-${resource.id || Date.now()}`;
      const docRef = admin.firestore().collection(INCOMING_COLLECTION).doc(documentId);

      batch.set(docRef, {
        originalFhirResource: resource,
        resourceType: resource.resourceType,
        prescriptionId: parsed.prescriptionId,
        patientReference: parsed.patientReference,
        patientName: parsed.patientName,
        prescriber: parsed.prescriber,
        medicationName: parsed.medicationName,
        dosageInstruction: parsed.dosageInstruction,
        authoredOn: parsed.authoredOn,
        encounterReference: parsed.encounterReference,
        pharmacyStatus: 'pending',
        status: 'pending',
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
        source: 'Dentix Clinic',
        isIncomingPrescription: true,
      }, { merge: true });

      saved.push({
        documentId,
        prescriptionId: parsed.prescriptionId,
        medicationRequestId: resource.id || null,
      });
    });

    await batch.commit();

    return res.status(200).json({
      success: true,
      message: 'FHIR MedicationRequest received',
      resourceType: payload.resourceType,
      pharmacyStatus: 'received',
      savedCount: saved.length,
      saved,
    });
  } catch (error) {
    console.error('Error processing FHIR resource:', error);
    return res.status(500).json({ error: error.message });
  }
});

exports.updatePrescriptionStatus = functions.https.onRequest(async (req, res) => {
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

exports.healthCheck = functions.https.onRequest(async (req, res) => {
  return res.status(200).json({
    status: 'healthy',
    service: 'fhirReceiver',
    timestamp: new Date().toISOString(),
  });
});

function extractMedicationRequests(payload) {
  if (payload.resourceType === 'MedicationRequest') {
    return [payload];
  }

  if (payload.resourceType !== 'Bundle' || !Array.isArray(payload.entry)) {
    return [];
  }

  return payload.entry
    .map((entry) => entry && entry.resource)
    .filter((resource) => resource && resource.resourceType === 'MedicationRequest');
}

function parseMedicationRequest(resource) {
  const patientReference = resource.subject?.reference || 'Unknown';
  const patientName = resource.subject?.display || patientReference;
  const prescriber = resource.requester?.display || resource.requester?.reference || 'Unknown Prescriber';
  const medicationName = resource.medicationCodeableConcept?.text ||
    resource.medicationCodeableConcept?.coding?.[0]?.display ||
    'Unknown Medication';
  const dosageInstruction = resource.dosageInstruction?.[0]?.text ||
    resource.dosageInstruction?.[0]?.timing?.code?.text ||
    '';
  const prescriptionId = resource.groupIdentifier?.value ||
    resource.identifier?.[0]?.value ||
    resource.id ||
    'unknown';

  return {
    prescriptionId: String(prescriptionId),
    patientReference,
    patientName,
    prescriber,
    medicationName,
    dosageInstruction,
    authoredOn: resource.authoredOn || null,
    encounterReference: resource.encounter?.reference || null,
  };
}
