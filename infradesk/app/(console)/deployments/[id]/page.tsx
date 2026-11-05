import { redirect } from "next/navigation";

export default async function LegacyDeploymentDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/applications/${id}`);
}
