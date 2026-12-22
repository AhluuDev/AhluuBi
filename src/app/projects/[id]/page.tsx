import React from "react";
import { notFound } from "next/navigation";
import { getCurrentUser, getProjectAccess } from "@/lib/auth";
import { ProjectDetailClient } from "@/components/ProjectDetailClient";

export const dynamic = "force-dynamic";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    notFound();
  }
  const { id } = await params;
  const access = await getProjectAccess(user, id);
  if (!access.project || !access.canView) {
    notFound();
  }
  return <ProjectDetailClient />;
}
