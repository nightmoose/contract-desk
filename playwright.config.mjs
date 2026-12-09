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

const config = {
  testDir: "e2e",
  timeout: 90000,
  use: {
    baseURL: live || "http://127.0.0.1:8080",
    headless: true,
  },
};

// A live Contract Desk URL skips the local catalog server. The local On-Call Desk
// server stays, because e2e/oncall.spec.mjs drives that folder. e2e/oncall-live.spec.mjs
// opens ONCALL_BASE_URL and does not use these servers. ONCALL_LIVE_ONLY=1 skips them.
if (process.env.ONCALL_LIVE_ONLY !== "1") {
  config.webServer = live ? oncall : [desk, oncall];
}

export default defineConfig(config);
