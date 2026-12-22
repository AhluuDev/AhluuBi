import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireClientAccess } from "@/lib/auth";
import { safeErrorResponse } from "@/lib/services";

export async function GET(req: NextRequest) {
  const auth = await requireClientAccess();
  if ("error" in auth) return auth.error;

  const status = req.nextUrl.searchParams.get("status") || undefined;
  const q = (req.nextUrl.searchParams.get("q") || "").trim();

  const clients = await prisma.client.findMany({
    where: {
      ...(status ? { status } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q } },
              { company: { contains: q } },
              { email: { contains: q } },
              { needs: { contains: q } },
            ],
          }
        : {}),
    },
    include: {
      assignedTo: { select: { id: true, fullName: true, pseudo: true, avatarColor: true } },
      projects: { select: { id: true, name: true, status: true, category: true } },
      documents: { select: { id: true, type: true, amount: true, currency: true, status: true } },
      _count: { select: { interactions: true, projects: true, documents: true } },
    },
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
  });

  return NextResponse.json({ clients });
}

const createClientSchema = z.object({
  name: z.string().min(2, "Nom du client requis.").max(100),
  company: z.string().max(120).optional(),
  email: z.string().email("Email invalide.").nullable().optional().or(z.literal("")),
  phone: z.string().max(40).nullable().optional(),
  address: z.string().max(250).optional(),
  status: z.enum(["PROSPECT", "ACTIF", "ANCIEN"]).default("PROSPECT"),
  needs: z.string().max(1500).optional(),
  notes: z.string().max(1500).optional(),
  assignedToId: z.string().nullable().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireClientAccess();
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = createClientSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }

    const client = await prisma.client.create({
      data: {
        name: parsed.data.name.trim(),
        company: parsed.data.company?.trim() || "",
        email: parsed.data.email || null,
        phone: parsed.data.phone || null,
        address: parsed.data.address?.trim() || "",
        status: parsed.data.status,
        needs: parsed.data.needs?.trim() || "",
        notes: parsed.data.notes?.trim() || "",
        assignedToId: parsed.data.assignedToId || auth.user.id,
      },
      include: {
        assignedTo: { select: { id: true, fullName: true, pseudo: true } },
      },
    });
    return NextResponse.json({ client }, { status: 201 });
  } catch (err) {
    const e = safeErrorResponse(err);
    return NextResponse.json({ error: e.error }, { status: e.status });
  }
}
