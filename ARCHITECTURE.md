# Architecture

The pnpm workspace contains two applications with one dependency lockfile.

- `frontend/` uses React, Vite and Tailwind CSS v4. The @ alias resolves to src. Local shadcn/ui components live in src/components/ui.
- `backend/` runs Express under tsx watch in development. dotenv reads the root .env and Zod validates PORT.

During development Vite forwards /api and /ws to Express. The /ws proxy reserves the path for future use. No WebSocket server is installed.

In production Node runs backend/dist/index.js. Express handles GET /api/health and serves static files from frontend/dist. Keep both dist directories in their workspace locations.
