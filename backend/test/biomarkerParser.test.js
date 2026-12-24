const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const test = require("node:test");
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "biomarker-parser-test-secret";
process.env.MONGODB_URI = "";
const request = require("supertest");
const app = require("../src/app");

test("golden CBC fixture extracts values, metadata, and evidence", async () => {
  const parser = await import("../../frontend/src/lib/biomarkerReportParser.ts");
  const fixture = fs.readFileSync(path.join(__dirname, "fixtures", "max-healthcare-cbc.txt"), "utf8");
  const parsed = parser.parseBiomarkerText(fixture, "Golden fixture", false);

  assert.equal(parsed.metadata.patientName, "Mr. Trilokinath Chaturvedi");
  assert.equal(parsed.metadata.labName, "5655 - Max - Starlit Medical Centre Private Limited");
  assert.equal(parsed.metadata.date, "2026-12-18");
  assert.equal(parsed.metadata.collectionTime, "11:53");
  assert.equal(parsed.metadata.sampleType, "EDTA");
  assert.equal(parsed.values.hemoglobin, "9.7");
  assert.equal(parsed.values.hematocrit, "30.4");
  assert.equal(parsed.values.wbc, "9.50");
  assert.equal(parsed.values.rbc, "3.31");
  assert.equal(parsed.values.mcv, "91.8");
  assert.equal(parsed.values.platelets, "164");
  assert.equal(parsed.values.neutrophils, "82.5");
  assert.equal(parsed.values.absoluteNeutrophilCount, "7.84");
  assert.equal(parsed.values.absoluteBasophilCount, "0.070");
  assert.equal(parsed.markerFindings.hemoglobin.confidence, "high");
  assert.equal(parsed.markerFindings.hemoglobin.plausibility, "within_range");
  assert.match(parsed.markerFindings.hemoglobin.sourceSnippet, /Haemoglobin 9\.7/i);
  assert.equal(parsed.markerFindings.hemoglobin.unit, "g/dL");
  assert.equal(parsed.markerFindings.hemoglobin.confidencePercent, 95);
});

test("image OCR retains the raw value and flags it instead of repairing it", async () => {
  const parser = await import("../../frontend/src/lib/biomarkerReportParser.ts");
  const parsed = parser.parseBiomarkerText("Hematocrit 304 % 40 - 50", "OCR fixture", true);

  assert.equal(parsed.values.hematocrit, "304");
  assert.equal(parsed.markerFindings.hematocrit.reviewRequired, true);
  assert.equal(parsed.markerFindings.hematocrit.confidence, "low");
  assert.equal(parsed.markerFindings.hematocrit.plausibility, "outside_range");
  assert.match(parsed.markerFindings.hematocrit.reason, /no repair was applied/i);
});

test("biomarker evidence is persisted and malformed evidence is rejected", async () => {
  const unique = Date.now();
  const registration = await request(app).post("/api/auth/register").send({
    name: "OCR Evidence Athlete",
    email: `ocr-evidence-${unique}@example.com`,
    password: "password123",
    role: "athlete",
    sport: "Track",
  });
  assert.equal(registration.status, 201);
  const authorization = { Authorization: `Bearer ${registration.body.token}` };
  const finding = {
    value: "9.7",
    unit: "g/dL",
    observedUnit: "g/dL",
    sourceSnippet: "Haemoglobin 9.7 g/dL 13.0 - 17.0",
    confidence: "high",
    confidencePercent: 95,
    plausibility: "within_range",
    reviewRequired: false,
    reason: "Value and unit matched the report text and parser sanity range.",
  };

  const saved = await request(app).post("/api/biomarkers").set(authorization).send({
    hemoglobin: 9.7,
    markerFindings: { hemoglobin: finding },
  });
  assert.equal(saved.status, 201);
  assert.deepEqual(saved.body.markerFindings.hemoglobin, finding);

  const invalid = await request(app).post("/api/biomarkers").set(authorization).send({
    hemoglobin: 9.7,
    markerFindings: {
      hemoglobin: { ...finding, confidence: "made_up" },
    },
  });
  assert.equal(invalid.status, 400);
  assert.match(JSON.stringify(invalid.body.errors), /confidence/);
});
