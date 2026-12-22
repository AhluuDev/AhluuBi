import path from "path";
import crypto from "crypto";
import fs from "fs/promises";

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
]);

const ALLOWED_DOC_TYPES = new Set([
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/zip",
]);

const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5 Mo (CDC §6.3)
const MAX_DOC_SIZE = 10 * 1024 * 1024; // 10 Mo (CDC §6.3)

export function getUploadDir(): string {
  return path.resolve(process.cwd(), process.env.UPLOAD_DIR || "./uploads");
}

export async function saveUploadedFile(file: File): Promise<{
  storedName: string;
  originalName: string;
  url: string;
  size: number;
  mimeType: string;
}> {
  const mimeType = file.type || "application/octet-stream";
  const isImage = ALLOWED_IMAGE_TYPES.has(mimeType);
  const isDoc = ALLOWED_DOC_TYPES.has(mimeType);

  if (!isImage && !isDoc) {
    throw new Error(
      `Type de fichier non autorisé (${mimeType}). Formats acceptés : images (JPG, PNG, GIF, WebP), PDF, documents Office, texte, ZIP.`
    );
  }

  const maxSize = isImage ? MAX_IMAGE_SIZE : MAX_DOC_SIZE;
  if (file.size > maxSize) {
    throw new Error(
      isImage
        ? "Image trop volumineuse (max 5 Mo)."
        : "Document trop volumineux (max 10 Mo). Utilisez un lien Google Drive pour les gros fichiers."
    );
  }

  const rawExt = path.extname(file.name).toLowerCase().replace(/[^a-z0-9.]/g, "");
  const storedName = `${crypto.randomUUID()}${rawExt || ""}`;
  const uploadDir = getUploadDir();
  await fs.mkdir(uploadDir, { recursive: true });

  const buffer = Buffer.from(await file.arrayBuffer());
  const fullPath = path.join(uploadDir, storedName);
  await fs.writeFile(fullPath, buffer);

  return {
    storedName,
    originalName: path.basename(file.name).slice(0, 180),
    url: `/api/uploads/${storedName}`,
    size: file.size,
    mimeType,
  };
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
