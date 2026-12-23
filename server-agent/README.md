# InfraDesk Server Agent

The server agent is one package in the [InfraDesk monorepo](../README.md). It connects to the panel over WebSocket and performs operations on the server where it runs: repository clone and file access, deployments, interactive terminals, monitoring, database provisioning, Nginx routing, and SSL certificate requests.

InfraDesk currently supports one connected server agent at a time. Run the agent on the server you want to manage.

## Setup

1. Install Node.js 20+ and Git. Install the other software you intend to manage (PM2, Nginx, Certbot, MySQL, PostgreSQL).
2. Install dependencies with `npm ci`.
3. Copy `.env.example` to `.env` and set `PANEL_URL` plus the **same** `AGENT_SECRET` as the panel. Set `COMMAND_WORKING_DIR` and `PROJECTS_ROOT_DIR` to paths on this server.
4. Run `npm run build`, then `npm start`.

On Windows, copy the example with `Copy-Item .env.example .env`; on Linux, use `cp .env.example .env`. The terminal runs `cmd.exe` on Windows and `bash` on Linux. The agent account needs access to the project directory and any system commands you enable.

The database, Nginx, and Certbot settings in `.env.example` are optional until you use those features. Use the correct local executable paths and server credentials. Do not commit `.env`.

## Production process

Run the built agent under a process manager or service supervisor. With PM2 installed, from this package directory:

```powershell
pm2 start dist/index.js --name infradesk-agent
pm2 save
```

Configure your operating system's startup integration for PM2 or use its native service manager. The panel must also be running, with your reverse proxy allowing Socket.IO WebSocket upgrades. See the root [deployment notes](../README.md#before-a-public-deployment).
