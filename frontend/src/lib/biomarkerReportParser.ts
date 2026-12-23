export type BiomarkerKey = "ferritin" | "vitaminD" | "cortisol" | "testosterone";

export type ParsedBiomarkers = {
  values: Record<BiomarkerKey, string>;
  source: string;
  detected: number;
};

const metricPatterns: Record<BiomarkerKey, RegExp> = {
  ferritin: /ferritin\D{0,32}(-?\d+(?:[.,]\d+)?)/i,
  vitaminD: /(?:vitamin\s*d|vitamin\s*d3|25\s*-?\s*oh\s*d|25\s*-?\s*hydroxyvitamin\s*d)\D{0,32}(-?\d+(?:[.,]\d+)?)/i,
  cortisol: /cortisol\D{0,32}(-?\d+(?:[.,]\d+)?)/i,
  testosterone: /testosterone\D{0,32}(-?\d+(?:[.,]\d+)?)/i,
};

function extractValues(text: string): Record<BiomarkerKey, string> {
  const normalizedText = text.replace(/\u00a0/g, " ").replace(/\r/g, " ");

  return Object.entries(metricPatterns).reduce((values, [key, pattern]) => {
    const match = normalizedText.match(pattern);
    values[key as BiomarkerKey] = match?.[1]?.replace(",", ".") ?? "";
    return values;
  }, {} as Record<BiomarkerKey, string>);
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

  const values = extractValues(text);
  return {
    values,
    source,
    detected: Object.values(values).filter(Boolean).length,
  };
}
