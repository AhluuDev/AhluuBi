import React from "react";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { CommunityClient } from "@/components/CommunityClient";

export const dynamic = "force-dynamic";

export default async function CommunityPage() {
  const user = await getCurrentUser();
  if (!user || (!user.isCommunityManager && user.role !== "ADMIN")) {
    notFound();
  }
  return <CommunityClient />;
}
