import path from "path";
import crypto from "crypto";
import fs from "fs/promises";
import { prisma } from "./prisma";

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
]);

const ALLOWED_AUDIO_TYPES = new Set([
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/aac",
  "audio/flac",
]);

const ALLOWED_DOC_TYPES = new Set([
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/csv",
  "text/html",
  "application/json",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/zip",
  "application/x-zip-compressed",
]);

const INLINE_SAFE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/aac",
  "audio/flac",
]);

const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".csv": "text/csv",
  ".html": "text/html",
  ".htm": "text/html",
  ".json": "application/json",
  ".webm": "audio/webm",
  ".ogg": "audio/ogg",
  ".oga": "audio/ogg",
  ".opus": "audio/ogg",
  ".m4a": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".aac": "audio/aac",
  ".flac": "audio/flac",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".zip": "application/zip",
};

const MAX_SERVERLESS_SIZE = 4 * 1024 * 1024; // Vercel serverless request limit is ~4.5 Mo
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const MAX_DOC_SIZE = 10 * 1024 * 1024;

let tableReady = false;

export class UploadValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function getUploadDir(): string {
  return path.resolve(process.cwd(), process.env.UPLOAD_DIR || "./uploads");
}

export function isInlineSafeMime(mimeType: string): boolean {
  return INLINE_SAFE_TYPES.has(mimeType.split(";")[0].trim().toLowerCase());
}

/**
 * Ensure UploadedFile table exists on PostgreSQL deployments even before manual db push.
 */
async function ensureUploadedFileTable(): Promise<void> {
  if (tableReady) return;
  const dbUrl = process.env.DATABASE_URL || "";
  if (dbUrl.startsWith("postgres://") || dbUrl.startsWith("postgresql://")) {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "UploadedFile" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "storedName" TEXT NOT NULL UNIQUE,
        "originalName" TEXT NOT NULL,
        "mimeType" TEXT NOT NULL,
        "size" INTEGER NOT NULL,
        "data" BYTEA NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
  }
  tableReady = true;
}

export async function saveUploadedFile(file: File): Promise<{
  storedName: string;
  originalName: string;
  url: string;
  size: number;
  mimeType: string;
}> {
  const rawExt = path.extname(file.name).toLowerCase().replace(/[^a-z0-9.]/g, "");
  // Strip MIME codec params emitted by MediaRecorder (e.g. "audio/webm;codecs=opus")
  let mimeType = (file.type || "").split(";")[0].toLowerCase().trim();
  if (!mimeType || mimeType === "application/octet-stream") {
    mimeType = MIME_BY_EXT[rawExt] || "application/octet-stream";
  }

  const isImage = ALLOWED_IMAGE_TYPES.has(mimeType);
  const isAudio = ALLOWED_AUDIO_TYPES.has(mimeType);
  const isDoc = ALLOWED_DOC_TYPES.has(mimeType);

  if (!isImage && !isAudio && !isDoc) {
    throw new UploadValidationError(
      `Type de fichier non autorisé (${mimeType}). Formats acceptés : images (JPG, PNG, GIF, WebP), audio/vocaux (WebM, OGG, M4A, MP3, WAV), PDF, HTML, documents Office, texte, ZIP.`
    );
  }

  const isServerless = Boolean(process.env.VERCEL);
  const maxSize = isServerless
    ? MAX_SERVERLESS_SIZE
    : isImage || isAudio
    ? MAX_IMAGE_SIZE
    : MAX_DOC_SIZE;

  if (file.size > maxSize) {
    throw new UploadValidationError(
      isServerless
        ? "Fichier trop volumineux (max 4 Mo). Utilisez un lien Google Drive pour les gros fichiers."
        : isImage
        ? "Image trop volumineuse (max 5 Mo)."
        : "Document trop volumineux (max 10 Mo). Utilisez un lien Google Drive pour les gros fichiers.",
      413
    );
  }

  const normalizedMime = mimeType === "application/x-zip-compressed" ? "application/zip" : mimeType;
  const storedName = `${crypto.randomUUID()}${rawExt || ""}`;
  const originalName = path.basename(file.name).slice(0, 180) || storedName;
  const bytes = new Uint8Array(await file.arrayBuffer());

  await ensureUploadedFileTable();
  await prisma.uploadedFile.create({
    data: {
      storedName,
      originalName,
      mimeType: normalizedMime,
      size: file.size,
      data: bytes,
    },
  });

  return {
    storedName,
    originalName,
    url: `/api/uploads/${storedName}`,
    size: file.size,
    mimeType: normalizedMime,
  };
}

export async function readUploadedFile(storedName: string): Promise<{
  buffer: Buffer;
  contentType: string;
  originalName: string;
  inline: boolean;
} | null> {
  if (!storedName || storedName.includes("..") || storedName.includes("/") || storedName.includes("\\")) {
    return null;
  }

  try {
    await ensureUploadedFileTable();
    const record = await prisma.uploadedFile.findUnique({
      where: { storedName },
      select: { data: true, mimeType: true, originalName: true },
    });
    if (record) {
      const safeMime =
        ALLOWED_IMAGE_TYPES.has(record.mimeType) ||
        ALLOWED_AUDIO_TYPES.has(record.mimeType) ||
        ALLOWED_DOC_TYPES.has(record.mimeType)
          ? record.mimeType
          : "application/octet-stream";
      const contentType = safeMime.startsWith("text/") ? `${safeMime}; charset=utf-8` : safeMime;
      return {
        buffer: Buffer.from(record.data),
        contentType,
        originalName: record.originalName,
        inline: isInlineSafeMime(safeMime),
      };
    }
  } catch (err) {
    console.error("readUploadedFile DB error:", err);
  }

  // Fallback for legacy files stored on local disk in non-serverless environments
  if (!process.env.VERCEL) {
    const filePath = resolveSafeUploadPath(storedName);
    if (!filePath) return null;
    try {
      const buffer = await fs.readFile(filePath);
      const ext = path.extname(storedName).toLowerCase();
      const rawMime = MIME_BY_EXT[ext] || "application/octet-stream";
      const contentType = rawMime.startsWith("text/") ? `${rawMime}; charset=utf-8` : rawMime;
      return {
        buffer,
        contentType,
        originalName: storedName,
        inline: isInlineSafeMime(rawMime),
      };
    } catch {
      return null;
    }
  }

  return null;
}

export function resolveSafeUploadPath(storedName: string): string | null {
  if (!storedName || storedName.includes("..") || storedName.includes("/") || storedName.includes("\\")) {
    return null;
  }
  const uploadDir = getUploadDir();
  const resolved = path.resolve(uploadDir, storedName);
  if (!resolved.startsWith(uploadDir + path.sep)) return null;
  return resolved;
}
