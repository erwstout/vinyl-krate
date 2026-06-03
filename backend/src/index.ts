import { createApp } from "./app.js";
import { env } from "./env.js";
import { runMigrations } from "./db/migrate.js";
import { seedAdminUser } from "./auth/seed.js";

async function main(): Promise<void> {
  await runMigrations();
  await seedAdminUser();

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`vinyl-krate listening on :${env.port}`);
  });
}

main().catch((err) => {
  console.error("Fatal startup error:", err);
  process.exit(1);
});
