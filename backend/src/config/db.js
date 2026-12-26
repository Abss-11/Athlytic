const mongoose = require("mongoose");
const { config, assertProductionConfig } = require("./env");

let connectionPromise = null;
let indexesPromise = null;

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
    ];
    indexesPromise = Promise.allSettled(models.map((model) => model.createIndexes())).then((results) => {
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
    .then(async () => {
      console.log("Connected to MongoDB");
      await ensureIndexes();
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
