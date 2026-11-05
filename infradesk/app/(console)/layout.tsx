import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentUser } from "@/lib/auth/session";

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const user = await currentUser();
  if (!user) redirect("/login");
  return children;
}
