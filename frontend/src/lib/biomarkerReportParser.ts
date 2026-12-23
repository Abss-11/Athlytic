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

export type ParsedBiomarkers = {
  values: Record<BiomarkerKey, string>;
  units: Record<BiomarkerKey, string>;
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

const unitPattern = "ng\\/mL|mg\\/dL|g\\/dL|g\\/L|fL|pg|%|mIU\\/L|uIU\\/mL|mmol\\/L|umol\\/L|U\\/L|IU\\/L|pg\\/mL|ng\\/dL|mL\\/min\\/1\\.73m2|10\\^3\\/uL|x10\\^3\\/uL|10\\^9\\/L|10\\^12\\/L|mcg\\/dL|µg\\/dL";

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
  rbc: makeMetricPattern("red blood cell(?: count)?|rbc"),
  mcv: makeMetricPattern("mean corpuscular volume|mcv"),
  mch: makeMetricPattern("mch(?!c)"),
  mchc: makeMetricPattern("mchc"),
  mpv: makeMetricPattern("mpv"),
  rdw: makeMetricPattern("rdw"),
  wbc: makeMetricPattern("white blood cell(?: count)?|total leucocyte count|total leukocyte count|wbc|tlc"),
  platelets: makeMetricPattern("platelet(?: count)?|plt"),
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

function repairImageOcrNumber(rawValue: string, context: string, key: BiomarkerKey): string {
  if (!/^\d+$/.test(rawValue)) return rawValue;

  const referenceRange = context.match(/\b(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)\b/);
  if (!referenceRange) return rawValue;

  const maximum = Number(referenceRange[2]);
  let value = Number(rawValue);
  let divisor = 1;
  while (value > maximum && divisor < 1000) {
    value /= 10;
    divisor *= 10;
  }

  if (divisor > 1) return String(Number(value.toFixed(3)));

  // Tesseract can drop the decimal in compact rows whose reference range is
  // also partially misread. Only repair metrics where this is unambiguous.
  const likelyDecimalMetric = new Set<BiomarkerKey>(["mcv", "mch", "mchc", "mpv", "rdw"]);
  if (likelyDecimalMetric.has(key) && Number(rawValue) >= 100) {
    return String(Number((Number(rawValue) / 10).toFixed(3)));
  }
  if ((key === "eosinophils" || key === "basophils") && Number(rawValue) > 0 && Number(rawValue) <= 20) {
    return String(Number((Number(rawValue) / 10).toFixed(1)));
  }

  return rawValue;
}

function extractMetrics(text: string, imageOcr = false): { values: Record<BiomarkerKey, string>; units: Record<BiomarkerKey, string> } {
  const normalizedText = text.replace(/\u00a0/g, " ").replace(/\r/g, " ");
  const values = {} as Record<BiomarkerKey, string>;
  const units = {} as Record<BiomarkerKey, string>;

  Object.entries(metricPatterns).forEach(([key, pattern]) => {
    const match = normalizedText.match(pattern);
    const rawValue = match?.[1]?.replace(",", ".") ?? "";
    const context = match?.index === undefined ? "" : normalizedText.slice(match.index, match.index + 220);
    values[key as BiomarkerKey] = imageOcr ? repairImageOcrNumber(rawValue, context, key as BiomarkerKey) : rawValue;
    units[key as BiomarkerKey] = match?.[2] ?? "";
  });

  return { values, units };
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

async function preprocessImage(file: File): Promise<Blob | File> {
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") return file;

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(3, 3000 / bitmap.width);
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

export async function parseBiomarkerReport(file: File): Promise<ParsedBiomarkers> {
  if (file.size > 15 * 1024 * 1024) {
    throw new Error("Please choose a report smaller than 15 MB.");
  }

  const extension = file.name.split(".").pop()?.toLowerCase();
  let text: string;
  let source: string;
  let imageOcr = false;

  if (extension === "pdf" || file.type === "application/pdf") {
    text = await extractPdfText(file);
    source = "PDF text extraction";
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

  const { values, units } = extractMetrics(text, imageOcr);
  return {
    values,
    units,
    metadata: extractMetadata(text),
    source,
    detected: Object.values(values).filter(Boolean).length,
  };
}
