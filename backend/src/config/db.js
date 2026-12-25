const mongoose = require("mongoose");
const { config, assertProductionConfig } = require("./env");

let connectionPromise = null;
let coachLinkIndexesPromise = null;

async function syncCoachLinkIndexes() {
  if (!isDatabaseConnected()) return;
  if (!coachLinkIndexesPromise) {
    const CoachAthleteLink = require("../models/CoachAthleteLink");
    coachLinkIndexesPromise = CoachAthleteLink.syncIndexes().catch((error) => {
      coachLinkIndexesPromise = null;
      throw error;
    });
  }
  await coachLinkIndexesPromise;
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
      await syncCoachLinkIndexes();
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
