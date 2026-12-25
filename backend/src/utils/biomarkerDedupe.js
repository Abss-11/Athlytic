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

function biomarkerFingerprint(record = {}) {
  const values = BIOMARKER_VALUE_KEYS.reduce((result, key) => {
    if (record[key] !== undefined && record[key] !== null) result[key] = record[key];
    return result;
  }, {});

  return JSON.stringify([
    dateKey(record.date || record.collectionTime || record.createdAt),
    String(record.labName || "").trim().toLowerCase(),
    String(record.sampleType || "").trim().toLowerCase(),
    values,
  ]);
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

module.exports = { biomarkerFingerprint, dedupeBiomarkerRecords };
