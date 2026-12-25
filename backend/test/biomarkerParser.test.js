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

test("golden thyroid, vitamin D, and HbA1c fixtures extract every expected marker", async () => {
  const parser = await import("../../frontend/src/lib/biomarkerReportParser.ts");
  const cases = [
    ["golden-thyroid.txt", { tsh: "1.84", freeT4: "1.18" }],
    ["golden-vitamin-d.txt", { vitaminD: "36", vitaminB12: "540" }],
    ["golden-hba1c.txt", { hba1c: "5.1", glucose: "88" }],
  ];

  for (const [fixtureName, expected] of cases) {
    const fixture = fs.readFileSync(path.join(__dirname, "fixtures", fixtureName), "utf8");
    const parsed = parser.parseBiomarkerText(fixture, fixtureName, false);
    const entries = Object.entries(expected);
    const matched = entries.filter(([key, value]) => parsed.values[key] === value);
    assert.equal(matched.length, entries.length, `${fixtureName}: ${matched.length}/${entries.length} markers matched`);
    entries.forEach(([key]) => {
      assert.equal(parsed.markerFindings[key].confidence, "high");
      assert.ok(parsed.markerFindings[key].sourceSnippet.length > 0);
      assert.equal(parsed.markerFindings[key].reviewRequired, false);
    });
  }
});

test("known unit conversions are explicit and unsupported units stay unconverted", async () => {
  const parser = await import("../../frontend/src/lib/biomarkerReportParser.ts");
  const parsed = parser.parseBiomarkerText(
    "Hemoglobin: 140 g/L\nGlucose: 5 mmol/L\nFerritin: 42 mg/dL",
    "unit fixture",
    false,
  );

  assert.equal(parsed.values.hemoglobin, "14");
  assert.match(parsed.markerFindings.hemoglobin.reason, /Converted from report unit g\/L/i);
  assert.equal(parsed.values.glucose, "90.091");
  assert.equal(parsed.markerFindings.ferritin.value, "42");
  assert.equal(parsed.markerFindings.ferritin.reviewRequired, true);
  assert.match(parsed.markerFindings.ferritin.reason, /was not converted/i);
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
    patientName: "Report Patient",
    markerFindings: { hemoglobin: finding },
  });
  assert.equal(saved.status, 201);
  assert.deepEqual(saved.body.markerFindings.hemoglobin, finding);
  assert.equal(Object.hasOwn(saved.body, "patientName"), false);

  const invalid = await request(app).post("/api/biomarkers").set(authorization).send({
    hemoglobin: 9.7,
    markerFindings: {
      hemoglobin: { ...finding, confidence: "made_up" },
    },
  });
  assert.equal(invalid.status, 400);
  assert.match(JSON.stringify(invalid.body.errors), /confidence/);
});
