import { mkdir } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const enabled = process.env.SCREENSHOTS === "1";

test.describe("live screenshots", () => {
  test.beforeEach(() => {
    test.skip(!enabled, "Set SCREENSHOTS=1 to save docs/screenshots");
  });

  test("save the catalog, a contract break, and the assistant settings", async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({width: 1440, height: 900});
    await mkdir("docs/screenshots", {recursive: true});

    await page.goto("/");
    await expect(page.locator("#catalog-count")).toHaveText("15 datasets");
    await page.screenshot({path: "docs/screenshots/catalog-home.png"});

    await page.goto("/#/dataset/staging.stg_orders");
    await expect(page.locator("#contract-card")).toContainText("Contract v3");
    await expect(page.locator("#lineage-list")).toContainText("marts.fct_daily_revenue");
    await page.locator("#contract-card").scrollIntoViewIfNeeded();
    await page.screenshot({path: "docs/screenshots/dataset-contract-lineage.png"});

    await page.goto("/#/check");
    await page.locator("#check-dataset").selectOption("staging.stg_orders");
    await page.locator("#check-kind").selectOption("drop_column");
    await page.locator("#check-column").fill("gross_cents");
    await page.getByRole("button", {name: "Run check"}).click();
    await expect(page.locator("#check-summary")).toContainText("Breaking: yes");
    await expect(page.locator("#check-summary")).toContainText("Daily revenue");
    await page.locator("#check-summary").scrollIntoViewIfNeeded();
    await page.screenshot({path: "docs/screenshots/contract-check.png"});

    await page.goto("/#/incidents/CB-1042");
    await expect(page.locator("#incident-detail")).toContainText("connector upgrade");
    await page.locator("#incident-detail").scrollIntoViewIfNeeded();
    await page.screenshot({path: "docs/screenshots/incident.png"});

    await page.goto("/#/agents");
    await expect(page.locator("#agents-heading")).toHaveText("For agents");
    await page.locator("#agents-heading").scrollIntoViewIfNeeded();
    await page.screenshot({path: "docs/screenshots/for-agents.png"});

    await page.goto("/#assistant");
    await expect(page.locator("#assistant-status")).toContainText("AI model settings");
    const settings = page.locator("summary", {hasText: "AI model settings"});
    await expect(settings).toBeVisible();
    if (await settings.locator("xpath=..").getAttribute("open") === null) {
      await settings.click();
    }
    await expect(page.locator("#ns-key")).toBeVisible();
    await expect(page.locator("#ns-key")).toHaveValue("");
    await page.locator("#ns-key").evaluate((element) => element.scrollIntoView({block: "center"}));
    await page.screenshot({path: "docs/screenshots/assistant-settings.png"});
  });
});
