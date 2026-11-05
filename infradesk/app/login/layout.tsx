import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentUser } from "@/lib/auth/session";
import { landingPathForUser } from "@/lib/auth/permissions";

export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const user = await currentUser();
  if (user) redirect(landingPathForUser(user));
  return children;
}
