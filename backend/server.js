const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, ".env") });
const app = require("./src/app");
const connectDatabase = require("./src/config/db");
const { config } = require("./src/config/env");

const PORT = config.port;
const HOST = config.host;

async function startServer() {
  await connectDatabase();

  const server = app.listen(PORT, HOST, () => {
    console.log(`Athlytic API running on http://${HOST}:${PORT}`);
  });

  server.on("error", (error) => {
    console.error("Athlytic API failed to bind", error);
    process.exit(1);
  });

  return server;
}

startServer().catch((error) => {
  console.error("Failed to start Athlytic API", error);
  process.exit(1);
});
