import { AgentWorkspacePage } from "@/components/agent/AgentWorkspacePage";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentUser } from "@/lib/auth/session";
import { hasPermission, landingPathForUser } from "@/lib/auth/permissions";

export default async function AgentPage() {
  await connection();
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!hasPermission(user, "agent.workspace.manage")) redirect(landingPathForUser(user));
  return <AgentWorkspacePage />;
}
