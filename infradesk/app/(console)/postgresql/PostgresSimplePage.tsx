"use client";

import { DatabaseProvisioningPage } from "@/components/databases/DatabaseProvisioningPage";

export function PostgresSimplePage() {
  return <DatabaseProvisioningPage provider="POSTGRESQL" />;
}
