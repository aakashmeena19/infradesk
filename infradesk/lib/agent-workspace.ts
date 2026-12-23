type WorkspaceInput = {
  baseUrl: string;
  token: string;
  expiresAt: Date;
  administratorName: string;
};

export function agentWorkspaceFiles(input: WorkspaceInput) {
  const expiresAt = input.expiresAt.toISOString();
  const baseUrl = input.baseUrl.replace(/\/$/, "");
  return {
    ".gitignore": "# This directory contains a credential. Never commit it.\nauth.json\n.env\n",
    "auth.json": `${JSON.stringify({
      version: 1,
      type: "infradesk-agent-workspace",
      baseUrl,
      token: input.token,
      expiresAt,
    }, null, 2)}\n`,
    "README.md": `# InfraDesk agent workspace\n\nThis workspace lets a local coding agent operate InfraDesk on behalf of **${input.administratorName}**.\n\n- Open this directory in your coding agent and ask it to read \`PROJECT_CONTEXT.md\`, \`TOOLS.md\`, and \`API.md\`.\n- The credential in \`auth.json\` is sensitive. Do not commit, upload, paste, or share it.\n- The token expires at **${expiresAt}**. It is checked against the administrator's current account and role on every request. Disabling the admin, changing their role, or revoking this workspace immediately blocks it.\n- Re-create the workspace from InfraDesk to revoke and replace this credential.\n\n## Connecting\n\nRead \`auth.json\`, then authenticate REST requests with:\n\n\`Authorization: Bearer <token>\`\n\nFor server commands, deployment, database provisioning, and live output, use Socket.IO as documented in \`API.md\`.\n`,
    "PROJECT_CONTEXT.md": `# InfraDesk context\n\nInfraDesk is a single-server control panel. It manages repositories, application deployments, server terminals, DNS, databases, Nginx routing, monitoring, roles and audit logs.\n\nThe connected server agent performs commands on the server. This workspace is a browser/client credential for an administrator; it never includes the server-agent secret, database credentials, private repository credentials, or session cookie.\n\nYour access is limited by the administrator's **current** InfraDesk role. Treat every response as authoritative and surface permission errors to the user.\n`,
    "TOOLS.md": `# Available operations\n\nUse only the actions permitted by the live administrator role.\n\n| Area | Required permission | Examples |\n| --- | --- | --- |\n| Dashboard | \`dashboard.view\` | Read platform overview |\n| Monitoring | \`monitoring.view\` | Read server health and metrics |\n| Global terminal | \`terminal.execute\` | Run/interrupt server shell commands |\n| DNS | \`dns.view\` / \`dns.manage\` | Read or create/update/delete records |\n| Databases | \`databases.view\` / \`databases.manage\` | Inventory, create, delete MySQL/PostgreSQL databases |\n| Repositories | \`projects.view\`, \`projects.create\`, \`projects.update\`, \`projects.delete\` | Clone, browse, edit and remove repositories |\n| Applications | \`projects.deploy\`, \`projects.terminal\` | Deploy, control apps and use folder terminals |\n| Nginx / SSL | \`nginx.manage\` | Publish routes and issue certificates |\n| Audit history | \`audit_logs.view\` | Read audit logs |\n| Administration | Super Admin only | Manage administrators and reusable roles |\n\nEvery server-changing operation should be confirmed with the person controlling the agent.\n`,
    "tools/manifest.json": `${JSON.stringify({
      version: 1,
      transport: "socket.io websocket",
      authentication: "auth.json token as socket auth.agentToken or HTTP Bearer token",
      operations: [
        { name: "server_terminal", permission: "terminal.execute", events: ["terminal:input", "terminal:interrupt"] },
        { name: "monitoring", permission: "monitoring.view", events: ["monitoring:subscribe"] },
        { name: "databases", permission: "databases.view/databases.manage", events: ["database:inventory", "database:create", "postgresql:create", "database:delete"] },
        { name: "repositories", permission: "projects.view/projects.create/projects.update/projects.delete", events: ["repository:import", "repository:tree", "repository:file-read", "repository:file-save", "repository:delete"] },
        { name: "applications", permission: "projects.deploy/projects.terminal", events: ["project:deploy", "project:control", "app-terminal:open", "app-terminal:input", "app-terminal:interrupt"] },
        { name: "nginx_ssl", permission: "nginx.manage", events: ["domain:deploy", "ssl:issue"] },
      ],
    }, null, 2)}\n`,
    "API.md": `# InfraDesk agent protocol\n\nBase URL: \`${baseUrl}\`\n\n## Authentication\n\nLoad \`auth.json\`. For HTTP requests send:\n\n\`Authorization: Bearer <token>\`\n\nA 401 means the workspace expired, was revoked, or its administrator is inactive. A 403 means the administrator's current role lacks the returned \`requiredPermission\`.\n\n## REST API\n\nThe same bearer token works with the panel REST routes. Use the live role permissions shown by \`GET /api/agent-workspace/access\`.\n\n| Area | Routes |\n| --- | --- |\n| Overview | \`GET /api/dashboard\`, \`GET /api/monitoring\` |\n| DNS | \`GET/POST/DELETE /api/dns/records\`, \`GET /api/dns/domains\` |\n| Data | \`GET /api/databases\` |\n| Repositories | \`GET /api/repositories\`, \`POST /api/repositories/:id/applications\` |\n| Applications | \`GET/PATCH /api/projects/:id\`, \`GET/POST/DELETE /api/projects/:id/environment\` |\n| Administration | \`GET/POST/PATCH /api/admin\`, \`PATCH /api/admin/:id/status\`, \`GET/POST/PATCH/DELETE /api/roles\`, \`GET /api/admin-logs\` |\n\nFor mutating requests send JSON and the bearer token. Browser CSRF checks remain enabled; bearer requests are separately authenticated.\n\n## Realtime control\n\nConnect with Socket.IO to \`${baseUrl}\` using WebSocket transport and pass:\n\n\`auth: { agentToken: token }\`\n\nThe event contract matches the InfraDesk browser controls. Important client events include:\n\n- \`terminal:input\` / \`terminal:interrupt\` → outputs: \`terminal:output\`, \`terminal:error\`\n- \`repository:import\`, \`repository:tree\`, \`repository:file-read\`, \`repository:file-save\`, \`repository:delete\`\n- \`project:deploy\`, \`project:control\`, \`app-terminal:open\`, \`app-terminal:input\`, \`app-terminal:interrupt\`\n- \`database:create\`, \`postgresql:create\`, \`database:delete\`, \`database:inventory\`\n- \`domain:deploy\`, \`ssl:issue\`\n\nListen for each matching \`*:result\`, \`*:output\`, status, and error event. The server revalidates the token and permission before every action.\n\n## Audit trail\n\nActions made through this workspace are recorded as \`${input.administratorName} via agent workspace\` in InfraDesk audit logs.\n`,
    "examples/check-access.mjs": `import { readFile } from "node:fs/promises";\n\nconst auth = JSON.parse(await readFile(new URL("../auth.json", import.meta.url)));\nconst response = await fetch(\`${baseUrl}/api/agent-workspace/access\`, {\n  headers: { authorization: \`Bearer \${auth.token}\` },\n});\nconsole.log(await response.json());\n`,
  };
}
