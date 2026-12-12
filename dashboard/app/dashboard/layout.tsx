import React from "react";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { isBotOwner } from "@/lib/admin";
import DashboardShell from "@/components/dashboard/dashboard-shell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession(authOptions);
  const botOwner = isBotOwner(session?.user?.id);

  return <DashboardShell botOwner={botOwner}>{children}</DashboardShell>;
}
