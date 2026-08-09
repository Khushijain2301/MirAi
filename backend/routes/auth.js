const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { nanoid } = require("nanoid");
const db = require("../db");
const { requireAuth } = require("../middleware/auth");
const { sendResetEmail } = require("../mailer");

const router = express.Router();

function signToken(userId) {
  return jwt.sign({ sub: userId }, process.env.JWT_SECRET, { expiresIn: "30d" });
}

function toPublicUser(row) {
  return {
    userId: row.id,
    name: row.name,
    email: row.email || "",
    isGuest: !!row.is_guest,
    avatarDataUrl: row.avatar_data_url || null,
  };
}

router.post("/signup", async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ error: "Please enter your name." });
  if (!email || !email.includes("@")) return res.status(400).json({ error: "Please enter a valid email." });
  if (!password || password.length < 4) return res.status(400).json({ error: "Password must be at least 4 characters." });

  const normalizedEmail = email.trim().toLowerCase();
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(normalizedEmail);
  if (existing) return res.status(409).json({ error: "An account with that email already exists." });

  const id = nanoid();
  const passwordHash = await bcrypt.hash(password, 10);
  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, is_guest, avatar_data_url, created_at)
     VALUES (?, ?, ?, ?, 0, ?, ?)`
  ).run(id, name.trim(), normalizedEmail, passwordHash, req.body.avatarDataUrl || null, Date.now());

  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
  res.json({ token: signToken(id), user: toPublicUser(user) });
});

router.post("/login", async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: "Email and password are required." });

  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email.trim().toLowerCase());
  if (!user || user.is_guest) return res.status(401).json({ error: "Incorrect email or password." });

  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) return res.status(401).json({ error: "Incorrect email or password." });

  res.json({ token: signToken(user.id), user: toPublicUser(user) });
});

router.post("/guest", (req, res) => {
  const name = (req.body?.name || "Guest").trim() || "Guest";
  const id = nanoid();
  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, is_guest, avatar_data_url, created_at)
     VALUES (?, ?, NULL, NULL, 1, NULL, ?)`
  ).run(id, name, Date.now());

  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
  res.json({ token: signToken(id), user: toPublicUser(user) });
});

router.post("/forgot-password", async (req, res) => {
  const { email } = req.body || {};
  if (!email || !email.includes("@")) return res.status(400).json({ error: "Please enter a valid email." });

  const normalizedEmail = email.trim().toLowerCase();
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(normalizedEmail);

  // Always respond with ok:true, whether or not the account exists,
  // so this endpoint can't be used to discover registered emails.
  if (user && !user.is_guest) {
    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = Date.now() + 30 * 60 * 1000; // 30 minutes
    db.prepare(
      "INSERT INTO password_resets (token, user_id, expires_at, used) VALUES (?, ?, ?, 0)"
    ).run(token, user.id, expiresAt);

    const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";
    const resetUrl = `${frontendUrl}/?resetToken=${token}`;
    try {
      await sendResetEmail(user.email, resetUrl);
    } catch (e) {
      console.error("Failed to send reset email:", e);
    }
  }

  res.json({ ok: true });
});

router.post("/reset-password", async (req, res) => {
  const { token, password } = req.body || {};
  if (!token) return res.status(400).json({ error: "Missing reset token." });
  if (!password || password.length < 4) return res.status(400).json({ error: "Password must be at least 4 characters." });

  const record = db.prepare("SELECT * FROM password_resets WHERE token = ?").get(token);
  if (!record || record.used || record.expires_at < Date.now()) {
    return res.status(400).json({ error: "This reset link is invalid or has expired." });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(passwordHash, record.user_id);
  db.prepare("UPDATE password_resets SET used = 1 WHERE token = ?").run(token);

  res.json({ ok: true });
});

router.get("/me", requireAuth, (req, res) => {
  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.userId);
  if (!user) return res.status(404).json({ error: "User not found" });
  res.json({ user: toPublicUser(user) });
});

router.put("/me", requireAuth, (req, res) => {
  const { name, avatarDataUrl } = req.body || {};
  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.userId);
  if (!user) return res.status(404).json({ error: "User not found" });

  const newName = (name && name.trim()) || user.name;
  const newAvatar = avatarDataUrl !== undefined ? avatarDataUrl : user.avatar_data_url;
  db.prepare("UPDATE users SET name = ?, avatar_data_url = ? WHERE id = ?").run(newName, newAvatar, req.userId);

  const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(req.userId);
  res.json({ user: toPublicUser(updated) });
});

module.exports = router;
