const DEFAULT_FRONTEND_URL = "https://athlytic-pink.vercel.app";

function getConfiguredFromAddress() {
  return String(process.env.EMAIL_FROM || process.env.RESEND_FROM_EMAIL || process.env.SMTP_FROM || process.env.MAIL_FROM || "").trim();
}

function getInvitePermissions(permissions = {}) {
  const labels = {
    performance: "Performance",
    nutrition: "Nutrition",
    biomarkers: "Biomarkers",
    medicalNotes: "Medical notes",
  };

  return Object.entries(labels)
    .filter(([key]) => permissions[key])
    .map(([, label]) => label);
}

function buildInviteCopy({ coachName, inviteUrl, expiresAt, permissions }) {
  const permissionList = getInvitePermissions(permissions);
  const permissionText = permissionList.length > 0 ? permissionList.join(", ") : "no data permissions";
  const expiryText = expiresAt ? new Date(expiresAt).toLocaleString("en-US") : "within 7 days";

  return {
    subject: `${coachName || "Your coach"} invited you to Athlytic`,
    text: [
      `${coachName || "Your coach"} invited you to connect on Athlytic.`,
      `Requested access: ${permissionText}.`,
      "You choose what to share, and sensitive permissions are off unless you explicitly enable them.",
      `This invite expires ${expiryText}.`,
      `Open the invite: ${inviteUrl}`,
    ].join("\n\n"),
    html: `
      <div style="font-family:Arial,sans-serif;line-height:1.6;color:#172033">
        <h2>${coachName || "Your coach"} invited you to Athlytic</h2>
        <p>Requested access: <strong>${permissionText}</strong>.</p>
        <p>You choose what to share. Biomarkers and medical notes remain off unless you explicitly enable them.</p>
        <p>This invite expires ${expiryText}.</p>
        <p><a href="${inviteUrl}">Review and choose your permissions</a></p>
        <p style="word-break:break-all;color:#667085">${inviteUrl}</p>
      </div>
    `,
  };
}

async function sendWithResend({ to, from, subject, text, html }) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [to], subject, text, html }),
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body?.message || `Resend returned ${response.status}`);
  }

  return { status: "sent", provider: "resend", id: body?.id };
}

async function sendWithSmtp({ to, from, subject, text, html }) {
  const nodemailer = require("nodemailer");
  const port = Number(process.env.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: String(process.env.SMTP_SECURE || "false").toLowerCase() === "true" || port === 465,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });

  const result = await transport.sendMail({ from, to, subject, text, html });
  return { status: "sent", provider: "smtp", id: result?.messageId };
}

async function sendCoachInviteEmail({ to, coachName, inviteUrl, expiresAt, permissions }) {
  const normalizedTo = String(to || "").trim().toLowerCase();
  const copy = buildInviteCopy({ coachName, inviteUrl, expiresAt, permissions });

  if (process.env.NODE_ENV === "test" && process.env.INVITE_EMAIL_TEST_MODE === "1") {
    return { status: "sent", provider: "test", id: `test-${normalizedTo}` };
  }

  const from = getConfiguredFromAddress();
  if (!normalizedTo || !from) {
    return {
      status: "not_configured",
      provider: null,
      message: "Invite email is not configured. Copy the saved invite link or configure Resend/SMTP in production.",
    };
  }

  try {
    if (process.env.RESEND_API_KEY) {
      return await sendWithResend({ to: normalizedTo, from, ...copy });
    }

    if (process.env.SMTP_HOST) {
      return await sendWithSmtp({ to: normalizedTo, from, ...copy });
    }

    return {
      status: "not_configured",
      provider: null,
      message: "Invite email is not configured. Copy the saved invite link or configure Resend/SMTP in production.",
    };
  } catch (error) {
    return {
      status: "failed",
      provider: process.env.RESEND_API_KEY ? "resend" : "smtp",
      message: error instanceof Error ? error.message : "Invite email delivery failed.",
    };
  }
}

async function sendPasswordResetEmail({ to, resetUrl }) {
  const normalizedTo = String(to || "").trim().toLowerCase();
  const copy = {
    subject: "Reset your Athlytic password",
    text: [
      "We received a request to reset your Athlytic password.",
      `Reset it here: ${resetUrl}`,
      "This link expires in 30 minutes. If you did not request this, you can ignore this email.",
    ].join("\n\n"),
    html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#172033"><h2>Reset your Athlytic password</h2><p>This link expires in 30 minutes.</p><p><a href="${resetUrl}">Reset password</a></p><p style="word-break:break-all;color:#667085">${resetUrl}</p></div>`,
  };

  if (process.env.NODE_ENV === "test" && process.env.PASSWORD_RESET_EMAIL_TEST_MODE === "1") {
    return { status: "sent", provider: "test", id: `test-reset-${normalizedTo}` };
  }

  const from = getConfiguredFromAddress();
  if (!normalizedTo || !from) {
    return { status: "not_configured", provider: null, message: "Password reset email is not configured." };
  }

  try {
    if (process.env.RESEND_API_KEY) return await sendWithResend({ to: normalizedTo, from, ...copy });
    if (process.env.SMTP_HOST) return await sendWithSmtp({ to: normalizedTo, from, ...copy });
    return { status: "not_configured", provider: null, message: "Password reset email is not configured." };
  } catch (error) {
    return {
      status: "failed",
      provider: process.env.RESEND_API_KEY ? "resend" : "smtp",
      message: error instanceof Error ? error.message : "Password reset email delivery failed.",
    };
  }
}

function getFrontendUrl(req) {
  return String(process.env.APP_URL || process.env.FRONTEND_URL || req?.get?.("origin") || DEFAULT_FRONTEND_URL).replace(/\/$/, "");
}

function buildInviteUrl(req, code) {
  return `${getFrontendUrl(req)}/coach-consent?code=${encodeURIComponent(code)}`;
}

function buildPasswordResetUrl(req, token) {
  return `${getFrontendUrl(req)}/reset-password?token=${encodeURIComponent(token)}`;
}

module.exports = {
  buildInviteUrl,
  buildPasswordResetUrl,
  sendCoachInviteEmail,
  sendPasswordResetEmail,
};
