import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { saveUploadedFile, UploadValidationError } from "@/lib/uploads";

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
