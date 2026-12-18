import { defineConfig } from '@playwright/test';
// Synthetic HTML -> PDF only: no application server, credentials or backend.
export default defineConfig({
  testDir: './e2e/print',
  outputDir: './test-results/romaneio-print',
  workers: 1,
  fullyParallel: false,
  timeout: 30_000,
  reporter: 'list',
});
