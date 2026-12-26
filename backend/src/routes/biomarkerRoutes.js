const express = require("express");
const { protect } = require("../middleware/auth");
const BiomarkerLog = require("../models/BiomarkerLog");
const { listRecords, createRecord, updateRecord, deleteRecord } = require("../utils/persistence");
const { validateBiomarkerInput } = require("../utils/requestValidation");
const { fallbackBiomarkers } = require("../data/fallbackData");
const {
  BIOMARKER_VALUE_KEYS,
  biomarkerFingerprint,
  biomarkerValuesFingerprint,
  biomarkerFingerprintHash,
  dedupeBiomarkerRecords,
} = require("../utils/biomarkerDedupe");

const router = express.Router();

function stripPatientName(record) {
  if (!record || typeof record !== "object") return record;
  const { patientName: _patientName, fingerprint: _fingerprint, ...safeRecord } = record;
  return safeRecord;
}

function defaultImportSource(data) {
  if (data.importSource) return data.importSource;
  return data.markerFindings && Object.keys(data.markerFindings).length > 0
    ? "Report import"
    : "Manual entry";
}

function findDuplicate(records, payload, { hasExplicitDate, excludeId } = {}) {
  const fingerprint = biomarkerFingerprint(payload);
  const valuesFingerprint = biomarkerValuesFingerprint(payload);
  return records.find((record) => {
    if (excludeId && String(record.id) === String(excludeId)) return false;
    if (biomarkerFingerprint(record) === fingerprint) return true;
    // A re-import whose panel date could not be read gets stamped with the
    // save date, so date+values would never match the original. Identical
    // values with no explicit date are the same report, not a new panel.
    return !hasExplicitDate && biomarkerValuesFingerprint(record) === valuesFingerprint;
  });
}

router.get("/", protect, async (req, res) => {
  const athleteId = req.user?.sub;
  const athleteRecords = dedupeBiomarkerRecords(await listRecords({ model: BiomarkerLog, fallback: fallbackBiomarkers, filter: { athleteId } }));
  // Sort descending by date
  athleteRecords.sort((a, b) => new Date(b.date) - new Date(a.date));
  res.json(athleteRecords.map(stripPatientName));
});

router.post("/", protect, async (req, res) => {
  const athleteId = req.user?.sub;
  const validation = validateBiomarkerInput(req.body);
  if (!validation.isValid) {
    return res.status(400).json({ message: "Biomarker input validation failed.", errors: validation.errors });
  }

  const { patientName: _patientName, ...safeData } = validation.data;
  const hasExplicitDate = Boolean(safeData.date);
  const payload = {
    ...safeData,
    athleteId,
    date: safeData.date || new Date(),
    importSource: defaultImportSource(safeData),
  };
  payload.fingerprint = biomarkerFingerprintHash(payload);
  const existingRecords = await listRecords({ model: BiomarkerLog, fallback: fallbackBiomarkers, filter: { athleteId } });
  const duplicate = findDuplicate(existingRecords, payload, { hasExplicitDate });
  if (duplicate) {
    return res.status(200).json({ ...stripPatientName(duplicate), duplicate: true, message: "This biomarker panel is already saved." });
  }
  try {
    const newLog = await createRecord({
      model: BiomarkerLog,
      fallback: fallbackBiomarkers,
      payload,
      transform: (entry, count) => ({ id: `bio-${count}`, ...entry, date: entry.date || new Date().toISOString() }),
    });
    return res.status(201).json(stripPatientName(newLog));
  } catch (error) {
    // Unique athlete+fingerprint index: a concurrent submit of the same
    // panel won the race. Report it as the duplicate it is, not a 500.
    if (error?.code === 11000) {
      const records = await listRecords({ model: BiomarkerLog, fallback: fallbackBiomarkers, filter: { athleteId } });
      const winner = findDuplicate(records, payload, { hasExplicitDate: true });
      if (winner) {
        return res.status(200).json({ ...stripPatientName(winner), duplicate: true, message: "This biomarker panel is already saved." });
      }
    }
    throw error;
  }
});

router.put("/:id", protect, async (req, res) => {
  const athleteId = req.user?.sub;
  const records = await listRecords({ model: BiomarkerLog, fallback: fallbackBiomarkers, filter: { athleteId } });
  const ownedRecord = records.find((record) => String(record.id) === String(req.params.id));
  if (!ownedRecord) {
    return res.status(404).json({ message: "Biomarker record not found." });
  }

  const validation = validateBiomarkerInput(req.body);
  if (!validation.isValid) {
    return res.status(400).json({ message: "Biomarker input validation failed.", errors: validation.errors });
  }

  const { patientName: _patientName, ...safeData } = validation.data;
  const payload = {
    ...safeData,
    date: safeData.date || ownedRecord.date,
    importSource: safeData.importSource || ownedRecord.importSource || defaultImportSource(safeData),
    // Fields cleared in the edit form must actually clear, not keep the
    // previously saved value.
    collectionTime: safeData.collectionTime ?? null,
    fasting: safeData.fasting ?? null,
    labName: safeData.labName ?? "",
    source: safeData.source ?? "",
    sampleType: safeData.sampleType ?? "",
    referenceRangeNotes: safeData.referenceRangeNotes ?? "",
    notes: safeData.notes ?? "",
    units: safeData.units ?? {},
    markerFindings: safeData.markerFindings ?? {},
  };
  for (const key of BIOMARKER_VALUE_KEYS) {
    if (payload[key] === undefined) payload[key] = null;
  }
  payload.fingerprint = biomarkerFingerprintHash(payload);

  const duplicate = findDuplicate(records, payload, { hasExplicitDate: true, excludeId: req.params.id });
  if (duplicate) {
    return res.status(409).json({
      ...stripPatientName(duplicate),
      duplicate: true,
      message: "Another saved panel already has this date and these values. Edit that panel instead.",
    });
  }

  try {
    const updated = await updateRecord({
      model: BiomarkerLog,
      fallback: fallbackBiomarkers,
      id: req.params.id,
      payload,
    });
    if (!updated) {
      return res.status(404).json({ message: "Biomarker record not found." });
    }
    return res.json(stripPatientName(updated));
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        duplicate: true,
        message: "Another saved panel already has this date and these values. Edit that panel instead.",
      });
    }
    throw error;
  }
});

router.delete("/:id", protect, async (req, res) => {
  // Destructive and irreversible: require the same explicit confirmation
  // the UI collects, so a stray request cannot wipe a lab panel.
  if (req.body?.confirmation !== "DELETE") {
    return res.status(400).json({ message: "Confirm deletion to remove this biomarker panel." });
  }
  const records = await listRecords({ model: BiomarkerLog, fallback: fallbackBiomarkers, filter: { athleteId: req.user.sub } });
  const ownedRecord = records.find((record) => String(record.id) === String(req.params.id));
  if (!ownedRecord) {
    return res.status(404).json({ message: "Biomarker record not found." });
  }

  await deleteRecord({
    model: BiomarkerLog,
    fallback: fallbackBiomarkers,
    id: req.params.id,
  });
  res.status(204).send();
});

module.exports = router;
