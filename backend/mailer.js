const nodemailer = require("nodemailer");

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 587),
  secure: false,
  auth: process.env.SMTP_USER
    ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    : undefined,
});

async function sendResetEmail(to, resetUrl) {
  if (!process.env.SMTP_HOST) {
    // No SMTP configured (e.g. local dev) - just log the link so it's usable.
    console.log(`[mailer] SMTP not configured. Password reset link for ${to}: ${resetUrl}`);
    return;
  }
  await transporter.sendMail({
    from: process.env.SMTP_FROM || "MirAi <no-reply@mirai.app>",
    to,
    subject: "Reset your MirAi password",
    html: `
      <p>We received a request to reset your MirAi password.</p>
      <p><a href="${resetUrl}">Click here to choose a new password</a></p>
      <p>This link expires in 30 minutes. If you didn't request this, you can ignore this email.</p>
    `,
  });
}

module.exports = { sendResetEmail };
