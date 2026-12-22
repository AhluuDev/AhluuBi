import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { saveUploadedFile } from "@/lib/uploads";

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "Aucun fichier fourni." }, { status: 400 });
    }
    const saved = await saveUploadedFile(file);
    return NextResponse.json({ file: saved }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur lors de l'envoi du fichier.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
