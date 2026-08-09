const Database = require("better-sqlite3");
const path = require("path");

const db = new Database(path.join(__dirname, "mirai.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE,        -- NULL for guests
  password_hash TEXT,       -- NULL for guests
  is_guest INTEGER NOT NULL DEFAULT 0,
  avatar_data_url TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS chats (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'New chat',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  role TEXT NOT NULL,             -- 'user' | 'assistant'
  content TEXT NOT NULL DEFAULT '',
  attachments TEXT,               -- JSON string
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS groups_table (
  id TEXT PRIMARY KEY,            -- the 6-char join code
  name TEXT NOT NULL,
  host_user_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS group_members (
  group_id TEXT NOT NULL REFERENCES groups_table(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL,           -- 'member' | 'pending'
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (group_id, user_id)
);

CREATE TABLE IF NOT EXISTS group_messages (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups_table(id) ON DELETE CASCADE,
  user_id TEXT,                   -- NULL when is_ai = 1
  name TEXT NOT NULL,
  avatar_data_url TEXT,
  text TEXT NOT NULL,
  is_ai INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS password_resets (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);
`);

module.exports = db;
