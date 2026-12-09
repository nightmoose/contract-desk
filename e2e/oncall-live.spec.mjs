import { mkdir } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const ONCALL = process.env.ONCALL_BASE_URL || "";
const PARTNER_HOST = "contract-desk-fawn.vercel.app";
const LLM_ORIGIN = "https://api.otari.ai";
const LLM_PATH = "/api/v1/chat/completions";
const KEY = "sk-test-e2e";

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
    id: "chatcmpl-oncall-live",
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
 * Text of one chat message.
 *
 * :param message: A chat message.
 * :return: The message content as text.
 */
function messageText(message) {
  const content = message?.content;
  if (typeof content === "string") {
    return content;
  }
  return JSON.stringify(content ?? "");
}

/**
 * Script the model endpoint. Contract Desk's files are not scripted: when the
 * impact analyst's tool messages arrive, they are the live catalog's results.
 *
 * :param body: The chat completion request.
 * :param seen: Agent roles this handler has answered, newest last.
 * :param impactFacts: Tool results the impact analyst received from the live catalog.
 * :return: The event-stream text.
 */
function scripted(body, seen, impactFacts) {
  const messages = body.messages || [];
  const system = messages.filter((message) => message.role === "system").map((message) => messageText(message)).join("\n");
  const tools = toolsSinceUser(messages);
  let role = "unknown";
  let stream = textStream("I could not tell which agent was speaking.");
  if (system.includes("On-Call Desk")) {
    role = "oncall";
    if (!tools.length) {
      stream = toolStream("contract_desk", {
        request: "Schema drift on staging.stg_orders: which contract rules break, and which dashboards are hurt?",
      });
    } else if (tools.some((message) => messageText(message).includes("declined"))) {
      stream = textStream("You declined Contract Desk, so I did not contact it and I have no contract or dashboard facts.");
    } else {
      stream = textStream("Contract Desk says staging.stg_orders breaks its contract and Daily revenue is hurt.");
    }
  } else if (system.includes("judge blast radius")) {
    role = "impact";
    if (tools.length) {
      impactFacts.push(tools.map((message) => messageText(message)).join("\n"));
      stream = textStream("Downstream includes the Daily revenue dashboard.");
    } else {
      stream = toolStream("website_downstream_impact", {dataset: "staging.stg_orders"});
    }
  } else if (system.includes("Contract Desk")) {
    role = "contract";
    stream = tools.length
      ? textStream("staging.stg_orders contract breaks. Daily revenue dashboard is downstream.")
      : toolStream("impact_analyst", {request: "staging.stg_orders schema drift: contract breaks and dashboards."});
  }
  seen.push(role);
  return stream;
}

/**
 * True when this URL is the configured model endpoint, on any query string.
 *
 * :param url: A request URL.
 * :return: True for the Otari chat completions endpoint only.
 */
function isLlm(url) {
  try {
    const parsed = new URL(url);
    return parsed.origin === LLM_ORIGIN && parsed.pathname === LLM_PATH;
  } catch {
    return false;
  }
}

/**
 * Hide the test key if a failure message would otherwise print it.
 *
 * :param text: Text that might include the test key.
 * :return: The same text with the key replaced.
 */
function redact(text) {
  return String(text).split(KEY).join("[key]");
}

test("live On-Call Desk declines Contract Desk, then allows the hosted network", async ({ page }) => {
  test.skip(!ONCALL, "Set ONCALL_BASE_URL to run the live On-Call Desk check");
  test.setTimeout(180000);
  const partnerHits = [];
  const llmUrls = [];
  const roles = [];
  const impactFacts = [];
  const failed = [];

  await page.setViewportSize({width: 1440, height: 900});
  await page.addInitScript(() => {
    sessionStorage.setItem("nsweb-byok-tab-key", "sk-test-e2e");
    sessionStorage.setItem("nsweb-byok-router", "https://api.otari.ai/api/v1");
    sessionStorage.setItem("nsweb-byok-model", "alibaba/qwen3.8-flash");
  });
  page.on("request", (request) => {
    const url = request.url();
    if (isLlm(url) || url.includes("/chat/completions")) {
      llmUrls.push(url);
    }
    try {
      if (new URL(url).host === PARTNER_HOST) {
        partnerHits.push(request);
      }
    } catch {
      // Ignore unparsable URLs. They are not the partner host.
    }
  });
  page.on("requestfailed", (request) => {
    failed.push(`${request.method()} ${request.url()} ${request.failure()?.errorText || ""}`);
  });

  // Script only the model. Contract Desk is not routed, so its files load live.
  await page.route((url) => isLlm(url.href), async (route) => {
    const request = route.request();
    const origin = request.headers()["origin"] || "*";
    const cors = {
      "access-control-allow-origin": origin,
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "authorization, content-type",
      "vary": "Origin",
    };
    if (request.method() === "OPTIONS") {
      await route.fulfill({status: 204, headers: cors});
      return;
    }
    const body = request.postDataJSON();
    await route.fulfill({
      status: 200,
      headers: {...cors, "content-type": "text/event-stream"},
      body: scripted(body, roles, impactFacts),
    });
  });

  await page.goto(`${ONCALL.replace(/\/$/, "")}/`);
  await expect(page.locator("#alert-count")).toHaveText("3 alerts");
  await expect(page.locator("#alert-list")).toContainText("AL-220");
  await expect(page.locator("#alert-list")).toContainText("AL-221");
  await expect(page.locator("#alert-list")).toContainText("AL-222");
  await page.getByRole("link", {name: "Assistant"}).click();
  await expect(page.locator("#assistant-status")).toContainText("Assistant connected to this page.");
  await expect(page.locator("#ns-input")).toBeVisible();

  await page.locator("#ns-input").fill("The orders schema drift alert: what contract does it break and which dashboards are hurt?");
  await page.locator("#ns-send").click();
  const card = page.locator(".ns-consent").last();
  await expect(card).toContainText("Contract Desk");
  await expect(card).toContainText(PARTNER_HOST);
  expect(partnerHits).toEqual([]);

  await mkdir("docs/screenshots", {recursive: true});
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({path: "docs/screenshots/oncall-consent.png", animations: "disabled"});

  await card.getByRole("button", {name: "Decline"}).click();
  await expect(page.locator("#ns-msgs")).toContainText("You declined Contract Desk, so I did not contact it");
  expect(partnerHits).toEqual([]);

  await page.locator("#ns-input").fill("Please ask Contract Desk anyway about the orders schema drift.");
  await page.locator("#ns-send").click();
  const allowCard = page.locator(".ns-consent-actions").getByRole("button", {name: "Allow", exact: true});
  await expect(allowCard).toBeVisible();
  expect(partnerHits).toEqual([]);
  await allowCard.click();
  await expect(page.locator("#ns-msgs")).toContainText("Daily revenue is hurt", {timeout: 120000});

  const partnerUrls = partnerHits.map((request) => request.url());
  expect(partnerUrls.some((url) => url.includes("/agent-manifest.json")), redact(partnerUrls.join("\n"))).toBe(true);
  expect(partnerUrls.some((url) => url.includes("/contract_desk.network.json")), redact(partnerUrls.join("\n"))).toBe(true);
  expect(impactFacts.join("\n"), redact(`impact facts missing\n${impactFacts.join("\n")}\nfailed:\n${failed.join("\n")}`)).toContain("Daily revenue");
  expect(roles).toContain("contract");
  expect(roles).toContain("impact");

  expect(llmUrls.length).toBeGreaterThan(0);
  for (const url of llmUrls) {
    expect(new URL(url).host, redact(url)).not.toBe(PARTNER_HOST);
    expect(new URL(url).origin, redact(url)).toBe(LLM_ORIGIN);
  }
  for (const request of partnerHits) {
    const headers = await request.allHeaders();
    const authorization = Object.keys(headers).find((name) => name.toLowerCase() === "authorization");
    expect(Boolean(authorization)).toBe(false);
    const blob = [request.url(), request.postData() || "", ...Object.values(headers)].join("\n");
    expect(blob.includes(KEY)).toBe(false);
  }

  const answer = page.locator("#ns-msgs .ns-msg").filter({hasText: "Daily revenue is hurt"}).last();
  await answer.scrollIntoViewIfNeeded();
  await page.screenshot({path: "docs/screenshots/oncall-answer.png", animations: "disabled"});
});
