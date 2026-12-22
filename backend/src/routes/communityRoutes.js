const express = require("express");
const { communityPosts } = require("../data/sampleData");
const { protect } = require("../middleware/auth");
const CommunityPost = require("../models/CommunityPost");
const { createRecord, listRecords } = require("../utils/persistence");
const { getCurrentUser } = require("../utils/currentUser");
const { validateCommunityPostInput } = require("../utils/requestValidation");

const router = express.Router();
router.use(protect);

router.get("/", async (_req, res) => {
  const records = await listRecords({ model: CommunityPost, fallback: communityPosts });
  res.json(records);
});

router.post("/", async (req, res) => {
  const validation = validateCommunityPostInput(req.body);
  if (!validation.isValid) {
    return res.status(400).json({ message: "Community post validation failed.", errors: validation.errors });
  }

  const currentUser = await getCurrentUser(req);
  if (!currentUser) {
    return res.status(404).json({ message: "User account not found." });
  }

  const entry = await createRecord({
    model: CommunityPost,
    fallback: communityPosts,
    payload: {
      likes: 0,
      ...validation.data,
      athleteId: req.user.sub,
      athlete: currentUser.name,
    },
    transform: (payload, length) => ({
      id: `post-${length + 1}`,
      ...payload,
    }),
  });

  return res.status(201).json(entry);
});

module.exports = router;
