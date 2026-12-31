import React, { Suspense } from "react";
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
  const isClosedGuestOwnProject =
    user.role === "EXTERNE" &&
    access.project &&
    access.project.id === user.guestProjectId &&
    access.isClosed;
  const isInternalOverview = user.role !== "EXTERNE" && Boolean(access.project);
  if (!access.project || (!access.canView && !isClosedGuestOwnProject && !isInternalOverview)) {
    notFound();
  }
  return (
    <Suspense fallback={null}>
      <ProjectDetailClient />
    </Suspense>
  );
}
