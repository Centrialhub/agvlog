import {defineConfig} from '@playwright/test';
// Only a synthetic, intercepted origin and IndexedDB. No app server/backend/session.
export default defineConfig({testDir:'./e2e/local',testMatch:'driver-photo-durability.spec.ts',outputDir:'./test-results/photo-supplements',workers:1,timeout:30000,reporter:'list'});
