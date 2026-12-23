# InfraDesk

InfraDesk is a self-hosted control panel for managing projects and infrastructure on a single server. It combines a Next.js panel with a server agent so you can import code, deploy applications, use terminals, and manage server resources from one place.

> Status: active development. Review the security notes and test your configuration before exposing the panel to the internet.

## What it does

- Import public or private GitHub repositories and browse or edit their files.
- Detect Next.js, Node.js, Vite/React, and Python applications; deploy the repository root or an application folder.
- Store application environment variables encrypted, run deployments, inspect output, and use per-application or global interactive terminals.
- Configure Nginx routes and Certbot certificates; manage GoDaddy DNS A records.
- Provision MySQL and PostgreSQL databases on the connected server.
- Monitor server health and manage administrators, roles, permissions, audit logs, and agent workspaces.

InfraDesk currently manages **one server**. It does not automatically provision a VPS or install Git, PM2, Nginx, Certbot, MySQL, or PostgreSQL for you.

## Architecture

```text
Browser ──> InfraDesk panel (Next.js, Prisma, Socket.IO)
                         │
                         └──> server-agent (WebSocket) ──> managed server
```

| Directory | Purpose |
| --- | --- |
| [`infradesk/`](./infradesk/) | Web panel, HTTP APIs, WebSocket server, Prisma schema and migrations |
| [`server-agent/`](./server-agent/) | Server-side agent for terminals, deployments, databases, monitoring and Nginx |

The panel stores its own data in PostgreSQL. The agent runs on the server it controls and connects back to the panel using a shared `AGENT_SECRET`. Both services are needed for server operations.

## Quick start

Requirements: Node.js 20+, npm, and PostgreSQL for the panel database. Install Git and the services you intend to manage on the target server.

1. Configure and start the panel:

   ```powershell
   cd infradesk
   npm ci
   Copy-Item .env.example .env
   # Edit .env with your own database URL and secrets.
   npx prisma generate
   npx prisma migrate deploy
   npm run db:seed
   npm run dev
   ```

2. In a second terminal, configure and start the agent:

   ```powershell
   cd server-agent
   npm ci
   Copy-Item .env.example .env
   # Set PANEL_URL and use the same AGENT_SECRET as the panel.
   npm run build
   npm start
   ```

3. Open `http://localhost:3000` and sign in with the `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` from the panel `.env`.

On Linux, use `cp .env.example .env` in each directory and set Linux paths in the agent configuration. Keep the panel and agent running as separate services in production. See the [panel guide](./infradesk/README.md) and [agent guide](./server-agent/README.md) for the configuration details.

## Before a public deployment

- Replace every example credential. Use independent, random values for `JWT_SECRET`, `AGENT_SECRET`, and `ENV_ENCRYPTION_KEY`.
- Keep both `.env` files private. Use HTTPS for the panel, restrict access to administrators, and configure your reverse proxy for Socket.IO WebSocket upgrades.
- The agent can run commands and change files on its host. Run it under a dedicated operating-system account with only the access you intend to grant.
- Back up the panel PostgreSQL database and the agent's project directory before upgrades. Apply migrations with `npx prisma migrate deploy`.
- Agent workspace downloads contain a bearer token. Store them privately and revoke them from the panel if exposed.

The root [`.gitignore`](./.gitignore) allows only the two source packages and repository documentation. Cloned GitHub repositories, deployment output, credentials, dependencies, and local runtime files stay outside Git. Verify `git status` before every push.

## Contributing and security

Contributions are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a pull request. Please report security issues using [SECURITY.md](./SECURITY.md), not a public issue.

## License and credit

Copyright © 2026 Akash Meena. InfraDesk is available under the [MIT License](./LICENSE). You may use, copy, and modify the code, including in commercial projects, provided you retain the copyright and license notice in copies or substantial portions of the software. See the license for the exact terms.
