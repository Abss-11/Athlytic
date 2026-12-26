const assert = require("node:assert/strict");
const test = require("node:test");
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = "";

const BiomarkerLog = require("../src/models/BiomarkerLog");
const { dropLegacyBiomarkerFingerprintIndex } = require("../src/config/db");

test("fingerprint uniqueness is a partial string index, not sparse", () => {
  const fingerprintIndexes = BiomarkerLog.schema
    .indexes()
    .filter(([key]) => key.athleteId === 1 && key.fingerprint === 1);

  assert.equal(fingerprintIndexes.length, 1);
  const [, options] = fingerprintIndexes[0];
  assert.equal(options.unique, true);
  // Sparse would still index missing/null fingerprints (athleteId is always
  // present), causing duplicate-null violations for fingerprint-less panels.
  assert.notEqual(options.sparse, true);
  assert.deepEqual(options.partialFilterExpression, {
    fingerprint: { $type: "string" },
  });
});

test("legacy sparse fingerprint index is dropped, partial replacement kept", async () => {
  const dropped = [];
  const collection = {
    indexes: async () => [
      { name: "_id_", key: { _id: 1 } },
      {
        name: "athleteId_1_fingerprint_1",
        key: { athleteId: 1, fingerprint: 1 },
        unique: true,
        sparse: true,
      },
      {
        name: "athlete_fingerprint_unique_string",
        key: { athleteId: 1, fingerprint: 1 },
        unique: true,
        partialFilterExpression: { fingerprint: { $type: "string" } },
      },
      { name: "athleteId_1_date_-1", key: { athleteId: 1, date: -1 } },
    ],
    dropIndex: async (name) => dropped.push(name),
  };

  assert.deepEqual(await dropLegacyBiomarkerFingerprintIndex(collection), [
    "athleteId_1_fingerprint_1",
  ]);
  assert.deepEqual(dropped, ["athleteId_1_fingerprint_1"]);
});
