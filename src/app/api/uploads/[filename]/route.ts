import { NextRequest, NextResponse } from "next/server";
import { getProjectAccess, requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readUploadedFile } from "@/lib/uploads";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  const { filename } = await context.params;
  if (!filename || filename.includes("..") || filename.includes("/") || filename.includes("\\")) {
    return NextResponse.json({ error: "Nom de fichier invalide." }, { status: 400 });
  }

  if (auth.user.role === "EXTERNE") {
    if (!auth.user.guestProjectId) {
      return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
    }
    const access = await getProjectAccess(auth.user, auth.user.guestProjectId);
    if (!access.canView) {
      return NextResponse.json({ error: "Projet clôturé : accès fermé." }, { status: 403 });
    }
    const fileUrl = `/api/uploads/${filename}`;
    const [inRes, inMsg] = await Promise.all([
      prisma.resource.findFirst({
        where: { projectId: auth.user.guestProjectId, fileUrl },
        select: { id: true },
      }),
      prisma.message.findFirst({
        where: {
          deletedAt: null,
          channel: { projectId: auth.user.guestProjectId },
          attachments: { contains: fileUrl },
        },
        select: { id: true },
      }),
    ]);
    if (!inRes && !inMsg) {
      return NextResponse.json({ error: "Accès refusé à ce fichier." }, { status: 403 });
    }
  }

  const file = await readUploadedFile(filename);
  if (!file) {
    return NextResponse.json({ error: "Fichier introuvable." }, { status: 404 });
  }

  const forceDownload = req.nextUrl.searchParams.get("download") === "1";
  const safeAsciiName = file.originalName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
  const encodedName = encodeURIComponent(file.originalName);
  const dispositionType = forceDownload || !file.inline ? "attachment" : "inline";

  const data = new Uint8Array(file.buffer);
  const total = data.byteLength;
  const headers: Record<string, string> = {
    "Content-Type": file.contentType,
    "Content-Disposition": `${dispositionType}; filename="${safeAsciiName}"; filename*=UTF-8''${encodedName}`,
    "Cache-Control": "private, max-age=86400, immutable",
    "X-Content-Type-Options": "nosniff",
    "Accept-Ranges": "bytes",
  };
  if (file.contentType.startsWith("text/html")) {
    headers["Content-Security-Policy"] = "sandbox; default-src 'none'";
  }

  // Support HTTP Range requests so HTML5 <audio> seeks cleanly on Safari / Chrome / Firefox
  const rangeHeader = req.headers.get("range");
  if (rangeHeader && total > 0 && dispositionType === "inline") {
    const match = rangeHeader.match(/^bytes=(\d*)-(\d*)$/);
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
      if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end && start < total) {
        const chunk = data.slice(start, end + 1);
        headers["Content-Range"] = `bytes ${start}-${end}/${total}`;
        headers["Content-Length"] = String(chunk.byteLength);
        return new NextResponse(chunk, { status: 206, headers });
      }
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${total}` },
      });
    }
  }

  headers["Content-Length"] = String(total);
  return new NextResponse(data, { status: 200, headers });
}
