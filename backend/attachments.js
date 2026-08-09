// Turns attachments MirAi's text model can't natively read (PDFs, videos)
// into text it CAN read — PDF text extraction and video audio transcription.
// Runs once, when a message is first sent, and the result is stored in the
// DB so we never have to redo this work on every later request.
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const ffmpegPath = require("ffmpeg-static");
const ffmpeg = require("fluent-ffmpeg");

if (ffmpegPath) ffmpeg.setFfmpegPath(ffmpegPath);

const PDF_TEXT_LIMIT = 6000; // chars fed to the model, keeps context small
const TRANSCRIPT_LIMIT = 6000;

function truncate(text, limit) {
  return text.length > limit ? text.slice(0, limit) + "\n…[truncated]" : text;
}

async function extractPdfText(base64) {
  const pdfParse = require("pdf-parse");
  const buffer = Buffer.from(base64, "base64");
  const data = await pdfParse(buffer);
  const text = (data.text || "").trim();
  return text ? truncate(text, PDF_TEXT_LIMIT) : "";
}

// Extracts the audio track with ffmpeg, then sends it to Groq's
// Whisper-compatible transcription endpoint. Video *frames* still aren't
// understood — only spoken/audio content is — see attachmentNote() below.
async function transcribeVideo(base64, mimeType) {
  const stamp = Date.now() + "-" + Math.random().toString(36).slice(2);
  const ext = (mimeType.split("/")[1] || "mp4").split(";")[0];
  const videoPath = path.join(os.tmpdir(), `mirai-${stamp}.${ext}`);
  const audioPath = path.join(os.tmpdir(), `mirai-${stamp}.mp3`);

  try {
    await fs.writeFile(videoPath, Buffer.from(base64, "base64"));

    await new Promise((resolve, reject) => {
      ffmpeg(videoPath)
        .noVideo()
        .audioCodec("libmp3lame")
        .format("mp3")
        .on("end", resolve)
        .on("error", reject)
        .save(audioPath);
    });

    const audioBuffer = await fs.readFile(audioPath);
    const form = new FormData();
    form.append("file", new Blob([audioBuffer], { type: "audio/mpeg" }), "audio.mp3");
    form.append("model", "whisper-large-v3");

    const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body: form,
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new Error(`Whisper transcription error ${response.status}: ${errText}`);
    }
    const data = await response.json();
    const text = (data.text || "").trim();
    return text ? truncate(text, TRANSCRIPT_LIMIT) : "";
  } finally {
    await fs.unlink(videoPath).catch(() => {});
    await fs.unlink(audioPath).catch(() => {});
  }
}

// Runs once per attachment on the way in. For pdf/video we replace the raw
// base64 (no longer needed once we have the extracted text) with the
// extracted text/transcript, to keep the database small.
async function enrichAttachments(attachments) {
  const out = [];
  for (const a of attachments || []) {
    if (a.kind === "pdf" && a.base64) {
      const { base64, dataUrl, ...rest } = a;
      try {
        rest.extractedText = await extractPdfText(base64);
      } catch (e) {
        console.error("PDF extraction failed:", e.message);
        rest.extractError = true;
      }
      out.push(rest);
    } else if (a.kind === "video" && a.base64) {
      const { base64, dataUrl, ...rest } = a;
      try {
        rest.transcript = await transcribeVideo(base64, a.mimeType);
      } catch (e) {
        console.error("Video transcription failed:", e.message);
        rest.transcribeError = true;
      }
      out.push(rest);
    } else {
      out.push(a);
    }
  }
  return out;
}

module.exports = { enrichAttachments };
