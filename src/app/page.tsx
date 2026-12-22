import React from "react";
import { getCurrentUser } from "@/lib/auth";
import { DashboardClient } from "@/components/DashboardClient";
import { SplashScreen } from "@/components/SplashScreen";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (user) {
    return <DashboardClient />;
  }
  return <SplashScreen redirectTo="/login" durationMs={3000} />;
}
