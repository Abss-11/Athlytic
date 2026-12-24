const express = require("express");
const bcrypt = require("bcryptjs");
const generateToken = require("../utils/generateToken");
const { sampleUsers } = require("../data/sampleData");
const User = require("../models/User");
const { isDatabaseConnected } = require("../config/db");
const { getUserRoles, SUPPORTED_ROLES } = require("../utils/userRoles");
const { claimPendingInvitesForAthlete } = require("../utils/coachAccess");

const router = express.Router();
const supportedRoles = new Set(SUPPORTED_ROLES);

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function emailMatcher(normalizedEmail) {
  return new RegExp(`^${escapeRegExp(normalizedEmail)}$`, "i");
}

function toPublicUser(user, activeRole = user.role) {
  return {
    id: user._id ? String(user._id) : user.id,
    name: user.name,
    email: user.email,
    role: activeRole,
    roles: getUserRoles(user),
    profile: user.profile,
  };
}

router.post("/register", async (req, res) => {
  const { name, email, password, role, sport } = req.body;
  const normalizedEmail = normalizeEmail(email);
  const normalizedRole = String(role || "").trim().toLowerCase();
  const trimmedName = String(name || "").trim();

  if (!trimmedName) {
    return res.status(400).json({ message: "Name is required." });
  }

  if (!normalizedEmail) {
    return res.status(400).json({ message: "Email is required." });
  }

  if (!password || password.length < 8) {
    return res.status(400).json({ message: "Password must be at least 8 characters." });
  }

  if (!supportedRoles.has(normalizedRole)) {
    return res.status(400).json({ message: "Role must be athlete or coach." });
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
        { new: true, runValidators: true },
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

  if (!normalizedEmail || !password) {
    return res.status(400).json({ message: "Email and password are required." });
  }

  if (!supportedRoles.has(normalizedRole)) {
    return res.status(400).json({ message: "Role must be athlete or coach." });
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

  if (!getUserRoles(user).includes(normalizedRole)) {
    return res.status(403).json({
      message: `This account is not enabled for the ${normalizedRole} workspace. Register once with the same email and password to add it.`,
    });
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    return res.status(401).json({ message: "Invalid credentials" });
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

module.exports = router;
