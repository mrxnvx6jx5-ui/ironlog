import "dotenv/config";
import { defineConfig, env } from "prisma/config";

// Prisma 7 moved the connection URL out of schema.prisma into this config file.
// We use the direct (non-pooler) connection for CLI/DDL work — the pooler URL
// rejects Prisma's tenant lookup. See prisma/migrations/*.sql (run via
// `prisma db execute`).
export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    url: env("DIRECT_URL"),
  },
});
