import { expect, test } from "@playwright/test";

/**
 * One Server-Sent Events body in the shape the runtime's chat client reads.
 *
 * :param parts: Completion chunks, without the final DONE line.
 * :return: The event-stream text.
 */
function sse(parts) {
  const lines = [];
  for (const part of parts) {
    lines.push(`data: ${JSON.stringify(part)}`);
    lines.push("");
  }
  lines.push("data: [DONE]");
  lines.push("");
  return lines.join("\n");
}

/**
 * One streamed completion chunk.
 *
 * :param delta: The delta object.
 * :param finish: The finish reason, or null while the stream continues.
 * :return: The chunk.
 */
function chunk(delta, finish) {
  return {
    id: "chatcmpl-e2e",
    object: "chat.completion.chunk",
    model: "alibaba/qwen3.8-flash",
    choices: [{index: 0, delta: delta, finish_reason: finish}],
  };
}

test("a visitor can browse the catalog, check a contract, and read an incident", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#catalog-count")).toHaveText("15 datasets");
  await expect(page.locator("#site-footer")).toContainText("synthetic");

  await page.locator("#filter-domain").selectOption("orders");
  await page.locator("#filter-layer").selectOption("staging");
  await page.getByRole("button", {name: "Apply filters"}).click();
  await expect(page.locator("#catalog-count")).toHaveText("1 dataset");
  await expect(page.locator("#catalog-list")).toContainText("staging.stg_orders");
  await expect(page.locator("#catalog-list")).not.toContainText("marts.fct_inventory_position");

  await page.getByRole("link", {name: "staging.stg_orders"}).click();
  await expect(page.locator("#dataset-title")).toHaveText("staging.stg_orders");
  await expect(page.locator("#contract-card")).toContainText("Contract v3");
  await expect(page.locator("#schema-table")).toContainText("order_id");
  await expect(page.locator("#lineage-list")).toContainText("marts.fct_daily_revenue");

  await page.getByRole("link", {name: "Contract check"}).click();
  await page.locator("#check-dataset").selectOption("staging.stg_orders");
  await page.locator("#check-kind").selectOption("drop_column");
  await page.locator("#check-column").fill("gross_cents");
  await page.getByRole("button", {name: "Run check"}).click();
  const summary = page.locator("#check-summary");
  await expect(summary).toContainText("Breaking: yes");
  await expect(summary).toContainText("gross_cents");
  await expect(summary).toContainText("marts.fct_daily_revenue");
  await expect(summary).toContainText("Daily revenue (tier 1)");
  await expect(summary).toContainText("Highest tier: 1");

  await page.getByRole("link", {name: "Incidents"}).click();
  await page.getByRole("link", {name: /CB-1042/}).click();
  await expect(page.locator("#incident-detail")).toContainText("connector upgrade");
  await expect(page.locator("#incident-detail")).toContainText("oncall.payments@lakeshore.example");

  await page.locator("#note-dataset").selectOption("raw.shop_orders");
  await page.locator("#note-change").fill("add column gift_wrap");
  await page.locator("#note-text").fill("spring catalog proposal");
  await page.getByRole("button", {name: "Save draft"}).click();
  await expect(page.locator("#drafts-list")).toContainText("DN-1 | raw.shop_orders | add column gift_wrap | spring catalog proposal");
  await page.getByRole("button", {name: "Remove DN-1"}).click();
  await expect(page.locator("#drafts-summary")).toHaveText("No drafts yet.");

  await page.getByRole("link", {name: "For agents"}).click();
  await expect(page.locator("#sample-call")).toContainText("contract_desk");
  const files = await page.evaluate(async () => {
    const manifest = await (await fetch("/agent-manifest.json")).json();
    const network = await (await fetch("/contract_desk.network.json")).json();
    return {manifest: manifest, network: network};
  });
  expect(files.manifest.networks[0].name).toBe("contract_desk");
  expect(files.manifest.networks[0].front_man).toBe("contract_desk_assistant");
  expect(files.network.tools.map((tool) => tool.name)).toEqual([
    "contract_desk_assistant",
    "impact_analyst",
  ]);

  await page.setViewportSize({width: 390, height: 800});
  await expect(page.getByRole("link", {name: "Catalog"})).toBeVisible();
  await expect(page.locator("#drafts-panel")).toBeVisible();
});

test("a scripted model calls a page tool and the answer shows up", async ({ page, baseURL }) => {
  const origin = new URL(baseURL).origin;
  await page.addInitScript(() => {
    sessionStorage.setItem("nsweb-byok-tab-key", "sk-test-e2e");
    sessionStorage.setItem("nsweb-byok-router", "https://api.otari.ai/api/v1");
    sessionStorage.setItem("nsweb-byok-model", "alibaba/qwen3.8-flash");
  });
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.startsWith(origin)) {
      await route.continue();
      return;
    }
    if (url !== "https://api.otari.ai/api/v1/chat/completions") {
      await route.abort();
      return;
    }
    const body = route.request().postDataJSON();
    const sawTool = (body.messages || []).some((message) => message.role === "tool");
    const stream = sawTool
      ? sse([
        chunk({content: "Draft notice is on the page."}, null),
        chunk({}, "stop"),
      ])
      : sse([
        chunk({
          tool_calls: [{
            index: 0,
            id: "call_draft",
            type: "function",
            function: {
              name: "website_save_change_note",
              arguments: JSON.stringify({
                dataset: "raw.shop_orders",
                change: "add column gift_wrap",
                note: "e2e scripted draft",
              }),
            },
          }],
        }, null),
        chunk({}, "tool_calls"),
      ]);
    await route.fulfill({
      status: 200,
      headers: {"Content-Type": "text/event-stream"},
      body: stream,
    });
  });

  await page.goto("/");
  await expect(page.locator("#assistant-status")).toContainText("Assistant connected to this page.");
  await page.locator("#ns-input").fill("Save a draft on raw.shop_orders");
  await page.locator("#ns-send").click();
  await expect(page.locator("#ns-msgs")).toContainText("Draft notice is on the page.");
  await expect(page.locator("#drafts-list")).toContainText("e2e scripted draft");
  await expect(page.locator("#drafts-list")).toContainText("raw.shop_orders");
});
