export type BiomarkerKey =
  | "hemoglobin"
  | "hematocrit"
  | "rbc"
  | "mcv"
  | "mch"
  | "mchc"
  | "mpv"
  | "rdw"
  | "wbc"
  | "platelets"
  | "neutrophils"
  | "lymphocytes"
  | "monocytes"
  | "eosinophils"
  | "basophils"
  | "absoluteNeutrophilCount"
  | "absoluteLymphocyteCount"
  | "absoluteMonocyteCount"
  | "absoluteEosinophilCount"
  | "absoluteBasophilCount"
  | "serumIron"
  | "tibc"
  | "transferrinSaturation"
  | "ferritin"
  | "vitaminD"
  | "vitaminB12"
  | "folate"
  | "tsh"
  | "freeT4"
  | "glucose"
  | "hba1c"
  | "creatinine"
  | "egfr"
  | "ast"
  | "alt"
  | "cortisol"
  | "testosterone";

export type BiomarkerConfidence = "high" | "medium" | "low";
export type BiomarkerPlausibility = "within_range" | "outside_range" | "unknown";

export type BiomarkerFinding = {
  value: string;
  unit: string;
  observedUnit?: string;
  sourceSnippet: string;
  confidence: BiomarkerConfidence;
  confidencePercent: number;
  plausibility: BiomarkerPlausibility;
  reviewRequired: boolean;
  reason: string;
};

export type ParsedBiomarkers = {
  values: Record<BiomarkerKey, string>;
  units: Record<BiomarkerKey, string>;
  markerFindings: Partial<Record<BiomarkerKey, BiomarkerFinding>>;
  metadata: {
    patientName: string;
    labName: string;
    date: string;
    collectionTime: string;
    fasting: string;
    sampleType: string;
    referenceRangeNotes: string;
  };
  source: string;
  detected: number;
};

const unitPattern = "mL\\/min\\/1\\.73m2|10\\^12\\/L|10\\^9\\/L|10\\^3\\/uL|10\\^3\\/L|x10\\^3\\/uL|uIU\\/mL|mIU\\/L|mmol\\/L|umol\\/L|nmol\\/L|pmol\\/L|pg\\/mL|ng\\/mL|ng\\/dL|mg\\/dL|mcg\\/dL|µg\\/dL|µg\\/L|g\\/dL|g\\/dl|g\\/L|IU\\/L|U\\/L|fL|pg|%";

const CANONICAL_UNITS: Record<BiomarkerKey, string> = {
  hemoglobin: "g/dL",
  hematocrit: "%",
  rbc: "10^12/L",
  mcv: "fL",
  mch: "pg",
  mchc: "g/dL",
  mpv: "fL",
  rdw: "%",
  wbc: "10^3/uL",
  platelets: "10^3/uL",
  neutrophils: "%",
  lymphocytes: "%",
  monocytes: "%",
  eosinophils: "%",
  basophils: "%",
  absoluteNeutrophilCount: "10^9/L",
  absoluteLymphocyteCount: "10^9/L",
  absoluteMonocyteCount: "10^9/L",
  absoluteEosinophilCount: "10^9/L",
  absoluteBasophilCount: "10^9/L",
  serumIron: "mcg/dL",
  tibc: "mcg/dL",
  transferrinSaturation: "%",
  ferritin: "ng/mL",
  vitaminD: "ng/mL",
  vitaminB12: "pg/mL",
  folate: "ng/mL",
  tsh: "mIU/L",
  freeT4: "ng/dL",
  glucose: "mg/dL",
  hba1c: "%",
  creatinine: "mg/dL",
  egfr: "mL/min/1.73m2",
  ast: "U/L",
  alt: "U/L",
  cortisol: "mcg/dL",
  testosterone: "ng/dL",
};

const PLAUSIBILITY_RANGES: Record<BiomarkerKey, [number, number]> = {
  hemoglobin: [0, 30],
  hematocrit: [0, 100],
  rbc: [0, 20],
  mcv: [20, 200],
  mch: [0, 100],
  mchc: [0, 100],
  mpv: [0, 50],
  rdw: [0, 100],
  wbc: [0, 500],
  platelets: [0, 2000],
  neutrophils: [0, 100],
  lymphocytes: [0, 100],
  monocytes: [0, 100],
  eosinophils: [0, 100],
  basophils: [0, 100],
  absoluteNeutrophilCount: [0, 500],
  absoluteLymphocyteCount: [0, 500],
  absoluteMonocyteCount: [0, 500],
  absoluteEosinophilCount: [0, 500],
  absoluteBasophilCount: [0, 500],
  serumIron: [0, 1000],
  tibc: [0, 3000],
  transferrinSaturation: [0, 100],
  ferritin: [0, 10000],
  vitaminD: [0, 10000],
  vitaminB12: [0, 10000],
  folate: [0, 10000],
  tsh: [0, 100],
  freeT4: [0, 100],
  glucose: [0, 2000],
  hba1c: [0, 30],
  creatinine: [0, 30],
  egfr: [0, 500],
  ast: [0, 10000],
  alt: [0, 10000],
  cortisol: [0, 1000],
  testosterone: [0, 10000],
};

function normalizeUnit(unit: string): string {
  const normalized = unit.trim().replace(/\s+/g, "").toLowerCase();
  const aliases: Record<string, string> = {
    "g/dl": "g/dL",
    "g/l": "g/L",
    "fl": "fL",
    "pg": "pg",
    "%": "%",
    "miu/l": "mIU/L",
    "uiu/ml": "uIU/mL",
    "mmol/l": "mmol/L",
    "umol/l": "umol/L",
    "nmol/l": "nmol/L",
    "pmol/l": "pmol/L",
    "u/l": "U/L",
    "iu/l": "IU/L",
    "pg/ml": "pg/mL",
    "ng/ml": "ng/mL",
    "ng/dl": "ng/dL",
    "mg/dl": "mg/dL",
    "ml/min/1.73m2": "mL/min/1.73m2",
    "10^3/ul": "10^3/uL",
    "x10^3/ul": "10^3/uL",
    "10^3/l": "10^3/L",
    "10^9/l": "10^9/L",
    "10^12/l": "10^12/L",
    "mcg/dl": "mcg/dL",
    "µg/dl": "µg/dL",
    "µg/l": "µg/L",
  };
  return aliases[normalized] ?? unit.trim();
}

function convertToCanonicalUnit(key: BiomarkerKey, value: number, observedUnit: string, canonicalUnit: string) {
  if (!observedUnit || observedUnit === canonicalUnit) return { value, converted: false, factor: 1 };

  const conversionFactors: Partial<Record<BiomarkerKey, Record<string, number>>> = {
    hemoglobin: { "g/L": 0.1 },
    mchc: { "g/L": 0.1 },
    // Some CBC reports print the conventional 10^3/uL values with a 10^3/L label.
    // Preserve the report number and make the normalization explicit instead of
    // silently dividing a clinically plausible result by 1,000.
    wbc: { "10^3/L": 1, "10^9/L": 1 },
    platelets: { "10^3/L": 1, "10^9/L": 1 },
    vitaminD: { "µg/L": 1 },
    tsh: { "uIU/mL": 1 },
    glucose: { "mmol/L": 18.0182 },
    creatinine: { "umol/L": 0.011312 },
    freeT4: { "pmol/L": 0.0777 },
    cortisol: { "nmol/L": 0.03621 },
    testosterone: { "nmol/L": 28.84 },
  };
  const factor = conversionFactors[key]?.[observedUnit];
  return factor ? { value: value * factor, converted: true, factor } : { value, converted: false, factor: 1 };
}

const makeMetricPattern = (label: string) =>
  new RegExp("\\b(?:"
    + label
    + ")\\b\\D{0,80}(-?\\d+(?:[.,]\\d+)?)(?:\\s*("
    + unitPattern
    + "))?", "i");

const vitaminDPattern = new RegExp(
  "(?:25\\s*-?\\s*(?:oh\\s*d|hydroxy(?:vitamin)?\\s*d)|vitamin\\s*d(?:3)?)(?:\\s*\\(\\s*25\\s*-\\s*oh\\s*\\))?\\s*[:=,-]?\\s*(-?\\d+(?:[.,]\\d+)?)(?:\\s*("
    + unitPattern
    + "))?",
  "i"
);

const metricPatterns: Record<BiomarkerKey, RegExp> = {
  hemoglobin: makeMetricPattern("hemoglobin|haemoglobin|aemoglobin|hb"),
  hematocrit: makeMetricPattern("hematocrit|hct|packed cell\\s*,?\\s*volume|pcv"),
  rbc: makeMetricPattern("red blood cells?(?: count)?|rbc"),
  mcv: makeMetricPattern("mean corpuscular volume|mcv"),
  mch: makeMetricPattern("mch(?!c)"),
  mchc: makeMetricPattern("mchc"),
  mpv: makeMetricPattern("mpv"),
  rdw: makeMetricPattern("rdw"),
  wbc: makeMetricPattern("white blood cells?(?: count)?|total leucocyte count|total leukocyte count|wbc|tlc"),
  platelets: makeMetricPattern("platelets?(?: count)?|plt"),
  neutrophils: makeMetricPattern("neutrophils?"),
  lymphocytes: makeMetricPattern("lymphocytes?"),
  monocytes: makeMetricPattern("monocytes?"),
  eosinophils: makeMetricPattern("eosinophils?"),
  basophils: makeMetricPattern("basophils?"),
  absoluteNeutrophilCount: makeMetricPattern("absolute neutrophil count|anc"),
  absoluteLymphocyteCount: makeMetricPattern("absolute lymphocytes? count|alc"),
  absoluteMonocyteCount: makeMetricPattern("absolute monocytes? count|amc"),
  absoluteEosinophilCount: makeMetricPattern("absolute eosin(?:o|i)phils? count|aec"),
  absoluteBasophilCount: makeMetricPattern("absolute basophils? count|abc"),
  serumIron: makeMetricPattern("serum iron|iron"),
  tibc: makeMetricPattern("total iron binding capacity|tibc"),
  transferrinSaturation: makeMetricPattern("transferrin saturation|iron saturation"),
  ferritin: makeMetricPattern("ferritin"),
  vitaminD: vitaminDPattern,
  vitaminB12: makeMetricPattern("vitamin\\s*b12|b12|cobalamin"),
  folate: makeMetricPattern("folate|folic acid"),
  tsh: makeMetricPattern("thyroid stimulating hormone|tsh"),
  freeT4: makeMetricPattern("free\\s*t4|ft4|free thyroxine"),
  glucose: makeMetricPattern("fasting glucose|blood glucose|glucose"),
  hba1c: makeMetricPattern("hemoglobin a1c|hba1c|a1c"),
  creatinine: makeMetricPattern("creatinine"),
  egfr: makeMetricPattern("estimated glomerular filtration rate|egfr|e-gfr"),
  ast: makeMetricPattern("aspartate aminotransferase|ast|sgot"),
  alt: makeMetricPattern("alanine aminotransferase|alt|sgpt"),
  cortisol: makeMetricPattern("cortisol"),
  testosterone: makeMetricPattern("testosterone"),
};

function extractMetrics(text: string, imageOcr = false): {
  values: Record<BiomarkerKey, string>;
  units: Record<BiomarkerKey, string>;
  markerFindings: Partial<Record<BiomarkerKey, BiomarkerFinding>>;
} {
  const normalizedText = text.replace(/\u00a0/g, " ").replace(/\r/g, " ");
  const values = {} as Record<BiomarkerKey, string>;
  const units = {} as Record<BiomarkerKey, string>;
  const markerFindings: Partial<Record<BiomarkerKey, BiomarkerFinding>> = {};

  Object.entries(metricPatterns).forEach(([key, pattern]) => {
    const match = normalizedText.match(pattern);
    const biomarkerKey = key as BiomarkerKey;
    const rawValue = match?.[1]?.replace(",", ".") ?? "";
    const observedUnit = match?.[2] ? normalizeUnit(match[2]) : "";
    const canonicalUnit = CANONICAL_UNITS[biomarkerKey];
    const numericRawValue = Number(rawValue);
    const convertedValue = Number.isFinite(numericRawValue)
      ? convertToCanonicalUnit(biomarkerKey, numericRawValue, observedUnit, canonicalUnit)
      : { value: numericRawValue, converted: false, factor: 1 };
    const normalizedValue = convertedValue.converted && convertedValue.factor !== 1
      ? String(Math.round((convertedValue.value + Number.EPSILON) * 10000) / 10000)
      : rawValue;
    values[biomarkerKey] = normalizedValue;
    units[biomarkerKey] = canonicalUnit;

    if (!rawValue || match?.index === undefined) return;

    const sourceSnippet = normalizedText
      .slice(Math.max(0, match.index - 30), match.index + Math.min(220, match[0].length + 160))
      .replace(/\s+/g, " ")
      .trim();
    const numericValue = Number(normalizedValue);
    const range = PLAUSIBILITY_RANGES[biomarkerKey];
    const plausibility: BiomarkerPlausibility = Number.isFinite(numericValue) && range
      ? numericValue >= range[0] && numericValue <= range[1] ? "within_range" : "outside_range"
      : "unknown";
    const unsupportedUnit = Boolean(observedUnit && observedUnit !== canonicalUnit && !convertedValue.converted);
    const confidence: BiomarkerConfidence = plausibility === "outside_range" || unsupportedUnit
      ? "low"
      : imageOcr || !observedUnit
        ? "medium"
        : "high";
    const confidencePercent = confidence === "high" ? 95 : confidence === "medium" ? 70 : 35;
    const reasons: string[] = [];
    if (imageOcr) reasons.push("Image OCR requires manual review.");
    if (!observedUnit) reasons.push("No report unit was detected.");
    if (convertedValue.converted) reasons.push(`Converted from report unit ${observedUnit} to canonical ${canonicalUnit} using an explicit unit factor; the source snippet retains the original value.`);
    if (unsupportedUnit) reasons.push(`Report unit ${observedUnit} differs from canonical ${canonicalUnit}; value was not converted.`);
    if (plausibility === "outside_range") reasons.push("Value is outside the parser plausibility range; no repair was applied.");
    if (reasons.length === 0) reasons.push("Value and unit matched the report text and parser sanity range.");

    markerFindings[biomarkerKey] = {
      value: normalizedValue,
      unit: canonicalUnit,
      ...(observedUnit ? { observedUnit } : {}),
      sourceSnippet,
      confidence,
      confidencePercent,
      plausibility,
      reviewRequired: confidence !== "high",
      reason: reasons.join(" "),
    };
  });

  return { values, units, markerFindings };
}

function findLabeledValue(text: string, labels: string): string {
  const pattern = new RegExp("(?:"
    + labels
    + ")\\s*[:\\-]\\s*([^\\r\\n]+)", "i");
  const match = text.match(pattern);
  return match?.[1]?.replace(/["']/g, "").trim() ?? "";
}

function normalizeDate(value: string): string {
  const isoMatch = value.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) return isoMatch[1] + "-" + isoMatch[2].padStart(2, "0") + "-" + isoMatch[3].padStart(2, "0");

  const monthFirstMatch = value.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (monthFirstMatch) {
    const first = Number(monthFirstMatch[1]);
    const second = Number(monthFirstMatch[2]);
    const month = first > 12 ? second : first;
    const day = first > 12 ? first : second;
    return monthFirstMatch[3] + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
  }

  const monthNames: Record<string, string> = {
    jan: "01", january: "01", feb: "02", february: "02", mar: "03", march: "03", apr: "04", april: "04",
    may: "05", jun: "06", june: "06", jul: "07", july: "07", aug: "08", august: "08", sep: "09", sept: "09",
    september: "09", oct: "10", october: "10", nov: "11", november: "11", dec: "12", december: "12",
  };
  const dayMonthYear = value.match(/(\d{1,2})[\s/-]+([A-Za-z]{3,9})[\s/-]+(\d{4})/);
  if (dayMonthYear && monthNames[dayMonthYear[2].toLowerCase()]) {
    return dayMonthYear[3] + "-" + monthNames[dayMonthYear[2].toLowerCase()] + "-" + dayMonthYear[1].padStart(2, "0");
  }

  const monthDayYear = value.match(/([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/);
  if (!monthDayYear || !monthNames[monthDayYear[1].toLowerCase()]) return "";

  return monthDayYear[3] + "-" + monthNames[monthDayYear[1].toLowerCase()] + "-" + monthDayYear[2].padStart(2, "0");
}

function normalizeTime(value: string): string {
  const match = value.match(/(\d{1,2}):(\d{2})(?:\s*([ap]\.?m\.?))?/i);
  if (!match) return "";

  let hour = Number(match[1]);
  const minute = match[2];
  const meridiem = match[3]?.toLowerCase().replace(/\./g, "");
  if (meridiem === "pm" && hour < 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;
  return String(hour).padStart(2, "0") + ":" + minute;
}

function extractMetadata(text: string) {
  const cleanPatientName = (value: string) => value
    .split(/\s+(?:service order date\s*&\s*time|gender\s*\/\s*age|uhid|lab\s*no|ref\s*doctor|centre)\s*:?/i)[0]
    .trim();
  const labeledPatientName = cleanPatientName(findLabeledValue(text, "patient\\s*(?:name|details)?"));
  const ocrPatientName = cleanPatientName(
    text.match(/\bpatient\s*(?:name|details)?\s*:?[\t ]+([^\r\n]+)/i)?.[1] ?? "",
  );
  const nameBeforeCentre = text.match(/\b(?:mr|mrs|ms|miss)\.?\s+[A-Za-z][A-Za-z.'-]*(?:\s+[A-Za-z][A-Za-z.'-]*){1,4}(?=\s+centre\b)/i)?.[0]?.trim() ?? "";
  const patientName = [labeledPatientName, ocrPatientName, nameBeforeCentre]
    .find((value) => value && !/^(?:ne|na|n\/a|unknown|not provided)$/i.test(value)) ?? "";
  const labName = findLabeledValue(text, "(?:lab(?:oratory)?|facility|clinic)(?:\\s*name)?")
    || findLabeledValue(text, "test\\s*performed\\s*at")
    || findLabeledValue(text, "centre")
    || text.match(/central clinical laboratory(?:\\s*\\([^)]+\\))?/i)?.[0]
    || "";
  const dateTimeValue = findLabeledValue(text, "(?:collection|test|panel|report)\\s*date(?:\\s*(?:[/&]|and)\\s*time)?|date\\s*of\\s*collection");
  const date = normalizeDate(dateTimeValue);
  const collectionTime = normalizeTime(dateTimeValue)
    || normalizeTime(findLabeledValue(text, "(?:collection|test|sample)\\s*time|time\\s*of\\s*collection"));
  const fastingValue = findLabeledValue(text, "fasting(?:\\s*status)?").toLowerCase();
  const fasting = fastingValue.startsWith("y") || fastingValue === "true" ? "true" : fastingValue.startsWith("n") || fastingValue === "false" ? "false" : "";
  const sampleType = findLabeledValue(text, "sample\\s*type|specimen")
    || text.match(/\bsample\s*[-:]\s*\(([^)]+)\)/i)?.[1]
    || text.match(/CBC\s*\([^)]*\),\s*([A-Za-z]+)/i)?.[1]
    || "";
  const referenceRangeNotes = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /reference\s*range|ref(?:erence)?\s*:/i.test(line) && /\d+\s*[-–]\s*\d+/.test(line))
    .join("; ");

  return { patientName, labName, date, collectionTime, fasting, sampleType, referenceRangeNotes };
}

async function extractPdfText(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.mjs", import.meta.url).toString();
  const document = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: string[] = [];

  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
  }

  return pages.join("\n");
}

async function extractPdfImageText(file: File): Promise<string> {
  if (typeof document === "undefined") {
    throw new Error("This scanned PDF needs browser OCR. Open the report in Athlytic from a browser.");
  }

  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.mjs", import.meta.url).toString();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const { createWorker, PSM } = await import("tesseract.js");
  const worker = await createWorker("eng");
  const pages: string[] = [];

  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
    const pageCount = Math.min(pdf.numPages, 12);
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const initialViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(2.5, 1800 / initialViewport.width);
      const viewport = page.getViewport({ scale: Math.max(1, scale) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) continue;

      await page.render({ canvas, canvasContext: context, viewport }).promise;
      const result = await worker.recognize(canvas);
      pages.push(result.data.text);
    }
  } finally {
    await worker.terminate();
  }

  return pages.join("\n");
}

async function preprocessImage(file: File): Promise<Blob | File> {
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") return file;

  const bitmap = await createImageBitmap(file);
  // Cap both dimensions: a tall phone screenshot must not allocate a
  // multi-megapixel canvas that mobile Safari/Chrome can kill mid-OCR.
  const scale = Math.min(3, 3000 / bitmap.width, 4200 / bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) return file;

  context.filter = "grayscale(1) contrast(1.35) brightness(1.08)";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob ?? file), "image/png", 1);
  });
}

async function extractImageText(file: File): Promise<string> {
  const { createWorker, PSM } = await import("tesseract.js");
  const worker = await createWorker("eng");

  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
    const result = await worker.recognize(await preprocessImage(file));
    return result.data.text;
  } finally {
    await worker.terminate();
  }
}

export function parseBiomarkerText(text: string, source: string, imageOcr = false): ParsedBiomarkers {
  const { values, units, markerFindings } = extractMetrics(text, imageOcr);
  return {
    values,
    units,
    markerFindings,
    metadata: extractMetadata(text),
    source,
    detected: Object.values(values).filter(Boolean).length,
  };
}

export async function parseBiomarkerReport(file: File): Promise<ParsedBiomarkers> {
  if (file.size > 15 * 1024 * 1024) {
    throw new Error("Please choose a report smaller than 15 MB.");
  }

  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension === "heic" || extension === "heif" || /image\/hei[cf]/.test(file.type)) {
    throw new Error("HEIC photos cannot be read reliably in the browser. Export or screenshot the report as JPG/PNG, or upload the lab PDF.");
  }
  let text: string;
  let source: string;
  let imageOcr = false;

  if (extension === "pdf" || file.type === "application/pdf") {
    text = await extractPdfText(file);
    source = "PDF text extraction";
    if (text.trim().length < 40) {
      text = await extractPdfImageText(file);
      source = "PDF text extraction + on-device PDF OCR";
      imageOcr = true;
    }
  } else if (file.type.startsWith("image/")) {
    text = await extractImageText(file);
    source = "On-device image OCR";
    imageOcr = true;
  } else if (["txt", "csv", "json"].includes(extension ?? "") || file.type.startsWith("text/")) {
    text = await file.text();
    source = "Lab text export";
  } else {
    throw new Error("Upload a PDF, image, TXT, CSV, or JSON lab report.");
  }

  return parseBiomarkerText(text, source, imageOcr);
}
