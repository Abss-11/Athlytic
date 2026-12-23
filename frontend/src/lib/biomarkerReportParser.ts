export type BiomarkerKey =
  | "hemoglobin"
  | "hematocrit"
  | "mcv"
  | "wbc"
  | "platelets"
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
  source: string;
  detected: number;
};

const unitPattern = "ng\\/mL|mg\\/dL|g\\/dL|g\\/L|fL|%|mIU\\/L|uIU\\/mL|mmol\\/L|umol\\/L|U\\/L|IU\\/L|pg\\/mL|ng\\/dL|mL\\/min\\/1\\.73m2|10\\^3\\/uL|x10\\^3\\/uL|mcg\\/dL|µg\\/dL";
const makeMetricPattern = (label: string) => new RegExp(`(?:${label})\\D{0,32}(-?\\d+(?:[.,]\\d+)?)(?:\\s*(${unitPattern}))?`, "i");

const metricPatterns: Record<BiomarkerKey, RegExp> = {
  hemoglobin: makeMetricPattern("hemoglobin|hb"),
  hematocrit: makeMetricPattern("hematocrit|hct"),
  mcv: makeMetricPattern("mean corpuscular volume|mcv"),
  wbc: makeMetricPattern("white blood cell(?: count)?|wbc"),
  platelets: makeMetricPattern("platelet(?: count)?|plt"),
  serumIron: makeMetricPattern("serum iron|iron"),
  tibc: makeMetricPattern("total iron binding capacity|tibc"),
  transferrinSaturation: makeMetricPattern("transferrin saturation|iron saturation"),
  ferritin: makeMetricPattern("ferritin"),
  vitaminD: makeMetricPattern("vitamin\\s*d|vitamin\\s*d3|25\\s*-?\\s*oh\\s*d|25\\s*-?\\s*hydroxyvitamin\\s*d"),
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

function extractMetrics(text: string): { values: Record<BiomarkerKey, string>; units: Record<BiomarkerKey, string> } {
  const normalizedText = text.replace(/\u00a0/g, " ").replace(/\r/g, " ");
  const values = {} as Record<BiomarkerKey, string>;
  const units = {} as Record<BiomarkerKey, string>;

  Object.entries(metricPatterns).forEach(([key, pattern]) => {
    const match = normalizedText.match(pattern);
    values[key as BiomarkerKey] = match?.[1]?.replace(",", ".") ?? "";
    units[key as BiomarkerKey] = match?.[2] ?? "";
  });

  return { values, units };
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

async function extractImageText(file: File): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng");

  try {
    const result = await worker.recognize(file);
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

  if (extension === "pdf" || file.type === "application/pdf") {
    text = await extractPdfText(file);
    source = "PDF text extraction";
  } else if (file.type.startsWith("image/")) {
    text = await extractImageText(file);
    source = "On-device image OCR";
  } else if (["txt", "csv", "json"].includes(extension ?? "") || file.type.startsWith("text/")) {
    text = await file.text();
    source = "Lab text export";
  } else {
    throw new Error("Upload a PDF, image, TXT, CSV, or JSON lab report.");
  }

  const { values, units } = extractMetrics(text);
  return {
    values,
    units,
    source,
    detected: Object.values(values).filter(Boolean).length,
  };
}
