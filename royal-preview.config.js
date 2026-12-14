import { defineConfig, devices } from '@playwright/test';
export default defineConfig({testDir:'./tests',testMatch:'**/*.spec.js',workers:2,use:{baseURL:process.env.ROYAL_BASE_URL||'http://127.0.0.1:4174',serviceWorkers:'block'},projects:[{name:'desktop',use:{...devices['Desktop Chrome']}},{name:'mobile',use:{...devices['iPhone 13'],defaultBrowserType:'chromium'}}]});
