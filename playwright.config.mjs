import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:8080",
    headless: true,
  },
  webServer: {
    command: "node vendor/agentify-website/scripts/serve_site.mjs . --port 8080",
    url: "http://127.0.0.1:8080/",
    reuseExistingServer: false,
    timeout: 30000,
  },
});
