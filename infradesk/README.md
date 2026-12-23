# InfraDesk panel

This package is the web panel in the [InfraDesk monorepo](../README.md). The [server agent](../server-agent/README.md) is included in the same repository and runs as a separate process.

InfraDesk is a self-hosted control panel for operating one server without repeatedly logging in over SSH or RDP. It manages repositories, deployments, terminals, databases, DNS, Nginx/SSL, monitoring, audit logs, and role-based access control.

> InfraDesk currently controls one server through the separate **InfraDesk Server Agent**. It is not a multi-server product yet.

## Features

- Import GitHub repositories, browse/edit files, store encrypted environment values, and deploy applications
- Deploy Next.js, Node.js, Vite/React static sites, and Python applications
- Use global and per-application interactive terminals over WebSockets
- Provision MySQL and PostgreSQL databases and dedicated users
- Manage GoDaddy DNS A records, Nginx routes, and Certbot SSL certificates
- Monitor CPU, memory, disk, uptime, and server health in real time
- Create administrators, custom roles, granular permissions, and audit logs
- Create revocable agent workspaces whose access follows the administrator's current permissions

## Architecture

```text
Browser → InfraDesk panel (Next.js + Socket.IO + Prisma) → Server Agent → managed server
```

The panel and agent share `AGENT_SECRET` and communicate through an authenticated WebSocket connection.

## Requirements

- Node.js 20+
- PostgreSQL 14+ for the InfraDesk panel database
- A separately running InfraDesk Server Agent
- Optional, depending on enabled features: Git, PM2, Nginx, Certbot, MySQL, PostgreSQL, and GoDaddy credentials

## Panel setup

### 1. Install dependencies

```powershell
npm install
```

### 2. Configure environment variables

```powershell
Copy-Item .env.example .env
```

Set real values in `.env`. Never commit it.

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | PostgreSQL URL for the InfraDesk database |
| `JWT_SECRET` | At least 32 random characters for browser sessions |
| `AGENT_SECRET` | Shared secret used by panel and server agent |
| `ENV_ENCRYPTION_KEY` | Base64-encoded 32-byte key for encrypted project secrets |
| `SEED_ADMIN_NAME` | Super Admin display name |
| `SEED_ADMIN_EMAIL` | Super Admin email |
| `SEED_ADMIN_PASSWORD` | Super Admin password |

### 3. Apply database schema and create Super Admin

```powershell
npx prisma generate
npx prisma migrate deploy
npm run db:seed
```

Running `npm run db:seed` again updates the configured Super Admin account without duplicating its email.

### 4. Run InfraDesk

```powershell
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Server agent setup

The server agent is the sibling package `../server-agent` in this repository.

```powershell
cd ..\server-agent
npm install
Copy-Item .env.example .env
npm run build
npm start
```

The agent `.env` uses the same `AGENT_SECRET` as the panel:

```env
PANEL_URL=http://localhost:3000
AGENT_SECRET=the-same-secret-as-panel
COMMAND_WORKING_DIR=C:\path\to\server-agent
PROJECTS_ROOT_DIR=C:\path\to\deployed-projects
```

See `../server-agent/.env.example` for Nginx, Certbot, MySQL, and PostgreSQL settings.

## Useful commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server with Socket.IO |
| `npm run build` | Create an optimized production build |
| `npm run start` | Run the production server after building |
| `npm run lint` | Run ESLint |
| `npx tsc --noEmit --incremental false` | Type-check the application |
| `npx prisma migrate deploy` | Apply committed Prisma migrations |
| `npm run db:seed` | Seed/update Super Admin and permission catalogue |

## Roles and permissions

- `Super Admin` is a protected system role with unrestricted access.
- Custom roles receive module-level permissions from the **Roles** screen.
- Both HTTP APIs and WebSocket actions validate permissions server-side.
- Permissions are maintained in `lib/auth/permission-catalogue.json`.

## Deployment flow

1. Import a public or private GitHub repository from **Projects**.
2. Select a detected application folder.
3. Add environment values if required.
4. Deploy: the agent pulls, installs, builds, and starts the application.
5. Set a domain on the application, then publish an Nginx route and SSL certificate from **Deployments**.

## Security

- Do not commit `.env`, private repository tokens, database passwords, or certificate/private-key files.
- Use distinct, high-entropy values for `JWT_SECRET`, `AGENT_SECRET`, and `ENV_ENCRYPTION_KEY` in production.
- Project environment values and repository tokens are encrypted before database storage.
- The server agent can run terminal commands: only run it on a server you intend to administer.

## Repository

Read the root [README](../README.md), [contribution guide](../CONTRIBUTING.md), [security policy](../SECURITY.md), and [MIT License](../LICENSE). Run `git status` from the repository root before pushing. Do not force-add `.env`, dependencies, build output, or cloned repositories.
