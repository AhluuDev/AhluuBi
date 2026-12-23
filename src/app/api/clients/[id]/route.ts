import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireClientAccess } from "@/lib/auth";
import { safeErrorResponse } from "@/lib/services";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireClientAccess();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;

  const client = await prisma.client.findUnique({
    where: { id },
    include: {
      assignedTo: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } },
      projects: { select: { id: true, name: true, status: true, category: true, dueDate: true } },
      interactions: {
        include: { author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } } },
        orderBy: { occurredAt: "desc" },
      },
      documents: { orderBy: { issuedAt: "desc" } },
    },
  });
  if (!client) return NextResponse.json({ error: "Client introuvable." }, { status: 404 });
  return NextResponse.json({ client });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireClientAccess();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;

  try {
    const body = await req.json();

    if (body.addInteraction) {
      const interaction = await prisma.clientInteraction.create({
        data: {
          clientId: id,
          authorId: auth.user.id,
          type: body.addInteraction.type || "NOTE",
          summary: String(body.addInteraction.summary || "").trim(),
          occurredAt: body.addInteraction.occurredAt
            ? new Date(body.addInteraction.occurredAt)
            : new Date(),
        },
        include: { author: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } } },
      });
      return NextResponse.json({ interaction }, { status: 201 });
    }

    if (body.addDocument) {
      const doc = await prisma.clientDocument.create({
        data: {
          clientId: id,
          type: body.addDocument.type || "DEVIS",
          title: String(body.addDocument.title || "").trim(),
          reference: body.addDocument.reference || null,
          amount: Number(body.addDocument.amount || 0),
          currency: body.addDocument.currency || "XOF",
          status: body.addDocument.status || "BROUILLON",
          dueAt: body.addDocument.dueAt ? new Date(body.addDocument.dueAt) : null,
        },
      });
      return NextResponse.json({ document: doc }, { status: 201 });
    }

    if (body.updateDocumentStatus) {
      const doc = await prisma.clientDocument.update({
        where: { id: body.updateDocumentStatus.id },
        data: { status: body.updateDocumentStatus.status },
      });
      return NextResponse.json({ document: doc });
    }

    if (body.name !== undefined && !String(body.name).trim()) {
      return NextResponse.json({ error: "Le nom du contact est requis." }, { status: 400 });
    }
    if (
      body.status !== undefined &&
      !["PROSPECT", "ACTIF", "ANCIEN"].includes(String(body.status))
    ) {
      return NextResponse.json({ error: "Statut invalide." }, { status: 400 });
    }

    const client = await prisma.client.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
        ...(body.company !== undefined ? { company: String(body.company).trim() } : {}),
        ...(body.email !== undefined ? { email: body.email ? String(body.email).trim() : null } : {}),
        ...(body.phone !== undefined ? { phone: body.phone ? String(body.phone).trim() : null } : {}),
        ...(body.address !== undefined ? { address: String(body.address) } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.needs !== undefined ? { needs: String(body.needs) } : {}),
        ...(body.notes !== undefined ? { notes: String(body.notes) } : {}),
      },
    });
    return NextResponse.json({ client });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireClientAccess();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;

  try {
    const existing = await prisma.client.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Client introuvable." }, { status: 404 });
    }
    await prisma.client.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
