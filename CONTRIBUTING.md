# Contributing to InfraDesk

Thanks for helping improve InfraDesk. Please keep changes focused and include enough context for someone else to test them.

## Before you start

1. Search existing issues and pull requests to avoid duplicate work.
2. For a significant new feature or change to the deployment model, open an issue to discuss the approach.
3. Do not include credentials, `.env` files, cloned repositories, deployment output, or production data.

## Development

Follow the [Quick start](./README.md#quick-start). The web panel and server agent are separate npm packages.

Before opening a pull request, run the checks relevant to your changes:

```powershell
cd infradesk
npm run lint
npx tsc --noEmit --incremental false
npm run build

cd ../server-agent
npm run build
```

If you change the Prisma schema, include a migration and explain how to apply it. Check both Windows and Linux paths when changing filesystem or process code. Add tests when a behavior has a meaningful regression risk.

## Pull requests

Describe the problem, the change, and how you verified it. Keep unrelated refactors separate. Do not rewrite another contributor's public commit history. By submitting a contribution, you agree that your contribution is licensed under the repository's MIT License.
