const express = require("express");
const { protect } = require("../middleware/auth");

const router = express.Router();

const supportedProviders = new Set(["apple_health", "garmin", "whoop", "oura"]);

router.post("/sync/:provider", protect, (req, res) => {
  if (!supportedProviders.has(req.params.provider)) {
    return res.status(400).json({ message: "Unsupported integration provider." });
  }

  return res.status(501).json({
    message: `${req.params.provider} integration is coming soon. No records were imported.`,
  });
});

module.exports = router;
