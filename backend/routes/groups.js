const express = require("express");
const { nanoid } = require("nanoid");
const db = require("../db");
const { requireAuth } = require("../middleware/auth");
const { callGroq } = require("../groq");

const SYSTEM_PROMPT_GROUP_ASK =
  "You are MirAi, helping a group of collaborators on a shared project. Answer concisely — a line or two by default, longer only if the question needs detail or code. Always reply in English, using the Roman/English script only — even if the question is in Hindi, Hinglish, or another language/script. Never switch to Devanagari or any non-English script.";

const router = express.Router();
router.use(requireAuth);

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function generateCode() {
  let out = "";
  for (let i = 0; i < 6; i++) out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return out;
}

function loadGroup(code) {
  const group = db.prepare("SELECT * FROM groups_table WHERE id = ?").get(code);
  if (!group) return null;
  const host = db.prepare("SELECT * FROM users WHERE id = ?").get(group.host_user_id);
  const memberRows = db
    .prepare(
      `SELECT u.id AS user_id, u.name, u.avatar_data_url, gm.status
       FROM group_members gm JOIN users u ON u.id = gm.user_id
       WHERE gm.group_id = ?`
    )
    .all(code);
  return {
    id: group.id,
    name: group.name,
    hostUserId: group.host_user_id,
    hostName: host ? host.name : "Unknown",
    members: memberRows
      .filter((m) => m.status === "member")
      .map((m) => ({ userId: m.user_id, name: m.name, avatarDataUrl: m.avatar_data_url || null })),
    pending: memberRows
      .filter((m) => m.status === "pending")
      .map((m) => ({ userId: m.user_id, name: m.name, avatarDataUrl: m.avatar_data_url || null })),
  };
}

// GET /api/groups -> groups the current user belongs to (member or pending)
router.get("/", (req, res) => {
  const rows = db
    .prepare(
      `SELECT g.id, g.name FROM groups_table g
       JOIN group_members gm ON gm.group_id = g.id
       WHERE gm.user_id = ?`
    )
    .all(req.userId);
  res.json({ groups: rows });
});

// POST /api/groups { name } -> create group, creator is the host + first member
router.post("/", (req, res) => {
  const name = (req.body?.name || "").trim();
  if (!name) return res.status(400).json({ error: "Group name is required" });

  const code = generateCode();
  const now = Date.now();
  db.prepare("INSERT INTO groups_table (id, name, host_user_id, created_at) VALUES (?, ?, ?, ?)").run(
    code, name, req.userId, now
  );
  db.prepare("INSERT INTO group_members (group_id, user_id, status, joined_at) VALUES (?, ?, 'member', ?)").run(
    code, req.userId, now
  );
  res.json({ group: loadGroup(code) });
});

// POST /api/groups/:code/join -> adds current user as pending (or member if already approved before)
router.post("/:code/join", (req, res) => {
  const code = req.params.code.toUpperCase();
  const group = db.prepare("SELECT * FROM groups_table WHERE id = ?").get(code);
  if (!group) return res.status(404).json({ error: "Group not found." });

  const existing = db.prepare("SELECT * FROM group_members WHERE group_id = ? AND user_id = ?").get(code, req.userId);
  if (!existing) {
    db.prepare("INSERT INTO group_members (group_id, user_id, status, joined_at) VALUES (?, ?, 'pending', ?)").run(
      code, req.userId, Date.now()
    );
  }
  res.json({ group: loadGroup(code) });
});

// GET /api/groups/:code -> current state (used for polling)
router.get("/:code", (req, res) => {
  const group = loadGroup(req.params.code.toUpperCase());
  if (!group) return res.status(404).json({ error: "Group not found." });
  res.json({ group });
});

// POST /api/groups/:code/approve { userId } -> host only
router.post("/:code/approve", (req, res) => {
  const code = req.params.code.toUpperCase();
  const group = db.prepare("SELECT * FROM groups_table WHERE id = ?").get(code);
  if (!group) return res.status(404).json({ error: "Group not found." });
  if (group.host_user_id !== req.userId) return res.status(403).json({ error: "Only the host can approve requests." });

  db.prepare("UPDATE group_members SET status = 'member' WHERE group_id = ? AND user_id = ?").run(
    code, req.body?.userId
  );
  res.json({ group: loadGroup(code) });
});

// POST /api/groups/:code/deny { userId } -> host only
router.post("/:code/deny", (req, res) => {
  const code = req.params.code.toUpperCase();
  const group = db.prepare("SELECT * FROM groups_table WHERE id = ?").get(code);
  if (!group) return res.status(404).json({ error: "Group not found." });
  if (group.host_user_id !== req.userId) return res.status(403).json({ error: "Only the host can deny requests." });

  db.prepare("DELETE FROM group_members WHERE group_id = ? AND user_id = ? AND status = 'pending'").run(
    code, req.body?.userId
  );
  res.json({ group: loadGroup(code) });
});

// GET /api/groups/:code/messages -> last 200 messages, used for polling
router.get("/:code/messages", (req, res) => {
  const code = req.params.code.toUpperCase();
  const rows = db
    .prepare("SELECT * FROM group_messages WHERE group_id = ? ORDER BY created_at ASC LIMIT 200")
    .all(code);
  res.json({
    messages: rows.map((r) => ({
      id: r.id,
      userId: r.is_ai ? "mirai-bot" : r.user_id,
      name: r.name,
      avatarDataUrl: r.avatar_data_url || null,
      text: r.text,
      ts: r.created_at,
      isAI: !!r.is_ai,
    })),
  });
});

// POST /api/groups/:code/messages { text } -> posts a message; if it starts
// with "/ask ", also calls the AI and posts the reply as a MirAi message.
router.post("/:code/messages", async (req, res) => {
  const code = req.params.code.toUpperCase();
  const group = db.prepare("SELECT * FROM groups_table WHERE id = ?").get(code);
  if (!group) return res.status(404).json({ error: "Group not found." });

  const membership = db.prepare("SELECT * FROM group_members WHERE group_id = ? AND user_id = ?").get(code, req.userId);
  if (!membership || membership.status !== "member") {
    return res.status(403).json({ error: "You are not a member of this group." });
  }

  const text = (req.body?.text || "").trim();
  if (!text) return res.status(400).json({ error: "Message text is required." });

  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.userId);
  const now = Date.now();
  const msgId = nanoid();
  db.prepare(
    `INSERT INTO group_messages (id, group_id, user_id, name, avatar_data_url, text, is_ai, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(msgId, code, req.userId, user.name, user.avatar_data_url || null, text, now);

  if (text.toLowerCase().startsWith("/ask ")) {
    const question = text.slice(5);
    try {
      const reply = await callGroq({
        system: SYSTEM_PROMPT_GROUP_ASK,
        messages: [{ role: "user", content: question }],
      });
      db.prepare(
        `INSERT INTO group_messages (id, group_id, user_id, name, avatar_data_url, text, is_ai, created_at)
         VALUES (?, ?, NULL, 'MirAi', NULL, ?, 1, ?)`
      ).run(nanoid(), code, reply, Date.now());
    } catch (e) {
      console.error("Groq call failed:", e.message);
      console.error("Groq call failed:", e.message);
      db.prepare(
        `INSERT INTO group_messages (id, group_id, user_id, name, avatar_data_url, text, is_ai, created_at)
         VALUES (?, ?, NULL, 'MirAi', NULL, ?, 1, ?)`
      ).run(nanoid(), code, "Something went wrong reaching MirAi. Please try again.", Date.now());
    }
  }

  res.json({ ok: true });
});

module.exports = router;
