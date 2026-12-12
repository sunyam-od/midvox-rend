import React from "react";
import { requireBotOwner } from "@/lib/dashboard-access";
import { AdminContent } from "@/components/dashboard/admin-content";

export default async function AdminPage() {
  await requireBotOwner();
  return <AdminContent canManageOwnerLogins />;
}


