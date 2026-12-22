# Krikbuzz-Live

A starter for a real-time cricket match centre. Use Node.js 22.12+ and pnpm 10.19.0.

Run from the repository root.

```sh
pnpm install
pnpm dev
```

Open http://localhost:5173. Visit /api/health to check the API. It returns `{"status":"ok"}`.
To change the Express port, copy .env.example to .env at the root, set PORT and restart both apps.

- `pnpm lint` checks both applications.
- `pnpm typecheck` checks TypeScript without emitting files.
- `pnpm build` compiles both applications.
- `pnpm start` serves the production build at http://localhost:3000 by default.

Keep .env local. Commit the root pnpm-lock.yaml when saving changes.
