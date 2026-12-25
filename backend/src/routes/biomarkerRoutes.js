const express = require("express");
const { protect } = require("../middleware/auth");
const BiomarkerLog = require("../models/BiomarkerLog");
const { listRecords, createRecord, deleteRecord } = require("../utils/persistence");
const { validateBiomarkerInput } = require("../utils/requestValidation");
const { fallbackBiomarkers } = require("../data/fallbackData");
const { biomarkerFingerprint, dedupeBiomarkerRecords } = require("../utils/biomarkerDedupe");

const router = express.Router();

function stripPatientName(record) {
  if (!record || typeof record !== "object") return record;
  const { patientName: _patientName, ...safeRecord } = record;
  return safeRecord;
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
  const payload = { ...safeData, athleteId, date: safeData.date || new Date() };
  const existingRecords = await listRecords({ model: BiomarkerLog, fallback: fallbackBiomarkers, filter: { athleteId } });
  const duplicate = existingRecords.find((record) => biomarkerFingerprint(record) === biomarkerFingerprint(payload));
  if (duplicate) {
    return res.status(200).json({ ...stripPatientName(duplicate), duplicate: true, message: "This biomarker panel is already saved." });
  }
  const newLog = await createRecord({
    model: BiomarkerLog,
    fallback: fallbackBiomarkers,
    payload,
    transform: (payload, count) => ({ id: `bio-${count}`, ...payload, date: new Date().toISOString() }),
  });
  res.status(201).json(stripPatientName(newLog));
});

router.delete("/:id", protect, async (req, res) => {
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
