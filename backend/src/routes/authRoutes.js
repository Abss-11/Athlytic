const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const generateToken = require("../utils/generateToken");
const { sampleUsers } = require("../data/sampleData");
const User = require("../models/User");
const { isDatabaseConnected } = require("../config/db");
const { getUserRoles, SUPPORTED_ROLES } = require("../utils/userRoles");
const { claimPendingInvitesForAthlete } = require("../utils/coachAccess");
const { buildPasswordResetUrl, sendPasswordResetEmail } = require("../utils/inviteEmail");
const { protect } = require("../middleware/auth");
const { emailMatcher, normalizeEmail } = require("../utils/identity");
const { ensureDemoData, isDemoEmail } = require("../utils/demoSeed");

const router = express.Router();
const supportedRoles = new Set(SUPPORTED_ROLES);
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

function toPublicUser(user, activeRole = user.role) {
  return {
    id: user._id ? String(user._id) : user.id,
    name: user.name,
    email: user.email,
    role: activeRole,
    roles: getUserRoles(user),
    isDemo: Boolean(user.isDemo),
    profile: user.profile,
  };
}

router.post("/register", async (req, res) => {
  const { name, email, password, role, sport } = req.body;
  const normalizedEmail = normalizeEmail(email);
  const normalizedRole = String(role || "").trim().toLowerCase();
  const trimmedName = typeof name === "string" ? name.trim() : "";

  if (!trimmedName) {
    return res.status(400).json({ message: "Name is required." });
  }

  if (!normalizedEmail || normalizedEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ message: "A valid email is required." });
  }
  if (trimmedName.length > 100 || (sport !== undefined && (typeof sport !== "string" || sport.trim().length > 60))) {
    return res.status(400).json({ message: "Name or sport is invalid." });
  }

  if (typeof password !== "string" || password.length < 8 || Buffer.byteLength(password) > 72) {
    return res.status(400).json({ message: "Password must be at least 8 characters." });
  }

  if (!supportedRoles.has(normalizedRole)) {
    return res.status(400).json({ message: "Role must be athlete or coach." });
  }
  if (isDemoEmail(normalizedEmail)) {
    return res.status(403).json({ message: "Demo accounts cannot be registered. Use the demo buttons on the login page." });
  }

  const existingDatabaseUser = isDatabaseConnected() ? await User.findOne({ email: emailMatcher(normalizedEmail) }) : null;
  const existingFallbackUser = sampleUsers.find((entry) => normalizeEmail(entry.email) === normalizedEmail);
  const existingUser = existingDatabaseUser || existingFallbackUser;

  if (existingUser) {
    const passwordMatches = await bcrypt.compare(password, existingUser.passwordHash);
    if (!passwordMatches) {
      return res.status(409).json({ message: "This email already has an account. Use the original password to add or use another role." });
    }

    const existingRoles = getUserRoles(existingUser);
    if (existingRoles.includes(normalizedRole)) {
      return res.status(409).json({ message: "This email already has this role. Choose the role at login instead." });
    }

    const nextRoles = [...existingRoles, normalizedRole];
    let updatedUser = existingUser;
    if (isDatabaseConnected()) {
      updatedUser = await User.findByIdAndUpdate(
        existingUser._id,
        { $set: { roles: nextRoles } },
        { returnDocument: "after", runValidators: true },
      ).lean();
    } else {
      existingUser.roles = nextRoles;
    }

    if (normalizedRole === "athlete") {
      await claimPendingInvitesForAthlete(updatedUser);
    }

    return res.status(200).json({
      message: `${normalizedRole === "coach" ? "Coach" : "Athlete"} workspace added to your existing account.`,
      token: generateToken(updatedUser, normalizedRole),
      user: toPublicUser(updatedUser, normalizedRole),
    });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const newUser = {
    id: `user-${sampleUsers.length + 1}`,
    name: trimmedName,
    email: normalizedEmail,
    passwordHash,
    role: normalizedRole,
    roles: [normalizedRole],
    loginCount: 0,
    profile: {
      sport,
    },
  };

  let savedUser = newUser;

  try {
    if (isDatabaseConnected()) {
      savedUser = await User.create({
        name: trimmedName,
        email: normalizedEmail,
        passwordHash,
        role: normalizedRole,
        roles: [normalizedRole],
        profile: {
          sport,
        },
      });
    } else {
      sampleUsers.push(newUser);
    }

    if (normalizedRole === "athlete") {
      await claimPendingInvitesForAthlete(savedUser);
    }
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ message: "An account already exists for this email." });
    }

    throw error;
  }

  res.status(201).json({
    token: generateToken(savedUser),
    user: {
      ...toPublicUser(savedUser, normalizedRole),
    },
  });
});

router.post("/login", async (req, res) => {
  const { email, password, role } = req.body;
  const normalizedEmail = normalizeEmail(email);
  const normalizedRole = String(role || "").trim().toLowerCase();

  if (!normalizedEmail || typeof password !== "string" || !password || Buffer.byteLength(password) > 72) {
    return res.status(400).json({ message: "Email and password are required." });
  }

  if (!supportedRoles.has(normalizedRole)) {
    return res.status(400).json({ message: "Role must be athlete or coach." });
  }
  if (isDemoEmail(normalizedEmail)) {
    return res.status(403).json({ message: "Use the demo buttons on the login page to enter the sample workspace." });
  }

  let user = null;

  if (isDatabaseConnected()) {
    user = await User.findOne({ email: emailMatcher(normalizedEmail) }).lean();
  }

  if (!user) {
    user = sampleUsers.find((entry) => normalizeEmail(entry.email) === normalizedEmail);
  }

  if (!user) {
    return res.status(401).json({ message: "Invalid credentials" });
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    return res.status(401).json({ message: "Invalid credentials" });
  }

  if (!getUserRoles(user).includes(normalizedRole)) {
    return res.status(403).json({
      message: `This account is not enabled for the ${normalizedRole} workspace. Register once with the same email and password to add it.`,
    });
  }

  const loginAt = new Date();
  const nextLoginCount = (user.loginCount || 0) + 1;
  const normalizedUserEmail = normalizeEmail(user.email);
  if (isDatabaseConnected() && user._id && user.email !== normalizedUserEmail) {
    await User.updateOne(
      { _id: user._id },
      { $set: { email: normalizedUserEmail, lastLoginAt: loginAt }, $inc: { loginCount: 1 } }
    );
    user.email = normalizedUserEmail;
    user.lastLoginAt = loginAt;
    user.loginCount = nextLoginCount;
  } else if (isDatabaseConnected() && user._id) {
    await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: loginAt }, $inc: { loginCount: 1 } });
    user.lastLoginAt = loginAt;
    user.loginCount = nextLoginCount;
  } else {
    user.lastLoginAt = loginAt.toISOString();
    user.loginCount = nextLoginCount;
  }

  return res.json({
    token: generateToken(user, normalizedRole),
    user: {
      id: user._id ? String(user._id) : user.id,
      name: user.name,
      email: user.email,
      ...toPublicUser(user, normalizedRole),
    },
  });
});

router.post("/demo", async (req, res) => {
  const normalizedRole = String(req.body?.role || "").trim().toLowerCase();
  if (!supportedRoles.has(normalizedRole)) {
    return res.status(400).json({ message: "Role must be athlete or coach." });
  }
  const users = await ensureDemoData();
  const user = normalizedRole === "coach" ? users.coach : users.athlete;
  return res.json({
    message: "Demo workspace ready. Sample data is read-only and resets on entry.",
    token: generateToken(user, normalizedRole),
    user: toPublicUser(user, normalizedRole),
  });
});

router.post("/switch-role", protect, async (req, res) => {
  const requestedRole = String(req.body?.role || "").trim().toLowerCase();
  if (!supportedRoles.has(requestedRole)) {
    return res.status(400).json({ message: "Role must be athlete or coach." });
  }

  let user = null;
  if (isDatabaseConnected()) {
    if (req.user?.sub && /^[a-f\d]{24}$/i.test(String(req.user.sub))) {
      user = await User.findById(req.user.sub).lean();
    }
  }
  if (!user) {
    user = sampleUsers.find((entry) => String(entry.id) === String(req.user?.sub));
  }
  if (!user || !getUserRoles(user).includes(requestedRole)) {
    return res.status(403).json({ message: `This account is not enabled for the ${requestedRole} workspace.` });
  }

  return res.json({
    token: generateToken(user, requestedRole),
    user: toPublicUser(user, requestedRole),
  });
});

router.post("/password-reset/request", async (req, res) => {
  const normalizedEmail = normalizeEmail(req.body?.email);
  if (!normalizedEmail) {
    return res.status(400).json({ message: "Email is required." });
  }

  let user = null;
  if (isDatabaseConnected()) {
    user = await User.findOne({ email: emailMatcher(normalizedEmail) });
  }
  if (!user) {
    user = sampleUsers.find((entry) => normalizeEmail(entry.email) === normalizedEmail) || null;
  }

  const response = { message: "If an Athlytic account exists for that email, a reset link will be sent shortly." };
  if (!user || user.isDemo || isDemoEmail(normalizedEmail)) return res.status(202).json(response);

  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);
  if (isDatabaseConnected()) {
    await User.updateOne({ _id: user._id }, { $set: { passwordResetTokenHash: tokenHash, passwordResetExpiresAt: expiresAt } });
  } else {
    user.passwordResetTokenHash = tokenHash;
    user.passwordResetExpiresAt = expiresAt.toISOString();
  }

  const delivery = await sendPasswordResetEmail({ to: normalizedEmail, resetUrl: buildPasswordResetUrl(req, token) });
  if (delivery.status !== "sent") {
    console.error({ event: "password_reset_email_not_sent", email: normalizedEmail, status: delivery.status, message: delivery.message });
  }
  if (process.env.NODE_ENV === "test" && process.env.VERCEL !== "1") response.resetToken = token;
  return res.status(202).json(response);
});

router.post("/password-reset/confirm", async (req, res) => {
  const token = String(req.body?.token || "").trim();
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!token || password.length < 8 || Buffer.byteLength(password) > 72) {
    return res.status(400).json({ message: "A valid reset token and a password of at least 8 characters are required." });
  }

  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  let user = null;
  if (isDatabaseConnected()) {
    user = await User.findOne({ passwordResetTokenHash: tokenHash, passwordResetExpiresAt: { $gt: new Date() } }).select("+passwordResetTokenHash");
  } else {
    user = sampleUsers.find((entry) => entry.passwordResetTokenHash === tokenHash && new Date(entry.passwordResetExpiresAt).getTime() > Date.now()) || null;
  }
  if (!user) return res.status(400).json({ message: "This reset link is invalid or expired." });

  const passwordHash = await bcrypt.hash(password, 10);
  if (isDatabaseConnected()) {
    const claimed = await User.updateOne({ _id: user._id, passwordResetTokenHash: tokenHash }, { $set: { passwordHash }, $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 } });
    if (!claimed.modifiedCount) return res.status(400).json({ message: "This reset link is invalid or expired." });
  } else {
    user.passwordHash = passwordHash;
    delete user.passwordResetTokenHash;
    delete user.passwordResetExpiresAt;
  }
  return res.json({ message: "Password reset successfully. You can log in now." });
});

module.exports = router;
