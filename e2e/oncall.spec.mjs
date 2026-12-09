import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";

const ONCALL = "http://127.0.0.1:8081";
const PARTNER = "https://contract-desk-fawn.vercel.app";
const ROOT = path.resolve(".");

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
    id: "chatcmpl-oncall",
    object: "chat.completion.chunk",
    model: "alibaba/qwen3.8-flash",
    choices: [{index: 0, delta: delta, finish_reason: finish}],
  };
}

/**
 * A tool-call completion.
 *
 * :param name: The tool name.
 * :param args: The tool arguments.
 * :return: The event-stream text.
 */
function toolStream(name, args) {
  return sse([
    chunk({
      tool_calls: [{
        index: 0,
        id: `call_${name}`,
        type: "function",
        function: {name: name, arguments: JSON.stringify(args)},
      }],
    }, null),
    chunk({}, "tool_calls"),
  ]);
}

/**
 * A plain answer.
 *
 * :param text: The answer text.
 * :return: The event-stream text.
 */
function textStream(text) {
  return sse([
    chunk({content: text}, null),
    chunk({}, "stop"),
  ]);
}

/**
 * Tool messages that belong to the latest user turn.
 *
 * :param messages: The chat messages.
 * :return: The tool messages after the last user message.
 */
function toolsSinceUser(messages) {
  let start = 0;
  for (let index = 0; index < messages.length; index += 1) {
    if (messages[index].role === "user") {
      start = index;
    }
  }
  return messages.slice(start).filter((message) => message.role === "tool");
}

/**
 * Script the on-call front agent and the Contract Desk network it calls.
 *
 * :param body: The chat completion request.
 * :param seen: Agent roles this handler has answered, newest last.
 * :return: The event-stream text.
 */
function scripted(body, seen) {
  const messages = body.messages || [];
  const system = messages.filter((message) => message.role === "system").map((message) => String(message.content || "")).join("\n");
  const tools = toolsSinceUser(messages);
  let role = "unknown";
  let stream = textStream("I could not tell which agent was speaking.");
  if (system.includes("On-Call Desk")) {
    role = "oncall";
    if (!tools.length) {
      stream = toolStream("contract_desk", {
        request: "Schema drift on staging.stg_orders: which contract rules break, and which dashboards are hurt?",
      });
    } else if (tools.some((message) => String(message.content).includes("declined"))) {
      stream = textStream("You declined Contract Desk, so I did not contact it and I have no contract or dashboard facts.");
    } else {
      stream = textStream("Contract Desk says staging.stg_orders breaks its contract and Daily revenue is hurt.");
    }
  } else if (system.includes("judge blast radius")) {
    role = "impact";
    stream = tools.length
      ? textStream("Downstream includes the Daily revenue dashboard.")
      : toolStream("website_downstream_impact", {dataset: "staging.stg_orders"});
  } else if (system.includes("Contract Desk")) {
    role = "contract";
    stream = tools.length
      ? textStream("staging.stg_orders contract breaks. Daily revenue dashboard is downstream.")
      : toolStream("impact_analyst", {request: "staging.stg_orders schema drift: contract breaks and dashboards."});
  }
  seen.push(role);
  return stream;
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
};

/**
 * Serve one local Contract Desk file as if it came from the partner origin.
 *
 * :param route: The Playwright route.
 */
async function fulfillPartner(route) {
  if (route.request().method() === "OPTIONS") {
    await route.fulfill({
      status: 204,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, HEAD, OPTIONS",
        "access-control-allow-headers": "*",
      },
    });
    return;
  }
  const url = new URL(route.request().url());
  const rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
  if (rel.includes("..")) {
    await route.fulfill({status: 403, body: "forbidden"});
    return;
  }
  const file = path.join(ROOT, rel);
  if (file !== ROOT && !file.startsWith(`${ROOT}${path.sep}`)) {
    await route.fulfill({status: 403, body: "forbidden"});
    return;
  }
  try {
    const body = await readFile(file);
    await route.fulfill({
      status: 200,
      headers: {
        "content-type": TYPES[path.extname(file)] || "application/octet-stream",
        "access-control-allow-origin": "*",
      },
      body: body,
    });
  } catch {
    await route.fulfill({
      status: 404,
      headers: {"access-control-allow-origin": "*"},
      body: "not found",
    });
  }
}

test("declining Contract Desk sends nothing, and allowing it runs the partner network", async ({ page }) => {
  const partnerHits = [];
  const roles = [];
  await page.addInitScript(() => {
    sessionStorage.setItem("nsweb-byok-tab-key", "sk-test-e2e");
    sessionStorage.setItem("nsweb-byok-router", "https://api.otari.ai/api/v1");
    sessionStorage.setItem("nsweb-byok-model", "alibaba/qwen3.8-flash");
  });
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.startsWith(ONCALL)) {
      await route.continue();
      return;
    }
    if (url.startsWith(PARTNER)) {
      partnerHits.push(url);
      await fulfillPartner(route);
      return;
    }
    if (url === "https://api.otari.ai/api/v1/chat/completions") {
      const body = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        headers: {"content-type": "text/event-stream"},
        body: scripted(body, roles),
      });
      return;
    }
    await route.abort();
  });

  await page.goto(`${ONCALL}/`);
  await expect(page.locator("#alert-count")).toHaveText("3 alerts");
  await expect(page.locator("#contract-desk-link")).toHaveAttribute("href", "https://contract-desk-fawn.vercel.app/");
  await page.getByRole("link", {name: /AL-222/}).click();
  await expect(page.locator("#alert-dataset")).toContainText("staging.stg_orders");
  await expect(page.locator("#assistant-status")).toContainText("Assistant connected to this page.");

  await page.locator("#ns-input").fill("The orders schema drift alert: what contract does it break and which dashboards are hurt?");
  await page.locator("#ns-send").click();
  const card = page.locator(".ns-consent").last();
  await expect(card).toContainText("Contract Desk");
  await expect(card).toContainText("contract-desk-fawn.vercel.app");
  expect(partnerHits).toEqual([]);

  await card.getByRole("button", {name: "Decline"}).click();
  await expect(page.locator("#ns-msgs")).toContainText("You declined Contract Desk, so I did not contact it");
  expect(partnerHits).toEqual([]);
  expect(roles).toEqual(["oncall", "oncall"]);

  await page.locator("#ns-input").fill("Please ask Contract Desk anyway about the orders schema drift.");
  await page.locator("#ns-send").click();
  const allowCard = page.locator(".ns-consent-actions").getByRole("button", {name: "Allow", exact: true});
  await expect(allowCard).toBeVisible();
  expect(partnerHits).toEqual([]);
  await allowCard.click();
  await expect(page.locator("#ns-msgs")).toContainText("Daily revenue is hurt");
  expect(partnerHits.some((url) => url.includes("/agent-manifest.json"))).toBe(true);
  expect(partnerHits.some((url) => url.includes("/contract_desk.network.json"))).toBe(true);
  expect(roles).toContain("contract");
  expect(roles).toContain("impact");
});
