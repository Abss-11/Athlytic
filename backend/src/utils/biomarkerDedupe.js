const crypto = require("node:crypto");

const BIOMARKER_VALUE_KEYS = [
  "hemoglobin", "hematocrit", "rbc", "mcv", "mch", "mchc", "mpv", "rdw", "wbc", "platelets",
  "neutrophils", "lymphocytes", "monocytes", "eosinophils", "basophils", "absoluteNeutrophilCount",
  "absoluteLymphocyteCount", "absoluteMonocyteCount", "absoluteEosinophilCount", "absoluteBasophilCount",
  "serumIron", "tibc", "transferrinSaturation", "ferritin", "vitaminD", "vitaminB12", "folate",
  "tsh", "freeT4", "glucose", "hba1c", "creatinine", "egfr", "ast", "alt", "cortisol", "testosterone",
];

function dateKey(value) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : "unknown";
}

function normalizedValues(record = {}) {
  return BIOMARKER_VALUE_KEYS.reduce((result, key) => {
    const raw = record[key];
    if (raw === undefined || raw === null || raw === "") return result;
    const numeric = Number(raw);
    // Canonicalise 9.50 / "9.5" / 9.5 so a re-import of the same report
    // fingerprints identically regardless of formatting.
    result[key] = Number.isFinite(numeric) ? String(numeric) : String(raw).trim();
    return result;
  }, {});
}

// Values-only fingerprint: catches re-importing the same report when the
// parser could not read a panel date (the save date would otherwise differ).
function biomarkerValuesFingerprint(record = {}) {
  return JSON.stringify(normalizedValues(record));
}

// Panel fingerprint: date + values only. Lab/sample wording varies between
// imports of the same report, so it must not defeat duplicate detection.
// Identical values on a genuinely different date remain a separate panel.
function biomarkerFingerprint(record = {}) {
  return JSON.stringify([
    dateKey(record.date || record.collectionTime || record.createdAt),
    normalizedValues(record),
  ]);
}

function biomarkerFingerprintHash(record = {}) {
  return crypto.createHash("sha256").update(biomarkerFingerprint(record)).digest("hex");
}

function dedupeBiomarkerRecords(records = []) {
  const seen = new Set();
  return records.filter((record) => {
    const fingerprint = biomarkerFingerprint(record);
    if (seen.has(fingerprint)) return false;
    seen.add(fingerprint);
    return true;
  });
}

module.exports = {
  BIOMARKER_VALUE_KEYS,
  biomarkerFingerprint,
  biomarkerValuesFingerprint,
  biomarkerFingerprintHash,
  dedupeBiomarkerRecords,
};
