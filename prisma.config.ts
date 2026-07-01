import "dotenv/config";
import { defineConfig } from "prisma/config";

// Prisma 7 moved the connection URL out of schema.prisma into this config file.
// We use the direct (non-pooler) connection for CLI/DDL work — the pooler URL
// rejects Prisma's tenant lookup. See prisma/migrations/*.sql (run via
// `prisma db execute`).
//
// Read from process.env (not Prisma's env() helper, which throws when the var
// is unset): `prisma generate` never connects, so CI — which has no DB env —
// falls back to the placeholder and still generates. Real commands locally and
// on Vercel use the actual DIRECT_URL.
export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    url: process.env.DIRECT_URL ?? "postgresql://placeholder",
  },
});
