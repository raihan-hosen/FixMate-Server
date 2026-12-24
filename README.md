# FixMate Server

Express + TypeScript + MongoDB native driver. Independent Git repository. See `ARCHITECTURE.md`.

```bash
cp .env.example .env
npm install
npm run dev    # http://localhost:5000  (GET /api/health)
npm run build
npm run lint
npm run typecheck
npm run seed     # idempotent demo data (requires MONGODB_URI in .env)
```

Seed accounts (intended password `FixMate@123` — sign up via BetterAuth with the same email to activate login; the seed stores profiles only, never passwords):

| Email | Role |
|---|---|
| `admin@fixmate.test` | admin |
| `arif.hossain@fixmate.test` | technician |
| `tanvir.ahmed@fixmate.test` | technician |
| `nusrat.jahan@fixmate.test` | customer |
