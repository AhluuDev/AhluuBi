import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { readUploadedFile } from "@/lib/uploads";

export async function GET(
  _req: NextRequest,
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

  const safeDownloadName = file.originalName.replace(/[\r\n"]/g, "_");
  const headers: Record<string, string> = {
    "Content-Type": file.contentType,
    "Cache-Control": "private, max-age=86400, immutable",
    "X-Content-Type-Options": "nosniff",
  };
  if (!file.inline) {
    headers["Content-Disposition"] = `attachment; filename="${safeDownloadName}"`;
  }

  return new NextResponse(new Uint8Array(file.buffer), {
    status: 200,
    headers,
  });
}
