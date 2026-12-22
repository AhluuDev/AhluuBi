import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { readUploadedFile } from "@/lib/uploads";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  const { filename } = await context.params;
  if (!filename || filename.includes("..") || filename.includes("/") || filename.includes("\\")) {
    return NextResponse.json({ error: "Nom de fichier invalide." }, { status: 400 });
  }

  const file = await readUploadedFile(filename);
  if (!file) {
    return NextResponse.json({ error: "Fichier introuvable." }, { status: 404 });
  }

  const forceDownload = req.nextUrl.searchParams.get("download") === "1";
  const safeAsciiName = file.originalName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
  const encodedName = encodeURIComponent(file.originalName);
  const dispositionType = forceDownload || !file.inline ? "attachment" : "inline";

  const headers: Record<string, string> = {
    "Content-Type": file.contentType,
    "Content-Disposition": `${dispositionType}; filename="${safeAsciiName}"; filename*=UTF-8''${encodedName}`,
    "Cache-Control": "private, max-age=86400, immutable",
    "X-Content-Type-Options": "nosniff",
  };
  if (file.contentType.startsWith("text/html")) {
    headers["Content-Security-Policy"] = "sandbox; default-src 'none'";
  }

  return new NextResponse(new Uint8Array(file.buffer), {
    status: 200,
    headers,
  });
}
