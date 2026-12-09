import { defineConfig } from "@playwright/test";

const live = process.env.E2E_BASE_URL || "";
const desk = {
  command: "node vendor/agentify-website/scripts/serve_site.mjs . --port 8080",
  url: "http://127.0.0.1:8080/",
  reuseExistingServer: false,
  timeout: 30000,
};
const oncall = {
  command: "node vendor/agentify-website/scripts/serve_site.mjs oncall --port 8081",
  url: "http://127.0.0.1:8081/",
  reuseExistingServer: false,
  timeout: 30000,
};

export default defineConfig({
  testDir: "e2e",
  timeout: 90000,
  use: {
    baseURL: live || "http://127.0.0.1:8080",
    headless: true,
  },
  // A live URL is the deployed Contract Desk. On-Call Desk is always served here,
  // because its cross-site test drives the local folder, not the hosted catalog.
  webServer: live ? oncall : [desk, oncall],
});
