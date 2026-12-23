
const mongoose = require("mongoose");

const biomarkerLogSchema = new mongoose.Schema(
  {
    athleteId: { type: String, required: true },
    date: { type: Date, required: true, default: Date.now },
    // Core bloodwork markers. Values are stored without universal interpretation because
    // units and reference ranges vary by lab, assay, age, and clinical context.
    hemoglobin: { type: Number },
    hematocrit: { type: Number },
    mcv: { type: Number },
    wbc: { type: Number },
    platelets: { type: Number },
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
    sampleType: { type: String },
    units: { type: Object, default: {} },
    referenceRangeNotes: { type: String },
    notes: { type: String },
  },
  { timestamps: true }
);

biomarkerLogSchema.index({ athleteId: 1, date: -1 });

module.exports = mongoose.models.BiomarkerLog || mongoose.model("BiomarkerLog", biomarkerLogSchema);
