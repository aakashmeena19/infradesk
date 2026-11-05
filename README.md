# InfraDesk Server Control Panel

This is the single Git repository for InfraDesk.

```text
server-control-panel/
├── infradesk/       # Next.js panel, Prisma schema, Socket.IO server
└── server-agent/    # Server-side WebSocket agent and command runner
```

Only `infradesk/` and `server-agent/` are source packages. Cloned repositories and deployed applications are runtime data and are intentionally excluded from Git.

## Package setup

Read the package documentation before starting either service:

- [`infradesk/README.md`](./infradesk/README.md)
- [`server-agent/README.md`](./server-agent/README.md)

## Git safety

The root `.gitignore` is whitelist-based. It blocks every parent-level directory except the two source packages. Each package has its own `.gitignore` for `.env`, dependencies, build output, logs, certificates, and runtime data.

Before the first push:

```powershell
git status
git check-ignore -v aakashmeena19
git add infradesk server-agent README.md .gitignore
git status
```

You should see source code from only `infradesk/` and `server-agent/`. Do not force-add secrets or runtime clones.
