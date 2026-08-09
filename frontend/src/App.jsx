import React, { useState, useRef, useEffect } from "react";
import {
  Send, Plus, Menu, X, Trash2, Mic, Check, Copy, Users, LogIn, MessageSquare,
  Paperclip, FileText, Film, File, EyeOff, LogOut, Camera, Pencil, UserPlus, Share2,
} from "lucide-react";

// ---- point this at your backend (see backend/.env.example for the server side) ----
const API_BASE = import.meta.env?.VITE_API_BASE || "http://localhost:4000/api";

const INK = "#10121A";
const PANEL = "#171923";
const BORDER = "#262838";
const TEXT = "#EDEEF3";
const SUBTEXT = "#8E90A6";
const VIOLET = "#6C63FF";
const GOLD = "#F2A65A";
const GRADIENT = `linear-gradient(135deg, ${VIOLET}, ${GOLD})`;
const INCOGNITO_ID = "INCOGNITO";
const MAX_FILE_SIZE = 15 * 1024 * 1024; // 15MB

function makeId() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}
function kindOf(file) {
  if (file.type.startsWith("image/")) return "image";
  if (file.type === "application/pdf") return "pdf";
  if (file.type.startsWith("video/")) return "video";
  return "file";
}
function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error("read failed"));
    r.readAsDataURL(file);
  });
}
function resizeImageFile(file, maxDim = 200) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > height) { if (width > maxDim) { height = height * (maxDim / width); width = maxDim; } }
        else { if (height > maxDim) { width = width * (maxDim / height); height = maxDim; } }
        const canvas = document.createElement("canvas");
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
async function handleFiles(fileList, setAttachmentsFn) {
  const files = Array.from(fileList).slice(0, 5);
  for (const file of files) {
    if (file.size > MAX_FILE_SIZE) {
      setAttachmentsFn((prev) => [...prev, { id: makeId(), name: file.name, kind: "error", error: `${file.name} is over 15MB` }]);
      continue;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const base64 = dataUrl.split(",")[1];
      setAttachmentsFn((prev) => [...prev, {
        id: makeId(), name: file.name, mimeType: file.type || "application/octet-stream",
        kind: kindOf(file), dataUrl, base64, sizeLabel: (file.size / 1024 / 1024).toFixed(1) + "MB",
      }]);
    } catch (e) {}
  }
}

// ---- API helper: attaches the auth token and throws on non-2xx ----
let authToken = null;
try { authToken = localStorage.getItem("mirai_token"); } catch (e) {}

async function api(path, { method = "GET", body, skipAuth } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (!skipAuth && authToken) headers.Authorization = `Bearer ${authToken}`;
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
function setAuthToken(token) {
  authToken = token;
  try {
    if (token) localStorage.setItem("mirai_token", token);
    else localStorage.removeItem("mirai_token");
  } catch (e) {}
}

function HorizonMark({ size = 28, spin = false }) {
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", background: GRADIENT, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, animation: spin ? "mirai-pulse 1.4s ease-in-out infinite" : "none" }}>
      <div style={{ width: size - 6, height: size - 6, borderRadius: "50%", background: INK, position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: "50%", background: GRADIENT }} />
      </div>
    </div>
  );
}
function Avatar({ profile, size = 28 }) {
  if (profile?.avatarDataUrl) return <img src={profile.avatarDataUrl} style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />;
  const initial = (profile?.name || "?").slice(0, 1).toUpperCase();
  return <div style={{ width: size, height: size, borderRadius: "50%", background: BORDER, display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.4, color: SUBTEXT, flexShrink: 0 }}>{initial}</div>;
}

function useSpeechRecognition(onResult) {
  const recRef = useRef(null);
  const onResultRef = useRef(onResult);
  const [listening, setListening] = useState(false);
  const supported = typeof window !== "undefined" && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  useEffect(() => { onResultRef.current = onResult; }, [onResult]);
  useEffect(() => {
    if (!supported) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SR();
    rec.continuous = false;
    rec.interimResults = false;
    rec.lang = "en-US";
    rec.onresult = (e) => { onResultRef.current(Array.from(e.results).map((r) => r[0].transcript).join(" ")); };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
  }, [supported]);
  function toggle() {
    if (!supported || !recRef.current) return;
    if (listening) { recRef.current.stop(); setListening(false); }
    else { try { recRef.current.start(); setListening(true); } catch (e) {} }
  }
  return { listening, toggle, supported };
}
function MicButton({ voice }) {
  return (
    <button onClick={voice.toggle} disabled={!voice.supported} title={voice.supported ? "Voice input" : "Voice input not supported in this browser"}
      style={{ width: 34, height: 34, borderRadius: "50%", border: `1px solid ${BORDER}`, background: voice.listening ? GRADIENT : "transparent", display: "flex", alignItems: "center", justifyContent: "center", cursor: voice.supported ? "pointer" : "not-allowed", flexShrink: 0, opacity: voice.supported ? 1 : 0.4, animation: voice.listening ? "mirai-pulse 1s ease-in-out infinite" : "none" }}>
      <Mic size={15} color={voice.listening ? INK : SUBTEXT} />
    </button>
  );
}
function AttachmentChip({ a, onRemove }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, background: INK, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "4px 8px 4px 4px", fontSize: 11.5, color: a.kind === "error" ? GOLD : SUBTEXT }}>
      {a.kind === "image" && <img src={a.dataUrl} style={{ width: 24, height: 24, borderRadius: 5, objectFit: "cover" }} />}
      {a.kind === "pdf" && <FileText size={15} />}
      {a.kind === "video" && <Film size={15} />}
      {a.kind === "file" && <File size={15} />}
      {a.kind === "error" && <X size={15} />}
      <span style={{ maxWidth: 120, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.error ? a.error : a.name}</span>
      {onRemove && <button onClick={onRemove} style={{ background: "none", border: "none", cursor: "pointer", color: SUBTEXT, display: "flex" }}><X size={12} /></button>}
    </div>
  );
}

// Splits assistant text on ```lang\n...\n``` fences so code can be rendered
// in its own block with copy/share controls, separate from surrounding prose.
function parseMessageSegments(text) {
  const segments = [];
  const fenceRe = /```(\w+)?\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match;
  while ((match = fenceRe.exec(text)) !== null) {
    if (match.index > lastIndex) segments.push({ type: "text", content: text.slice(lastIndex, match.index) });
    segments.push({ type: "code", lang: match[1] || "", content: match[2].replace(/\n$/, "") });
    lastIndex = fenceRe.lastIndex;
  }
  if (lastIndex < text.length) segments.push({ type: "text", content: text.slice(lastIndex) });
  return segments;
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { return false; }
}

function CodeBlock({ lang, code }) {
  const [copied, setCopied] = useState(false);
  async function handleCopy() {
    if (await copyText(code)) { setCopied(true); setTimeout(() => setCopied(false), 1500); }
  }
  async function handleShare() {
    if (navigator.share) {
      try { await navigator.share({ text: code }); return; } catch (e) { /* user cancelled, fall through */ }
    }
    handleCopy();
  }
  return (
    <div style={{ background: INK, border: `1px solid ${BORDER}`, borderRadius: 10, overflow: "hidden", margin: "4px 0" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 10px", borderBottom: `1px solid ${BORDER}`, background: "#14151F" }}>
        <span style={{ fontSize: 11, color: SUBTEXT, fontFamily: "monospace" }}>{lang || "code"}</span>
        <div style={{ display: "flex", gap: 4 }}>
          <button onClick={handleCopy} title="Copy code" style={{ display: "flex", alignItems: "center", gap: 4, background: "transparent", border: "none", cursor: "pointer", color: copied ? GOLD : SUBTEXT, fontSize: 11, padding: "3px 6px", borderRadius: 6 }}>
            {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? "Copied" : "Copy"}
          </button>
          <button onClick={handleShare} title="Share code" style={{ display: "flex", alignItems: "center", gap: 4, background: "transparent", border: "none", cursor: "pointer", color: SUBTEXT, fontSize: 11, padding: "3px 6px", borderRadius: 6 }}>
            <Share2 size={12} /> Share
          </button>
        </div>
      </div>
      <pre className="mirai-scroll" style={{ margin: 0, padding: "10px 12px", overflowX: "auto", fontSize: 12.5, lineHeight: 1.5, fontFamily: "'Fira Code', monospace", color: TEXT }}><code>{code}</code></pre>
    </div>
  );
}

// Renders an assistant reply as a soft card, with any fenced code blocks
// broken out into their own copy/share-able CodeBlock segments.
function AssistantReplyCard({ text }) {
  const [copied, setCopied] = useState(false);
  const segments = parseMessageSegments(text);
  async function handleCopyAll() {
    if (await copyText(text)) { setCopied(true); setTimeout(() => setCopied(false), 1500); }
  }
  return (
    <div style={{ position: "relative", background: PANEL, border: `1px solid ${BORDER}`, borderRadius: 14, padding: "12px 14px", boxShadow: "0 4px 16px rgba(0,0,0,0.18)" }}>
      <button onClick={handleCopyAll} title="Copy reply" style={{ position: "absolute", top: 8, right: 8, display: "flex", alignItems: "center", gap: 4, background: "transparent", border: "none", cursor: "pointer", color: copied ? GOLD : SUBTEXT, fontSize: 10.5, padding: "3px 6px", borderRadius: 6, opacity: 0.85 }}>
        {copied ? <Check size={12} /> : <Copy size={12} />}
      </button>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingRight: 20 }}>
        {segments.map((seg, i) =>
          seg.type === "code"
            ? <CodeBlock key={i} lang={seg.lang} code={seg.content} />
            : (seg.content.trim() && <div key={i} style={{ fontSize: 14.5, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{seg.content}</div>)
        )}
      </div>
    </div>
  );
}

const STARTERS = [
  "Explain quantum computing simply",
  "Draft a polite email declining a meeting",
  "Give me 5 ideas for a weekend trip",
];

export default function MirAiApp() {
  const [section, setSection] = useState("chat");
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const [chats, setChats] = useState([]);
  const [chatsLoaded, setChatsLoaded] = useState(false);
  const [activeId, setActiveId] = useState(null);
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState([]);
  const [incognitoMessages, setIncognitoMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef(null);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);

  const isIncognito = activeId === INCOGNITO_ID;
  const activeChat = chats.find((c) => c.id === activeId) || null;
  const currentMessages = isIncognito ? incognitoMessages : (activeChat ? activeChat.messages : []);
  const currentTitle = isIncognito ? "Incognito chat" : (activeChat ? activeChat.title : "New chat");

  // ---- auth / profile ----
  const [profile, setProfile] = useState(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [authMode, setAuthMode] = useState("signup");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authConfirm, setAuthConfirm] = useState("");
  const [authAvatarPreview, setAuthAvatarPreview] = useState("");
  const [authError, setAuthError] = useState("");
  const [resetToken, setResetToken] = useState(null);
  const [resetSent, setResetSent] = useState(false);
  const authAvatarInputRef = useRef(null);

  const [showProfilePanel, setShowProfilePanel] = useState(false);
  const [editName, setEditName] = useState("");
  const [editAvatarPreview, setEditAvatarPreview] = useState("");
  const profileAvatarInputRef = useRef(null);

  const [myGroups, setMyGroups] = useState([]);
  const [activeGroupId, setActiveGroupId] = useState(null);
  const [groupData, setGroupData] = useState(null);
  const [groupMessages, setGroupMessages] = useState([]);
  const [groupInput, setGroupInput] = useState("");
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showJoinForm, setShowJoinForm] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [joinError, setJoinError] = useState("");
  const [aiThinkingInGroup, setAiThinkingInGroup] = useState(false);
  const groupBottomRef = useRef(null);

  // If the URL carries a password-reset link (?resetToken=...), open the reset form.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get("resetToken");
    if (t) {
      setResetToken(t);
      setAuthMode("reset");
    }
  }, []);

  // Try to resume a session from a saved token on first load.
  useEffect(() => {
    (async () => {
      if (authToken) {
        try {
          const { user } = await api("/auth/me");
          setProfile(user);
        } catch (e) {
          setAuthToken(null);
        }
      }
      setProfileLoaded(true);
    })();
  }, []);

  // load chats + groups once we know who's signed in
  useEffect(() => {
    if (!profile) return;
    (async () => {
      try {
        const { chats: serverChats } = await api("/chats");
        setChats(serverChats);
        if (serverChats.length > 0) setActiveId(serverChats[0].id);
        else setActiveId(null);
      } catch (e) {}
      try {
        const { groups } = await api("/groups");
        setMyGroups(groups);
      } catch (e) {}
      setChatsLoaded(true);
    })();
  }, [profile]);

  async function handleAuthAvatarPick(file) {
    try { setAuthAvatarPreview(await resizeImageFile(file, 200)); } catch (e) {}
  }
  async function handleSignUp() {
    setAuthError("");
    if (!authName.trim()) return setAuthError("Please enter your name.");
    if (!authEmail.trim().includes("@")) return setAuthError("Please enter a valid email.");
    if (authPassword.length < 4) return setAuthError("Password must be at least 4 characters.");
    if (authPassword !== authConfirm) return setAuthError("Passwords don't match.");
    try {
      const { token, user } = await api("/auth/signup", {
        method: "POST", skipAuth: true,
        body: { name: authName.trim(), email: authEmail.trim(), password: authPassword, avatarDataUrl: authAvatarPreview || null },
      });
      setAuthToken(token);
      setProfile(user);
    } catch (e) { setAuthError(e.message); }
  }
  async function handleLogIn() {
    setAuthError("");
    try {
      const { token, user } = await api("/auth/login", {
        method: "POST", skipAuth: true,
        body: { email: authEmail.trim(), password: authPassword },
      });
      setAuthToken(token);
      setProfile(user);
    } catch (e) { setAuthError(e.message); }
  }
  async function handleForgotPassword() {
    setAuthError("");
    if (!authEmail.trim().includes("@")) return setAuthError("Please enter a valid email.");
    try {
      await api("/auth/forgot-password", {
        method: "POST", skipAuth: true,
        body: { email: authEmail.trim() },
      });
      setResetSent(true);
    } catch (e) { setAuthError(e.message); }
  }
  async function handleResetPassword() {
    setAuthError("");
    if (authPassword.length < 4) return setAuthError("Password must be at least 4 characters.");
    if (authPassword !== authConfirm) return setAuthError("Passwords don't match.");
    try {
      await api("/auth/reset-password", {
        method: "POST", skipAuth: true,
        body: { token: resetToken, password: authPassword },
      });
      // Remove the token from the URL and drop back to the login form.
      window.history.replaceState({}, "", window.location.pathname);
      setResetToken(null);
      setResetSent(false);
      setAuthPassword("");
      setAuthConfirm("");
      setAuthMode("login");
      setAuthError("Password updated. Please log in.");
    } catch (e) { setAuthError(e.message); }
  }
  async function continueAsGuest() {
    setAuthError("");
    try {
      const { token, user } = await api("/auth/guest", {
        method: "POST", skipAuth: true,
        body: { name: authName.trim() || "Guest" },
      });
      setAuthToken(token);
      setProfile(user);
    } catch (e) { setAuthError(e.message); }
  }
  function logOut() {
    setAuthToken(null);
    setProfile(null);
    setChats([]);
    setActiveId(null);
    setChatsLoaded(false);
    setAuthMode("login");
    setAuthName(""); setAuthEmail(""); setAuthPassword(""); setAuthConfirm(""); setAuthAvatarPreview(""); setAuthError("");
    setResetToken(null); setResetSent(false);
    setShowProfilePanel(false);
  }
  function openProfilePanel() {
    setEditName(profile.name);
    setEditAvatarPreview("");
    setShowProfilePanel((s) => !s);
  }
  async function saveProfileEdits() {
    try {
      const { user } = await api("/auth/me", {
        method: "PUT",
        body: { name: editName.trim() || profile.name, avatarDataUrl: editAvatarPreview || profile.avatarDataUrl },
      });
      setProfile(user);
    } catch (e) {}
    setShowProfilePanel(false);
  }

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [currentMessages, loading]);
  useEffect(() => { groupBottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [groupMessages, aiThinkingInGroup]);
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 160) + "px";
    }
  }, [input]);

  function switchToChat(id) {
    if (isIncognito) setIncognitoMessages([]);
    setAttachments([]);
    setActiveId(id);
    setSection("chat");
  }
  async function newChat() {
    try {
      const { chat } = await api("/chats", { method: "POST", body: { title: "New chat" } });
      setChats((prev) => [chat, ...prev]);
      switchToChat(chat.id);
    } catch (e) {}
  }
  function startIncognito() {
    if (!isIncognito) setAttachments([]);
    setActiveId(INCOGNITO_ID);
    setSection("chat");
  }
  function endIncognito() {
    setIncognitoMessages([]);
    setAttachments([]);
    setActiveId(chats[0]?.id ?? null);
  }
  async function deleteChat(id, e) {
    e.stopPropagation();
    try { await api(`/chats/${id}`, { method: "DELETE" }); } catch (e) {}
    setChats((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (id === activeId) setActiveId(next[0]?.id ?? null);
      return next;
    });
  }

  async function sendMessage(text) {
    const content = (text ?? input).trim();
    const atts = attachments;
    if ((!content && atts.length === 0) || loading) return;
    const userMsg = { role: "user", content, attachments: atts };

    if (isIncognito) {
      const updated = [...incognitoMessages, userMsg];
      setIncognitoMessages(updated);
      setInput(""); setAttachments([]); setLoading(true);
      try {
        const { reply } = await api("/chats/incognito/messages", { method: "POST", body: { messages: updated } });
        setIncognitoMessages((prev) => [...prev, { role: "assistant", content: reply }]);
      } catch (e) {
        setIncognitoMessages((prev) => [...prev, { role: "assistant", content: "Something went wrong reaching MirAi. Please try again." }]);
      } finally { setLoading(false); }
      return;
    }

    // Need an active chat to post into; create one on the fly if none yet.
    let chatId = activeId;
    if (!chatId) {
      try {
        const { chat } = await api("/chats", { method: "POST", body: { title: "New chat" } });
        setChats((prev) => [chat, ...prev]);
        chatId = chat.id;
        setActiveId(chatId);
      } catch (e) { return; }
    }

    // Optimistic local update
    setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, messages: [...c.messages, userMsg] } : c)));
    setInput("");
    setAttachments([]);
    setLoading(true);
    try {
      const { chat } = await api(`/chats/${chatId}/messages`, { method: "POST", body: { content, attachments: atts } });
      setChats((prev) => prev.map((c) => (c.id === chatId ? chat : c)));
    } catch (e) {
      setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, messages: [...c.messages, { role: "assistant", content: "Something went wrong reaching MirAi. Please try again." }] } : c)));
    } finally {
      setLoading(false);
    }
  }

  async function createGroup(name) {
    if (!name.trim() || !profile) return;
    try {
      const { group } = await api("/groups", { method: "POST", body: { name: name.trim() } });
      setMyGroups((prev) => [...prev, { id: group.id, name: group.name }]);
      setActiveGroupId(group.id);
      setGroupData(group);
      setGroupMessages([]);
      setShowCreateForm(false);
      setNewGroupName("");
    } catch (e) {}
  }
  async function joinGroup(codeRaw) {
    const code = codeRaw.trim().toUpperCase();
    if (!code || !profile) return;
    setJoinError("");
    try {
      const { group } = await api(`/groups/${code}/join`, { method: "POST" });
      if (!myGroups.some((g) => g.id === code)) setMyGroups((prev) => [...prev, { id: group.id, name: group.name }]);
      setActiveGroupId(code);
      setGroupData(group);
      setShowJoinForm(false);
      setJoinCode("");
    } catch (e) { setJoinError(e.message || "Group not found."); }
  }
  // Removes the group from this device's sidebar list only (does not affect
  // server-side membership) — reappears if the server list is re-fetched.
  function forgetGroup(id, e) {
    e.stopPropagation();
    setMyGroups((prev) => prev.filter((g) => g.id !== id));
    if (activeGroupId === id) { setActiveGroupId(null); setGroupData(null); setGroupMessages([]); }
  }
  async function approveRequest(userId) {
    if (!activeGroupId) return;
    try {
      const { group } = await api(`/groups/${activeGroupId}/approve`, { method: "POST", body: { userId } });
      setGroupData(group);
    } catch (e) {}
  }
  async function denyRequest(userId) {
    if (!activeGroupId) return;
    try {
      const { group } = await api(`/groups/${activeGroupId}/deny`, { method: "POST", body: { userId } });
      setGroupData(group);
    } catch (e) {}
  }
  async function sendGroupMessage(text) {
    const content = (text ?? groupInput).trim();
    if (!content || !activeGroupId || !profile) return;
    setGroupInput("");
    if (content.toLowerCase().startsWith("/ask ")) setAiThinkingInGroup(true);
    try {
      await api(`/groups/${activeGroupId}/messages`, { method: "POST", body: { text: content } });
      const { messages } = await api(`/groups/${activeGroupId}/messages`);
      setGroupMessages(messages);
    } catch (e) {} finally {
      setAiThinkingInGroup(false);
    }
  }

  // Poll group state + messages every few seconds so multiple members stay in sync.
  useEffect(() => {
    if (!activeGroupId) return;
    let cancelled = false;
    async function poll() {
      try { const { group } = await api(`/groups/${activeGroupId}`); if (!cancelled) setGroupData(group); } catch (e) {}
      try { const { messages } = await api(`/groups/${activeGroupId}/messages`); if (!cancelled) setGroupMessages(messages); } catch (e) {}
    }
    poll();
    const interval = setInterval(poll, 3000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [activeGroupId]);

  const aiVoice = useSpeechRecognition((t) => { if (t) sendMessage(t); });
  const groupVoice = useSpeechRecognition((t) => { if (t) sendGroupMessage(t); });

  function handleKeyDown(e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } }
  function handleGroupKeyDown(e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendGroupMessage(); } }

  const isHost = groupData && profile && groupData.hostUserId === profile.userId;
  const isMember = groupData && profile && groupData.members.some((m) => m.userId === profile.userId);
  const isPending = groupData && profile && groupData.pending.some((m) => m.userId === profile.userId);

  const globalStyles = `
    @keyframes mirai-pulse {0%,100%{transform:scale(1);opacity:1;}50%{transform:scale(1.15);opacity:.75;}}
    .mirai-scroll::-webkit-scrollbar{width:6px;}
    .mirai-scroll::-webkit-scrollbar-thumb{background:${BORDER};border-radius:4px;}
    textarea:focus, button:focus-visible, input:focus-visible{outline:2px solid ${VIOLET};outline-offset:2px;}
    .mirai-hoverable{transition:background-color .15s ease, filter .15s ease, transform .15s ease, box-shadow .15s ease;}
    .mirai-hoverable:hover{filter:brightness(1.18);}
    .mirai-lift:hover{transform:translateY(-1px);box-shadow:0 6px 16px rgba(0,0,0,0.28);}
    .mirai-sidebar-header{position:relative;padding-bottom:14px;}
    .mirai-sidebar-header::after{content:"";position:absolute;left:16px;right:16px;bottom:0;height:1px;background:linear-gradient(90deg, ${VIOLET}66, transparent 75%);}
    .mirai-avatar-ring{transition:box-shadow .15s ease;border-radius:50%;}
    .mirai-avatar-ring:hover{box-shadow:0 0 0 3px ${VIOLET}40;}
  `;

  if (!profileLoaded) {
    return (
      <div style={{ height: "100vh", width: "100%", background: INK, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <style>{globalStyles}</style>
        <HorizonMark size={40} spin />
      </div>
    );
  }

  if (!profile) {
    return (
      <div style={{ height: "100vh", width: "100%", background: INK, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'Inter', system-ui, sans-serif", padding: 16 }}>
        <style>{globalStyles}</style>
        <div style={{ width: 340, background: PANEL, border: `1px solid ${BORDER}`, borderRadius: 16, padding: 28 }}>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}><HorizonMark size={40} /></div>
          <div style={{ color: TEXT, fontFamily: "'Sora', sans-serif", fontSize: 20, fontWeight: 600, marginBottom: 4, textAlign: "center" }}>Welcome to MirAi</div>
          <div style={{ color: SUBTEXT, fontSize: 13, marginBottom: 18, textAlign: "center" }}>A clear reflection, a step ahead.</div>

          {(authMode === "signup" || authMode === "login") && (
            <div style={{ display: "flex", gap: 6, marginBottom: 18, background: INK, borderRadius: 10, padding: 4 }}>
              <button onClick={() => { setAuthMode("signup"); setAuthError(""); }} style={{ flex: 1, padding: "8px 0", borderRadius: 8, border: "none", cursor: "pointer", fontSize: 12.5, fontWeight: 600, background: authMode === "signup" ? GRADIENT : "transparent", color: authMode === "signup" ? INK : SUBTEXT, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}><UserPlus size={13} /> Sign up</button>
              <button onClick={() => { setAuthMode("login"); setAuthError(""); }} style={{ flex: 1, padding: "8px 0", borderRadius: 8, border: "none", cursor: "pointer", fontSize: 12.5, fontWeight: 600, background: authMode === "login" ? GRADIENT : "transparent", color: authMode === "login" ? INK : SUBTEXT, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}><LogIn size={13} /> Log in</button>
            </div>
          )}

          {authMode === "signup" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <input ref={authAvatarInputRef} type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) handleAuthAvatarPick(f); e.target.value = ""; }} />
              <div style={{ display: "flex", justifyContent: "center", marginBottom: 2 }}>
                <button onClick={() => authAvatarInputRef.current?.click()} style={{ background: "none", border: "none", cursor: "pointer", padding: 0 }}>
                  {authAvatarPreview ? <img src={authAvatarPreview} style={{ width: 56, height: 56, borderRadius: "50%", objectFit: "cover" }} /> : (
                    <div style={{ width: 56, height: 56, borderRadius: "50%", background: INK, border: `1px dashed ${BORDER}`, display: "flex", alignItems: "center", justifyContent: "center" }}><Camera size={18} color={SUBTEXT} /></div>
                  )}
                </button>
              </div>
              <input value={authName} onChange={(e) => setAuthName(e.target.value)} placeholder="Your name" style={{ background: INK, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 12px", color: TEXT, fontSize: 13.5 }} />
              <input value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} placeholder="Email" style={{ background: INK, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 12px", color: TEXT, fontSize: 13.5 }} />
              <input type="password" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} placeholder="Password" style={{ background: INK, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 12px", color: TEXT, fontSize: 13.5 }} />
              <input type="password" value={authConfirm} onChange={(e) => setAuthConfirm(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") handleSignUp(); }} placeholder="Confirm password" style={{ background: INK, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 12px", color: TEXT, fontSize: 13.5 }} />
              {authError && <div style={{ color: GOLD, fontSize: 12 }}>{authError}</div>}
              <button onClick={handleSignUp} style={{ padding: "10px 0", borderRadius: 10, border: "none", background: GRADIENT, color: INK, fontWeight: 600, fontSize: 14, cursor: "pointer" }}>Create account</button>
            </div>
          )}

          {authMode === "login" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <input value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} placeholder="Email" style={{ background: INK, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 12px", color: TEXT, fontSize: 13.5 }} />
              <input type="password" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") handleLogIn(); }} placeholder="Password" style={{ background: INK, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 12px", color: TEXT, fontSize: 13.5 }} />
              <button onClick={() => { setAuthMode("forgot"); setAuthError(""); setResetSent(false); }} style={{ alignSelf: "flex-end", background: "none", border: "none", color: SUBTEXT, fontSize: 11.5, cursor: "pointer", padding: 0 }}>Forgot password?</button>
              {authError && <div style={{ color: GOLD, fontSize: 12 }}>{authError}</div>}
              <button onClick={handleLogIn} style={{ padding: "10px 0", borderRadius: 10, border: "none", background: GRADIENT, color: INK, fontWeight: 600, fontSize: 14, cursor: "pointer" }}>Log in</button>
            </div>
          )}

          {authMode === "forgot" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {resetSent ? (
                <div style={{ color: SUBTEXT, fontSize: 12.5, lineHeight: 1.5 }}>
                  If an account exists for that email, we've sent a link to reset your password. It expires in 30 minutes.
                </div>
              ) : (
                <>
                  <div style={{ color: SUBTEXT, fontSize: 12.5, marginBottom: 2 }}>Enter your email and we'll send you a reset link.</div>
                  <input value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") handleForgotPassword(); }} placeholder="Email" style={{ background: INK, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 12px", color: TEXT, fontSize: 13.5 }} />
                  {authError && <div style={{ color: GOLD, fontSize: 12 }}>{authError}</div>}
                  <button onClick={handleForgotPassword} style={{ padding: "10px 0", borderRadius: 10, border: "none", background: GRADIENT, color: INK, fontWeight: 600, fontSize: 14, cursor: "pointer" }}>Send reset link</button>
                </>
              )}
              <button onClick={() => { setAuthMode("login"); setAuthError(""); setResetSent(false); }} style={{ alignSelf: "center", background: "none", border: "none", color: SUBTEXT, fontSize: 11.5, cursor: "pointer", padding: 0, marginTop: 4 }}>Back to log in</button>
            </div>
          )}

          {authMode === "reset" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ color: SUBTEXT, fontSize: 12.5, marginBottom: 2 }}>Choose a new password.</div>
              <input type="password" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} placeholder="New password" style={{ background: INK, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 12px", color: TEXT, fontSize: 13.5 }} />
              <input type="password" value={authConfirm} onChange={(e) => setAuthConfirm(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") handleResetPassword(); }} placeholder="Confirm new password" style={{ background: INK, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 12px", color: TEXT, fontSize: 13.5 }} />
              {authError && <div style={{ color: GOLD, fontSize: 12 }}>{authError}</div>}
              <button onClick={handleResetPassword} style={{ padding: "10px 0", borderRadius: 10, border: "none", background: GRADIENT, color: INK, fontWeight: 600, fontSize: 14, cursor: "pointer" }}>Set new password</button>
            </div>
          )}

          {authMode !== "reset" && (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "16px 0" }}>
                <div style={{ flex: 1, height: 1, background: BORDER }} /><span style={{ fontSize: 11, color: SUBTEXT }}>or</span><div style={{ flex: 1, height: 1, background: BORDER }} />
              </div>
              <input value={authName} onChange={(e) => setAuthName(e.target.value)} placeholder="Enter a name to continue as guest" style={{ width: "100%", boxSizing: "border-box", background: INK, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "9px 12px", color: TEXT, fontSize: 12.5, marginBottom: 8 }} />
              <button onClick={continueAsGuest} style={{ width: "100%", padding: "9px 0", borderRadius: 10, border: `1px solid ${BORDER}`, background: "transparent", color: SUBTEXT, fontSize: 12.5, cursor: "pointer" }}>Continue as guest</button>
            </>
          )}
        </div>
      </div>
    );
  }

  if (!chatsLoaded) {
    return (
      <div style={{ height: "100vh", width: "100%", background: INK, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <style>{globalStyles}</style>
        <HorizonMark size={40} spin />
      </div>
    );
  }

  return (
    <div style={{ display: "flex", height: "100vh", width: "100%", background: INK, color: TEXT, fontFamily: "'Inter', system-ui, sans-serif", overflow: "hidden" }}>
      <style>{globalStyles}</style>

      <div style={{ width: sidebarOpen ? 270 : 0, transition: "width .2s ease", overflow: "hidden", background: PANEL, borderRight: sidebarOpen ? `1px solid ${BORDER}` : "none", display: "flex", flexDirection: "column", flexShrink: 0 }}>
        <div className="mirai-sidebar-header" style={{ padding: "16px 16px 0", display: "flex", alignItems: "center", gap: 10 }}>
          <HorizonMark size={26} />
          <span style={{ fontFamily: "'Sora', sans-serif", fontWeight: 600, fontSize: 17, letterSpacing: 0.2 }}>MirAi</span>
        </div>

        <div style={{ display: "flex", gap: 6, padding: "14px 12px 10px" }}>
          <button className="mirai-hoverable" onClick={() => setSection("chat")} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "9px 0", borderRadius: 10, border: "none", cursor: "pointer", fontSize: 12.5, fontWeight: section === "chat" ? 600 : 400, background: section === "chat" ? "#232538" : "transparent", color: section === "chat" ? TEXT : SUBTEXT }}><MessageSquare size={14} /> Chat</button>
          <button className="mirai-hoverable" onClick={() => setSection("groups")} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "9px 0", borderRadius: 10, border: "none", cursor: "pointer", fontSize: 12.5, fontWeight: section === "groups" ? 600 : 400, background: section === "groups" ? "#232538" : "transparent", color: section === "groups" ? TEXT : SUBTEXT }}><Users size={14} /> Groups</button>
        </div>

        {section === "chat" && (
          <>
            <div style={{ padding: "0 12px", display: "flex", gap: 6 }}>
              <button className="mirai-hoverable mirai-lift" onClick={newChat} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "10px 0", borderRadius: 10, border: `1px solid ${BORDER}`, background: "transparent", color: TEXT, cursor: "pointer", fontSize: 13 }}><Plus size={15} /> New</button>
              <button className="mirai-hoverable mirai-lift" onClick={startIncognito} title="Start an incognito chat — not saved to history"
                style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "10px 0", borderRadius: 10, border: `1px dashed ${isIncognito ? VIOLET : BORDER}`, background: isIncognito ? "#232538" : "transparent", color: isIncognito ? TEXT : SUBTEXT, cursor: "pointer", fontSize: 13 }}>
                <EyeOff size={15} /> Incognito
              </button>
            </div>
            <div className="mirai-scroll" style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 5 }}>
              {chats.map((c) => (
                <div key={c.id} className="mirai-hoverable" onClick={() => switchToChat(c.id)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "9px 10px", borderRadius: 9, cursor: "pointer", fontSize: 13.5, background: !isIncognito && c.id === activeId ? "#232538" : "transparent", color: !isIncognito && c.id === activeId ? TEXT : SUBTEXT, gap: 8, boxShadow: !isIncognito && c.id === activeId ? `inset 3px 0 0 ${VIOLET}` : "none" }}>
                  <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.title}</span>
                  <Trash2 size={14} onClick={(e) => deleteChat(c.id, e)} style={{ flexShrink: 0, opacity: 0.6 }} />
                </div>
              ))}
            </div>
            <div style={{ padding: "8px 12px", fontSize: 11, color: SUBTEXT, opacity: 0.8 }}>History is saved to your account. Incognito chats never appear here.</div>
          </>
        )}

        {section === "groups" && (
          <>
            <div style={{ display: "flex", gap: 6, padding: "0 12px" }}>
              <button className="mirai-hoverable mirai-lift" onClick={() => { setShowCreateForm((s) => !s); setShowJoinForm(false); }} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "9px 0", borderRadius: 10, border: `1px solid ${BORDER}`, background: "transparent", color: TEXT, cursor: "pointer", fontSize: 12.5 }}><Plus size={14} /> New</button>
              <button className="mirai-hoverable mirai-lift" onClick={() => { setShowJoinForm((s) => !s); setShowCreateForm(false); }} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "9px 0", borderRadius: 10, border: `1px solid ${BORDER}`, background: "transparent", color: TEXT, cursor: "pointer", fontSize: 12.5 }}><LogIn size={14} /> Join</button>
            </div>
            {showCreateForm && (
              <div style={{ padding: "10px 12px 0" }}>
                <input value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") createGroup(newGroupName); }} placeholder="Group name" style={{ width: "100%", boxSizing: "border-box", background: INK, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "8px 10px", color: TEXT, fontSize: 13 }} />
                <button onClick={() => createGroup(newGroupName)} style={{ marginTop: 6, width: "100%", padding: "8px 0", borderRadius: 8, border: "none", background: GRADIENT, color: INK, fontWeight: 600, fontSize: 12.5, cursor: "pointer" }}>Create group</button>
              </div>
            )}
            {showJoinForm && (
              <div style={{ padding: "10px 12px 0" }}>
                <input value={joinCode} onChange={(e) => setJoinCode(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") joinGroup(joinCode); }} placeholder="Enter group code" style={{ width: "100%", boxSizing: "border-box", background: INK, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "8px 10px", color: TEXT, fontSize: 13, textTransform: "uppercase" }} />
                <button onClick={() => joinGroup(joinCode)} style={{ marginTop: 6, width: "100%", padding: "8px 0", borderRadius: 8, border: "none", background: GRADIENT, color: INK, fontWeight: 600, fontSize: 12.5, cursor: "pointer" }}>Request to join</button>
                {joinError && <div style={{ color: GOLD, fontSize: 11.5, marginTop: 6 }}>{joinError}</div>}
              </div>
            )}
            <div className="mirai-scroll" style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 4 }}>
              {myGroups.length === 0 && <div style={{ color: SUBTEXT, fontSize: 12.5, padding: "8px 4px" }}>No groups yet. Create one or join with a code.</div>}
              {myGroups.map((g) => (
                <div key={g.id} className="mirai-hoverable" onClick={() => setActiveGroupId(g.id)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "9px 10px", borderRadius: 9, cursor: "pointer", fontSize: 13.5, background: g.id === activeGroupId ? "#232538" : "transparent", color: g.id === activeGroupId ? TEXT : SUBTEXT, gap: 8, boxShadow: g.id === activeGroupId ? `inset 3px 0 0 ${VIOLET}` : "none" }}>
                  <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{g.name}</span>
                  <Trash2 size={14} onClick={(e) => forgetGroup(g.id, e)} style={{ flexShrink: 0, opacity: 0.6 }} />
                </div>
              ))}
            </div>
          </>
        )}

        <div style={{ padding: 12 }}>
          <div style={{ height: 1, background: `linear-gradient(90deg, transparent, ${BORDER}, transparent)`, marginBottom: 12 }} />
          <div onClick={openProfilePanel} style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
            <div className="mirai-avatar-ring" style={{ display: "inline-flex" }}><Avatar profile={profile} size={32} /></div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, color: TEXT, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{profile.name}</div>
              <div style={{ fontSize: 11, color: SUBTEXT, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{profile.isGuest ? "Guest" : profile.email}</div>
            </div>
            <Pencil size={13} color={SUBTEXT} />
          </div>
          {showProfilePanel && (
            <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              <input ref={profileAvatarInputRef} type="file" accept="image/*" style={{ display: "none" }} onChange={async (e) => { const f = e.target.files?.[0]; if (f) setEditAvatarPreview(await resizeImageFile(f, 200)); e.target.value = ""; }} />
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Avatar profile={{ ...profile, avatarDataUrl: editAvatarPreview || profile.avatarDataUrl }} size={40} />
                <button onClick={() => profileAvatarInputRef.current?.click()} style={{ fontSize: 11.5, color: SUBTEXT, background: "transparent", border: `1px solid ${BORDER}`, borderRadius: 8, padding: "6px 10px", cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}><Camera size={13} /> Change photo</button>
              </div>
              <input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Name" style={{ background: INK, border: `1px solid ${BORDER}`, borderRadius: 8, padding: "8px 10px", color: TEXT, fontSize: 13 }} />
              <button className="mirai-hoverable" onClick={saveProfileEdits} style={{ padding: "8px 0", borderRadius: 8, border: "none", background: GRADIENT, color: INK, fontWeight: 600, fontSize: 12.5, cursor: "pointer" }}>Save changes</button>
              <button className="mirai-hoverable" onClick={logOut} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "8px 0", borderRadius: 8, border: `1px solid ${BORDER}`, background: "transparent", color: SUBTEXT, fontSize: 12.5, cursor: "pointer" }}><LogOut size={13} /> Log out</button>
            </div>
          )}
        </div>
      </div>

      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
        <div style={{ height: 52, display: "flex", alignItems: "center", gap: 12, padding: "0 16px", borderBottom: `1px solid ${BORDER}`, flexShrink: 0, background: isIncognito ? "#151625" : "transparent" }}>
          <button onClick={() => setSidebarOpen((s) => !s)} style={{ background: "none", border: "none", color: SUBTEXT, cursor: "pointer", padding: 4 }}>{sidebarOpen ? <X size={18} /> : <Menu size={18} />}</button>
          {isIncognito && <EyeOff size={14} color={VIOLET} />}
          <span style={{ fontSize: 13.5, color: SUBTEXT }}>{section === "chat" ? currentTitle : (groupData ? groupData.name : "Groups")}</span>
          {isIncognito && (<button onClick={endIncognito} style={{ marginLeft: "auto", fontSize: 11.5, color: SUBTEXT, background: "transparent", border: `1px solid ${BORDER}`, borderRadius: 8, padding: "4px 10px", cursor: "pointer" }}>End incognito</button>)}
        </div>

        {section === "chat" && (
          <>
            {isIncognito && (<div style={{ padding: "8px 16px", background: "#151625", borderBottom: `1px solid ${BORDER}`, fontSize: 12, color: SUBTEXT, textAlign: "center" }}>Incognito chat — this conversation won't be saved to history or shown in the sidebar.</div>)}
            <div className="mirai-scroll" style={{ flex: 1, overflowY: "auto", padding: "24px 16px" }}>
              <div style={{ maxWidth: 720, margin: "0 auto", display: "flex", flexDirection: "column", gap: 22 }}>
                {currentMessages.length === 0 && (
                  <div style={{ textAlign: "center", marginTop: "12vh" }}>
                    <div style={{ display: "flex", justifyContent: "center", marginBottom: 16 }}>{isIncognito ? <EyeOff size={40} color={SUBTEXT} /> : <HorizonMark size={44} />}</div>
                    <div style={{ fontFamily: "'Sora', sans-serif", fontSize: 24, fontWeight: 600, marginBottom: 6 }}>{isIncognito ? "Incognito" : "MirAi"}</div>
                    <div style={{ color: SUBTEXT, fontSize: 14.5, marginBottom: 28 }}>{isIncognito ? "Chat freely — nothing here is kept." : "Ask anything. See what's next."}</div>
                    {!isIncognito && (<div style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: 380, margin: "0 auto" }}>{STARTERS.map((s) => (<button key={s} onClick={() => sendMessage(s)} style={{ textAlign: "left", padding: "10px 14px", borderRadius: 10, border: `1px solid ${BORDER}`, background: PANEL, color: TEXT, fontSize: 13.5, cursor: "pointer" }}>{s}</button>))}</div>)}
                  </div>
                )}
                {currentMessages.map((m, i) => (
                  <div key={i} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                    {m.role === "assistant" ? <HorizonMark size={26} /> : <Avatar profile={profile} size={26} />}
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingTop: 3, minWidth: 0, flex: 1 }}>
                      {m.attachments && m.attachments.length > 0 && (<div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{m.attachments.map((a) => <AttachmentChip key={a.id} a={a} />)}</div>)}
                      {m.content && (m.role === "assistant"
                        ? <AssistantReplyCard text={m.content} />
                        : <div style={{ fontSize: 14.5, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{m.content}</div>)}
                    </div>
                  </div>
                ))}
                {loading && (<div style={{ display: "flex", gap: 12, alignItems: "center" }}><HorizonMark size={26} spin /><span style={{ fontSize: 13.5, color: SUBTEXT }}>MirAi is thinking…</span></div>)}
                <div ref={bottomRef} />
              </div>
            </div>
            <div style={{ padding: "14px 16px 20px", flexShrink: 0 }}>
              <div style={{ maxWidth: 720, margin: "0 auto" }}>
                {attachments.length > 0 && (<div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>{attachments.map((a) => <AttachmentChip key={a.id} a={a} onRemove={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))} />)}</div>)}
                <div style={{ display: "flex", alignItems: "flex-end", gap: 8, background: PANEL, border: `1px solid ${BORDER}`, borderRadius: 16, padding: "10px 10px 10px 12px" }}>
                  <input ref={fileInputRef} type="file" multiple style={{ display: "none" }} onChange={(e) => { if (e.target.files?.length) handleFiles(e.target.files, setAttachments); e.target.value = ""; }} />
                  <button onClick={() => fileInputRef.current?.click()} title="Attach files (images, PDFs, videos, etc.)" style={{ width: 34, height: 34, borderRadius: "50%", border: `1px solid ${BORDER}`, background: "transparent", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}><Paperclip size={15} color={SUBTEXT} /></button>
                  <textarea ref={textareaRef} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={handleKeyDown} placeholder={aiVoice.listening ? "Listening…" : "Message MirAi…"} rows={1} style={{ flex: 1, background: "transparent", border: "none", resize: "none", color: TEXT, fontSize: 14.5, fontFamily: "inherit", maxHeight: 160, padding: "6px 0" }} />
                  <MicButton voice={aiVoice} />
                  <button onClick={() => sendMessage()} disabled={loading || (!input.trim() && attachments.length === 0)} style={{ width: 34, height: 34, borderRadius: "50%", border: "none", background: (input.trim() || attachments.length) ? GRADIENT : BORDER, display: "flex", alignItems: "center", justifyContent: "center", cursor: (input.trim() || attachments.length) ? "pointer" : "default", flexShrink: 0 }}><Send size={15} color={INK} /></button>
                </div>
                <div style={{ fontSize: 10.5, color: SUBTEXT, marginTop: 6, textAlign: "center" }}>PDFs are read and videos are transcribed (audio only) by MirAi. Images and other files are noted by name. Max 15MB per file.</div>
              </div>
            </div>
          </>
        )}

        {section === "groups" && !activeGroupId && (<div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: SUBTEXT, fontSize: 14, textAlign: "center", padding: 24 }}><div><Users size={32} style={{ marginBottom: 10, opacity: 0.6 }} /><div>Create a group or join one with a code to start collaborating.</div></div></div>)}

        {section === "groups" && activeGroupId && groupData && (
          <>
            <div style={{ padding: "10px 16px", borderBottom: `1px solid ${BORDER}`, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <div style={{ fontSize: 12.5, color: SUBTEXT }}>{groupData.members.length} member{groupData.members.length !== 1 ? "s" : ""} · Host: {groupData.hostName}</div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: SUBTEXT }}>Code: <span style={{ color: TEXT, fontFamily: "monospace", letterSpacing: 1 }}>{activeGroupId}</span><button onClick={() => navigator.clipboard?.writeText(activeGroupId)} title="Copy code" style={{ background: "none", border: "none", cursor: "pointer", color: SUBTEXT, display: "flex" }}><Copy size={13} /></button></div>
            </div>
            {isHost && groupData.pending.length > 0 && (
              <div style={{ padding: "10px 16px", borderBottom: `1px solid ${BORDER}`, background: "#1B1D2A" }}>
                <div style={{ fontSize: 12, color: SUBTEXT, marginBottom: 6 }}>Pending requests</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {groupData.pending.map((p) => (
                    <div key={p.userId} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 13 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}><Avatar profile={p} size={22} /><span>{p.name}</span></div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button onClick={() => approveRequest(p.userId)} style={{ background: GRADIENT, border: "none", borderRadius: 6, width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><Check size={13} color={INK} /></button>
                        <button onClick={() => denyRequest(p.userId)} style={{ background: "transparent", border: `1px solid ${BORDER}`, borderRadius: 6, width: 26, height: 26, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><X size={13} color={SUBTEXT} /></button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {!isMember && isPending && (<div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: SUBTEXT, fontSize: 14, textAlign: "center", padding: 24 }}>Waiting for the host to approve your request…</div>)}
            {isMember && (
              <>
                <div className="mirai-scroll" style={{ flex: 1, overflowY: "auto", padding: "20px 16px" }}>
                  <div style={{ maxWidth: 720, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
                    {groupMessages.length === 0 && (<div style={{ color: SUBTEXT, fontSize: 13, textAlign: "center", marginTop: 40 }}>No messages yet. Say hello, or type <span style={{ fontFamily: "monospace" }}>/ask your question</span> to bring MirAi into the conversation.</div>)}
                    {groupMessages.map((m) => {
                      const mine = m.userId === profile.userId;
                      return (
                        <div key={m.id} style={{ display: "flex", gap: 10, alignItems: "flex-start", flexDirection: mine ? "row-reverse" : "row" }}>
                          {m.isAI ? <HorizonMark size={24} /> : <Avatar profile={m} size={24} />}
                          <div style={{ maxWidth: "75%", background: mine ? VIOLET + "22" : PANEL, border: `1px solid ${BORDER}`, borderRadius: 12, padding: "8px 12px" }}>
                            <div style={{ fontSize: 11, color: SUBTEXT, marginBottom: 2 }}>{m.name}</div>
                            {m.isAI ? (
                              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                {parseMessageSegments(m.text).map((seg, i) =>
                                  seg.type === "code"
                                    ? <CodeBlock key={i} lang={seg.lang} code={seg.content} />
                                    : (seg.content.trim() && <div key={i} style={{ fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{seg.content}</div>)
                                )}
                              </div>
                            ) : (
                              <div style={{ fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{m.text}</div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {aiThinkingInGroup && (<div style={{ display: "flex", gap: 10, alignItems: "center" }}><HorizonMark size={24} spin /><span style={{ fontSize: 12.5, color: SUBTEXT }}>MirAi is thinking…</span></div>)}
                    <div ref={groupBottomRef} />
                  </div>
                </div>
                <div style={{ padding: "14px 16px 20px", flexShrink: 0 }}>
                  <div style={{ maxWidth: 720, margin: "0 auto", display: "flex", alignItems: "flex-end", gap: 8, background: PANEL, border: `1px solid ${BORDER}`, borderRadius: 16, padding: "10px 10px 10px 16px" }}>
                    <textarea value={groupInput} onChange={(e) => setGroupInput(e.target.value)} onKeyDown={handleGroupKeyDown} placeholder={groupVoice.listening ? "Listening…" : "Message the group, or /ask MirAi…"} rows={1} style={{ flex: 1, background: "transparent", border: "none", resize: "none", color: TEXT, fontSize: 14.5, fontFamily: "inherit", maxHeight: 120, padding: "6px 0" }} />
                    <MicButton voice={groupVoice} />
                    <button onClick={() => sendGroupMessage()} disabled={!groupInput.trim()} style={{ width: 34, height: 34, borderRadius: "50%", border: "none", background: groupInput.trim() ? GRADIENT : BORDER, display: "flex", alignItems: "center", justifyContent: "center", cursor: groupInput.trim() ? "pointer" : "default", flexShrink: 0 }}><Send size={15} color={INK} /></button>
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
