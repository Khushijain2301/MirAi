// Server-side only. The Groq API key never reaches the browser.
// Groq's API is OpenAI-compatible: POST /openai/v1/chat/completions
// with a Bearer token and a "messages" array of {role, content}.
const GROQ_MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

async function callGroq({ system, messages, maxTokens = 1000 }) {
  const body = {
    model: GROQ_MODEL,
    max_tokens: maxTokens,
    messages: [{ role: "system", content: system }, ...messages],
  };

  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Groq API error ${response.status}: ${errText}`);
  }

  const data = await response.json();
  return data?.choices?.[0]?.message?.content?.trim() || "Sorry, I couldn't generate a response.";
}

// Turns a stored message row (content + attachments JSON) into plain text
// for Groq. PDFs and videos are enriched with extracted text/transcript by
// attachments.js before this is ever called (see routes/chats.js). Images
// still can't be read by a standard text-only Groq model, so those (and
// anything else without extracted content) are passed as a filename note.
function toApiContent(row) {
  const atts = row.attachments ? JSON.parse(row.attachments) : [];
  const parts = [row.content].filter(Boolean);
  atts.forEach((a) => {
    if (a.kind === "pdf" && a.extractedText) {
      parts.push(`[PDF attached: ${a.name}]\n${a.extractedText}`);
    } else if (a.kind === "video" && a.transcript) {
      parts.push(`[Video attached: ${a.name} — audio transcript below (visual content is not analyzed)]\n${a.transcript}`);
    } else if (a.kind === "video" && !a.transcript) {
      parts.push(`[Attached video: ${a.name} — couldn't be transcribed]`);
    } else if (a.kind === "pdf" && !a.extractedText) {
      parts.push(`[Attached pdf: ${a.name} — couldn't extract any text (it may be a scanned image PDF)]`);
    } else {
      parts.push(`[Attached ${a.kind}: ${a.name}]`);
    }
  });
  return parts.join("\n\n") || row.content || "";
}

module.exports = { callGroq, toApiContent };
