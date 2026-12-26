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

test("import source persists, duplicate re-imports are blocked, edit and confirmed delete work", async () => {
  const unique = Date.now() + 1;
  const registration = await request(app).post("/api/auth/register").send({
    name: "Step3 Athlete",
    email: `step3-${unique}@example.com`,
    password: "password123",
    role: "athlete",
    sport: "Football",
  });
  assert.equal(registration.status, 201);
  const authorization = { Authorization: `Bearer ${registration.body.token}` };
  const finding = {
    value: "14.2",
    unit: "g/dL",
    observedUnit: "g/dL",
    sourceSnippet: "Hemoglobin 14.2 g/dL",
    confidence: "medium",
    confidencePercent: 70,
    plausibility: "within_range",
    reviewRequired: true,
    reason: "Image OCR requires manual review.",
  };
  const panel = {
    hemoglobin: 14.2,
    ferritin: 42,
    date: "2026-12-20",
    labName: "City Lab",
    source: "report.png",
    importSource: "On-device image OCR",
    markerFindings: { hemoglobin: finding },
  };

  const saved = await request(app).post("/api/biomarkers").set(authorization).send(panel);
  assert.equal(saved.status, 201);
  assert.equal(saved.body.importSource, "On-device image OCR");
  assert.equal(saved.body.markerFindings.hemoglobin.confidencePercent, 70);
  assert.equal(Object.hasOwn(saved.body, "fingerprint"), false);
  const panelId = saved.body.id;

  // Same report re-imported: different lab wording must not create a copy.
  const reimport = await request(app).post("/api/biomarkers").set(authorization)
    .send({ ...panel, labName: "City Laboratory Ltd", source: "report-copy.png" });
  assert.equal(reimport.status, 200);
  assert.equal(reimport.body.duplicate, true);

  // Same report re-imported with no readable panel date: still a duplicate.
  const { date: _date, ...dateless } = panel;
  const datelessReimport = await request(app).post("/api/biomarkers").set(authorization).send(dateless);
  assert.equal(datelessReimport.status, 200);
  assert.equal(datelessReimport.body.duplicate, true);

  // Identical values on a genuinely different date are a new panel.
  const laterPanel = await request(app).post("/api/biomarkers").set(authorization)
    .send({ ...panel, date: "2026-12-27" });
  assert.equal(laterPanel.status, 201);

  const listed = await request(app).get("/api/biomarkers").set(authorization);
  assert.equal(listed.body.length, 2);
  assert.equal(listed.body[0].importSource, "On-device image OCR");

  // Edit corrects a value and clears a field; OCR source badge survives.
  const edited = await request(app).put(`/api/biomarkers/${panelId}`).set(authorization)
    .send({ ...panel, hemoglobin: 14.4, labName: "", markerFindings: {} });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.hemoglobin, 14.4);
  assert.equal(edited.body.labName, "");
  assert.equal(edited.body.importSource, "On-device image OCR");
  assert.deepEqual(edited.body.markerFindings, {});

  // Editing one panel into another panel's date+values is a conflict.
  const conflict = await request(app).put(`/api/biomarkers/${panelId}`).set(authorization)
    .send({ ...panel, date: "2026-12-27" });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.duplicate, true);

  // Delete requires explicit confirmation.
  const unconfirmed = await request(app).delete(`/api/biomarkers/${panelId}`).set(authorization);
  assert.equal(unconfirmed.status, 400);
  const stillThere = await request(app).get("/api/biomarkers").set(authorization);
  assert.equal(stillThere.body.length, 2);

  const deleted = await request(app).delete(`/api/biomarkers/${panelId}`).set(authorization)
    .send({ confirmation: "DELETE" });
  assert.equal(deleted.status, 204);
  const afterDelete = await request(app).get("/api/biomarkers").set(authorization);
  assert.equal(afterDelete.body.length, 1);
  assert.equal(afterDelete.body[0].id, laterPanel.body.id);
});

test("synthetic sample lab report extracts every printed marker", async () => {
  const parser = await import("../../frontend/src/lib/biomarkerReportParser.ts");
  const fixture = fs.readFileSync(path.join(__dirname, "..", "..", "sample-biomarker-report.txt"), "utf8");
  const parsed = parser.parseBiomarkerText(fixture, "Synthetic sample", false);
  // 22 markers are printed in the synthetic report; none may silently drop
  // (plural labels such as "Platelets:" previously extracted nothing).
  assert.equal(parsed.detected, 22);
  assert.equal(parsed.values.platelets, "247");
  assert.equal(parsed.values.hemoglobin, "14.2");
  assert.equal(parsed.values.testosterone, "580");
  assert.equal(parsed.metadata.date, "2026-12-23");
  assert.equal(parsed.metadata.fasting, "true");
  Object.values(parsed.markerFindings).forEach((finding) => {
    assert.equal(finding.confidence, "high");
    assert.equal(finding.reviewRequired, false);
  });
});

test("synthetic OCR-noise report stays review-required, never silently repaired", async () => {
  const parser = await import("../../frontend/src/lib/biomarkerReportParser.ts");
  const parsed = parser.parseBiomarkerText(
    "Hemoglobin: 14.2 g/dL\nPlatelets: 247 10^3/uL\nRed blood cells: 4.9 10^12/L\nWhite blood cells: 6.4 10^3/uL\nFerritin: 42 ng/mL",
    "Synthetic OCR",
    true,
  );
  assert.equal(parsed.values.platelets, "247");
  assert.equal(parsed.values.rbc, "4.9");
  assert.equal(parsed.values.wbc, "6.4");
  Object.values(parsed.markerFindings).forEach((finding) => {
    assert.equal(finding.confidence, "medium");
    assert.equal(finding.reviewRequired, true);
  });
});
