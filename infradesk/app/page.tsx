import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentUser } from "@/lib/auth/session";
import { landingPathForUser } from "@/lib/auth/permissions";

export default async function Home() {
  await connection();
  const user = await currentUser();
  redirect(user ? landingPathForUser(user) : "/login");
}
