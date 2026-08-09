const express = require("express");
const { nanoid } = require("nanoid");
const db = require("../db");
const { requireAuth } = require("../middleware/auth");
const { callGroq, toApiContent } = require("../groq");
const { enrichAttachments } = require("../attachments");

const LANGUAGE_RULE =
  "Always reply in English, using the Roman/English script only — even if the user writes in Hindi, Hinglish (Hindi words typed in Roman letters), or any other language or script. Never switch to Devanagari or any non-English script.";
const SYSTEM_PROMPT_CHAT = `You are MirAi, a clear, warm, and direct AI assistant. Keep answers concise — a line or two by default — and only go longer when the user asks for detail or the request needs it (e.g. code, step-by-step instructions). ${LANGUAGE_RULE}`;
const SYSTEM_PROMPT_INCOGNITO = `You are MirAi in incognito mode. Be helpful and direct, and concise by default. This conversation is not being saved anywhere. ${LANGUAGE_RULE}`;

const router = express.Router();
router.use(requireAuth);

function loadChatWithMessages(chatId, userId) {
  const chat = db.prepare("SELECT * FROM chats WHERE id = ? AND user_id = ?").get(chatId, userId);
  if (!chat) return null;
  const rows = db.prepare("SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at ASC").all(chatId);
  return {
    id: chat.id,
    title: chat.title,
    messages: rows.map((r) => ({
      role: r.role,
      content: r.content,
      attachments: r.attachments ? JSON.parse(r.attachments) : [],
    })),
  };
}

// GET /api/chats  -> all chats for the logged-in user, most recently updated first
router.get("/", (req, res) => {
  const chats = db
    .prepare("SELECT id FROM chats WHERE user_id = ? ORDER BY updated_at DESC")
    .all(req.userId)
    .map((c) => loadChatWithMessages(c.id, req.userId));
  res.json({ chats });
});

// POST /api/chats  { title? } -> new empty chat
router.post("/", (req, res) => {
  const id = nanoid();
  const now = Date.now();
  const title = (req.body?.title || "New chat").slice(0, 60);
  db.prepare("INSERT INTO chats (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run(
    id, req.userId, title, now, now
  );
  res.json({ chat: loadChatWithMessages(id, req.userId) });
});

// DELETE /api/chats/:id
router.delete("/:id", (req, res) => {
  const result = db.prepare("DELETE FROM chats WHERE id = ? AND user_id = ?").run(req.params.id, req.userId);
  if (result.changes === 0) return res.status(404).json({ error: "Chat not found" });
  res.json({ ok: true });
});

// POST /api/chats/incognito/messages  { messages } -> stateless, nothing saved.
// NOTE: this must be registered before POST /:id/messages below — otherwise
// Express matches "incognito" as an :id param and this route never runs.
router.post("/incognito/messages", async (req, res) => {
  const { messages = [] } = req.body || {};
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: "messages array is required" });
  }
  const enrichedForTurn = await Promise.all(
    messages.map(async (m) => ({ ...m, attachments: await enrichAttachments(m.attachments || []) }))
  );
  const apiMessages = enrichedForTurn.map((m) => ({
    role: m.role,
    content: toApiContent({ content: m.content, attachments: JSON.stringify(m.attachments || []) }),
  }));
  try {
    const reply = await callGroq({
      system: SYSTEM_PROMPT_INCOGNITO,
      messages: apiMessages,
    });
    res.json({ reply });
  } catch (e) {
    console.error("Groq call failed:", e.message);
    res.json({ reply: "Something went wrong reaching MirAi. Please try again." });
  }
});

// POST /api/chats/:id/messages  { content, attachments } -> saves user msg,
// calls the AI with the full history, saves + returns the assistant reply.
router.post("/:id/messages", async (req, res) => {
  const chat = db.prepare("SELECT * FROM chats WHERE id = ? AND user_id = ?").get(req.params.id, req.userId);
  if (!chat) return res.status(404).json({ error: "Chat not found" });

  const { content = "", attachments = [] } = req.body || {};
  if (!content.trim() && attachments.length === 0) {
    return res.status(400).json({ error: "Message is empty" });
  }

  const enrichedAttachments = await enrichAttachments(attachments);

  const now = Date.now();
  const userMsgId = nanoid();
  db.prepare(
    "INSERT INTO messages (id, chat_id, role, content, attachments, created_at) VALUES (?, ?, 'user', ?, ?, ?)"
  ).run(userMsgId, chat.id, content, JSON.stringify(enrichedAttachments), now);

  // Auto-title the chat from its first message
  const isFirst = db.prepare("SELECT COUNT(*) AS n FROM messages WHERE chat_id = ?").get(chat.id).n === 1;
  if (isFirst) {
    const base = content || attachments[0]?.name || "New chat";
    const title = base.slice(0, 32) + (base.length > 32 ? "…" : "");
    db.prepare("UPDATE chats SET title = ? WHERE id = ?").run(title, chat.id);
  }

  const historyRows = db.prepare("SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at ASC").all(chat.id);
  const apiMessages = historyRows.map((r) => ({ role: r.role, content: toApiContent(r) }));

  let replyText;
  try {
    replyText = await callGroq({
      system: SYSTEM_PROMPT_CHAT,
      messages: apiMessages,
    });
  } catch (e) {
    console.error("Groq call failed:", e.message);
    replyText = "Something went wrong reaching MirAi. Please try again.";
  }

  const assistantMsgId = nanoid();
  db.prepare(
    "INSERT INTO messages (id, chat_id, role, content, attachments, created_at) VALUES (?, ?, 'assistant', ?, NULL, ?)"
  ).run(assistantMsgId, chat.id, replyText, Date.now());
  db.prepare("UPDATE chats SET updated_at = ? WHERE id = ?").run(Date.now(), chat.id);

  res.json({ chat: loadChatWithMessages(chat.id, req.userId) });
});

module.exports = router;
