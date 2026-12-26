const mongoose = require("mongoose");
const { config, assertProductionConfig } = require("./env");

let connectionPromise = null;
let indexesPromise = null;

// The old BiomarkerLog fingerprint index was { unique, sparse } on
// { athleteId, fingerprint }. Because athleteId is always present, sparse
// did not exclude missing/null fingerprints, so a second fingerprint-less
// panel per athlete hit a duplicate-null unique violation. The schema now
// uses a partial index (fingerprint $type string); drop only that exact
// legacy index so it cannot keep blocking writes after deploy. The partial
// replacement is then created by createIndexes() below.
async function dropLegacyBiomarkerFingerprintIndex(collection) {
  const indexes = await collection.indexes();
  const dropped = [];
  for (const index of indexes) {
    const key = index.key || {};
    const isFingerprintIndex =
      key.athleteId === 1 && key.fingerprint === 1 && Object.keys(key).length === 2;
    const isPartialString = index.partialFilterExpression?.fingerprint?.$type === "string";
    if (isFingerprintIndex && index.unique && !isPartialString) {
      await collection.dropIndex(index.name);
      dropped.push(index.name);
    }
  }
  return dropped;
}

// createIndexes() is additive only: unlike syncIndexes() it never drops an
// index that is absent from the schemas, so startup cannot destructively
// alter a production database. Failures are logged, not fatal to requests.
async function ensureIndexes() {
  if (!isDatabaseConnected()) return;
  if (!indexesPromise) {
    const models = [
      require("../models/Achievement"),
      require("../models/BiomarkerLog"),
      require("../models/CoachAccessAuditLog"),
      require("../models/CoachAthleteLink"),
      require("../models/CommunityPost"),
      require("../models/Goal"),
      require("../models/NutritionLog"),
      require("../models/RunningData"),
      require("../models/SleepLog"),
      require("../models/User"),
      require("../models/Workout"),
      require("../models/WearableConnection"),
    ];
    indexesPromise = dropLegacyBiomarkerFingerprintIndex(require("../models/BiomarkerLog").collection)
      .catch((error) => {
        console.error(`Legacy biomarker fingerprint index cleanup failed: ${error.message || error}`);
      })
      .then(() => Promise.allSettled(models.map((model) => model.createIndexes())))
      .then((results) => {
        results.forEach((result, index) => {
          if (result.status === "rejected") {
            console.error(`Index creation failed for ${models[index].modelName}: ${result.reason?.message || result.reason}`);
          }
        });
      });
  }
  await indexesPromise;
}

async function connectDatabase() {
  assertProductionConfig();

  if (!config.mongoUri) {
    console.log("MONGODB_URI not provided. Starting Athlytic API with mock in-memory data.");
    return false;
  }

  if (mongoose.connection.readyState === 1) {
    return true;
  }

  if (connectionPromise && mongoose.connection.readyState === 2) {
    await connectionPromise;
    return isDatabaseConnected();
  }
  connectionPromise = null;

  connectionPromise = mongoose
    .connect(config.mongoUri, {
      serverSelectionTimeoutMS: 3000,
      maxPoolSize: 10,
      minPoolSize: 0,
      serverApi: { version: "1" },
    })
    .then(() => {
      console.log("Connected to MongoDB");
      // Index creation is maintenance, not request work: awaiting it made
      // every cold start pay 11 createIndexes round-trips before the first
      // response. Indexes already exist in production; ensure them in the
      // background so the first request only pays the connection itself.
      ensureIndexes().catch((error) => {
        console.error(`Background index check failed: ${error.message || error}`);
      });
      return true;
    })
    .catch((error) => {
      connectionPromise = null;
      if (config.isProduction) {
        throw new Error(`MongoDB connection failed in production: ${error.message}`);
      }

      console.warn("MongoDB connection failed. Starting Athlytic API with mock in-memory data instead.");
      console.warn(error.message);
      return false;
    });

  return connectionPromise;
}

mongoose.connection.on("disconnected", () => { connectionPromise = null; });
mongoose.connection.on("error", () => { connectionPromise = null; });

function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

module.exports = connectDatabase;
module.exports.isDatabaseConnected = isDatabaseConnected;
module.exports.dropLegacyBiomarkerFingerprintIndex = dropLegacyBiomarkerFingerprintIndex;
