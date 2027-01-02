import { NextRequest, NextResponse } from "next/server";
import { getProjectAccess, requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { saveUploadedFile, UploadValidationError } from "@/lib/uploads";

export async function POST(req: NextRequest) {
  const auth = await requireUser({ allowExternal: true });
  if ("error" in auth) return auth.error;

  if (auth.user.role === "EXTERNE") {
    if (auth.user.guestHackathonId) {
      const hackathon = await prisma.hackathon.findUnique({
        where: { id: auth.user.guestHackathonId },
        select: { status: true },
      });
      if (!hackathon || hackathon.status === "TERMINE") {
        return NextResponse.json({ error: "Hackathon terminé : envoi désactivé." }, { status: 403 });
      }
    } else if (auth.user.guestProjectId) {
      const access = await getProjectAccess(auth.user, auth.user.guestProjectId);
      if (!access.canEdit) {
        return NextResponse.json({ error: "Projet clôturé : envoi désactivé." }, { status: 403 });
      }
    } else {
      return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
    }
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "Aucun fichier fourni." }, { status: 400 });
    }
    const saved = await saveUploadedFile(file);
    return NextResponse.json({ file: saved }, { status: 201 });
  } catch (err) {
    if (err instanceof UploadValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("Upload error:", err);
    return NextResponse.json(
      { error: "Impossible d’enregistrer le fichier pour le moment. Réessayez ou utilisez un lien Google Drive." },
      { status: 500 }
    );
  }
}
