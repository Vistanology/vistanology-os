import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './packages/foundation/src/schema.ts',
  out: './packages/foundation/migrations',
});
