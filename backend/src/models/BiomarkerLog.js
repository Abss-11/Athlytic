
const mongoose = require("mongoose");

const biomarkerLogSchema = new mongoose.Schema(
  {
    athleteId: { type: String, required: true },
    date: { type: Date, required: true, default: Date.now },
    // Core bloodwork markers. Values are stored without universal interpretation because
    // units and reference ranges vary by lab, assay, age, and clinical context.
    hemoglobin: { type: Number },
    hematocrit: { type: Number },
    rbc: { type: Number },
    mcv: { type: Number },
    mch: { type: Number },
    mchc: { type: Number },
    mpv: { type: Number },
    rdw: { type: Number },
    wbc: { type: Number },
    platelets: { type: Number },
    neutrophils: { type: Number },
    lymphocytes: { type: Number },
    monocytes: { type: Number },
    eosinophils: { type: Number },
    basophils: { type: Number },
    absoluteNeutrophilCount: { type: Number },
    absoluteLymphocyteCount: { type: Number },
    absoluteMonocyteCount: { type: Number },
    absoluteEosinophilCount: { type: Number },
    absoluteBasophilCount: { type: Number },
    serumIron: { type: Number },
    tibc: { type: Number },
    transferrinSaturation: { type: Number },
    ferritin: { type: Number },
    vitaminD: { type: Number },
    vitaminB12: { type: Number },
    folate: { type: Number },
    tsh: { type: Number },
    freeT4: { type: Number },
    glucose: { type: Number },
    hba1c: { type: Number },
    creatinine: { type: Number },
    egfr: { type: Number },
    ast: { type: Number },
    alt: { type: Number },
    // Contextual markers. These should not become a generic readiness score.
    cortisol: { type: Number },
    testosterone: { type: Number },
    collectionTime: { type: Date },
    fasting: { type: Boolean },
    patientName: { type: String },
    labName: { type: String },
    source: { type: String },
    // How the panel entered Athlytic (e.g. "On-device image OCR",
    // "PDF text extraction", "Manual entry") so the saved card can show an
    // honest source badge long after import.
    importSource: { type: String },
    // Hash of panel date + values; unique per athlete to stop duplicate
    // imports even under concurrent submits.
    fingerprint: { type: String },
    sampleType: { type: String },
    units: { type: Object, default: {} },
    markerFindings: { type: Object, default: {} },
    referenceRangeNotes: { type: String },
    notes: { type: String },
  },
  { timestamps: true }
);

biomarkerLogSchema.index({ athleteId: 1, date: -1 });
// Partial, not sparse: athleteId is always present, so a sparse compound
// index still indexes records whose fingerprint is missing/null (as null)
// and a second such panel per athlete violates the unique constraint.
// Only string fingerprints participate, so legacy/manual panels without a
// fingerprint can coexist while duplicate imports stay blocked.
biomarkerLogSchema.index(
  { athleteId: 1, fingerprint: 1 },
  {
    unique: true,
    name: "athlete_fingerprint_unique_string",
    partialFilterExpression: { fingerprint: { $type: "string" } },
  }
);

module.exports = mongoose.models.BiomarkerLog || mongoose.model("BiomarkerLog", biomarkerLogSchema);
