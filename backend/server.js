require("dotenv").config();
const express = require("express");
const cors = require("cors");

const authRoutes = require("./routes/auth");
const chatsRoutes = require("./routes/chats");
const groupsRoutes = require("./routes/groups");

if (!process.env.GROQ_API_KEY) {
  console.warn("WARNING: GROQ_API_KEY is not set. AI replies will fail. See .env.example.");
}
if (!process.env.JWT_SECRET) {
  console.warn("WARNING: JWT_SECRET is not set. Set one in .env before deploying.");
}

const app = express();
app.use(express.json({ limit: "25mb" })); // large enough for base64 image/pdf attachments
app.use(
  cors({
    origin: (process.env.CORS_ORIGIN || "http://localhost:5173").split(","),
  })
);

app.get("/api/health", (req, res) => res.json({ ok: true }));
app.use("/api/auth", authRoutes);
app.use("/api/chats", chatsRoutes);
app.use("/api/groups", groupsRoutes);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`MirAi backend listening on http://localhost:${port}`));
