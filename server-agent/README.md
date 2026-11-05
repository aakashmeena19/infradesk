# InfraDesk Server Agent

This service maintains a WebSocket connection to InfraDesk, provides an interactive terminal, reports server metrics, provisions databases, and deploys configured projects.

## Start locally

1. Keep `.env` beside `package.json` and set `PANEL_URL` and `AGENT_SECRET`.
2. Run `npm run build`.
3. Run `npm start`.

The agent uses `cmd.exe` on Windows and `bash` on Linux.

## Keep it running in production

Use a process manager, for example PM2:

```powershell
npm install -g pm2
pm2 start dist/index.js --name infradesk-agent
pm2 save
pm2 startup
```
