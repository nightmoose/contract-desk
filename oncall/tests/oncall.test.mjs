// Checks for the On-Call Desk network, alert list and page actions.
// Run from the repository root: node --test "oncall/tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Alerts } from "../js/alerts.js";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { buildToolTable, runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { StubDocument } from "./stub_document.mjs";
import { ScriptedModel } from "./scripted_model.mjs";

const PARTNER = "https://contract-desk-fawn.vercel.app/contract_desk";
const BASE = "http://localhost:8081";

test("the alert list names a dataset on every row", () => {
  const listed = Alerts.list();
  assert.equal(listed.ok, true);
  assert.deepEqual(listed.alerts.map((alert) => alert.kind), ["failed_job", "late_table", "schema_drift"]);
  assert.equal(listed.alerts[2].id, "AL-222");
  assert.equal(listed.alerts[2].dataset, "staging.stg_orders");
  assert.equal(Alerts.get("AL-220").alert.dataset, "staging.stg_payments");
  assert.equal(Alerts.get("").ok, false);
  assert.equal(Alerts.get("AL-999").ok, false);
});

test("the network names Contract Desk and keeps the partner rules", async () => {
  const config = JSON.parse(await readFile(new URL("../oncall_desk.network.json", import.meta.url), "utf8"));
  const manifest = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));
  const network = new AgentNetwork(config, "oncall_desk");
  const report = validateNetwork(network);
  assert.deepEqual(report.errors, []);
  assert.equal(manifest.networks[0].name, "oncall_desk");
  assert.equal(manifest.networks[0].front_man, "oncall_desk_assistant");
  assert.deepEqual(manifest.allowed_peers, ["https://contract-desk-fawn.vercel.app"]);
  assert.equal(manifest.peer_policy.mode, "closed");
  assert.equal(config.link_labels[PARTNER], "Contract Desk");
  const front = network.getAgentSpec("oncall_desk_assistant");
  assert.deepEqual(front.tools, [PARTNER]);
  assert.match(front.instructions, /contract_desk/);
  assert.match(front.instructions, /Partner tools ask another site/);
  assert.equal(front.instructions.includes("peer_rules"), false);
  assert.match(front.instructions, /website_get_desk_state/);
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="contract-desk-link" href="https:\/\/contract-desk-fawn\.vercel\.app\/"/);
});

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
globalThis.document = StubDocument.fromHtml(html, `${BASE}/`);
const { registerActions } = await import("../site-actions.js");
const { registerActions: registerBridge } = await import("../bridge/bridge-actions.js");

/**
 * Register the page actions the way the runtime does.
 *
 * :return: The registry.
 */
async function registry() {
  const actions = new ActionRegistry();
  await registerActions({
    register: actions.register.bind(actions, {base: BASE, network: "oncall_desk"}),
  });
  return actions;
}

test("page actions list alerts and read the Contract Desk link", async () => {
  document.getElementById("contract-desk-link").setAttribute("href", "https://contract-desk-fawn.vercel.app/");
  const actions = await registry();
  const names = actions.catalog({base: BASE, network: "oncall_desk"}).map((entry) => entry.name);
  assert.deepEqual(names, ["get_desk_state", "list_alerts", "get_alert"]);
  const state = await actions.execute(actions.prepare({
    kind: "action",
    action: actions.catalog({base: BASE, network: "oncall_desk"})[0].ref,
    arguments: {},
  }), async () => true, "test-state");
  assert.equal(state[0].result.contractDeskHref, "https://contract-desk-fawn.vercel.app/");
  assert.deepEqual(state[0].result.alertIds, ["AL-220", "AL-221", "AL-222"]);
  assert.match(document.getElementById("alert-count").textContent, /3 alerts/);
  const rows = document.getElementById("alert-list").children;
  assert.equal(rows.length, 3);
  assert.match(rows[2].children[0].textContent, /AL-222/);
});

test("a scripted model reads the orders schema drift alert", async () => {
  const config = JSON.parse(await readFile(new URL("../oncall_desk.network.json", import.meta.url), "utf8"));
  const manifest = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));
  const network = new AgentNetwork(config, "oncall_desk");
  const actions = await registry();
  const model = new ScriptedModel([
    {tool: "website_get_alert", arguments: {id: "AL-222"}},
    {text: "Orders schema drift is on staging.stg_orders."},
  ]);
  const ctx = {
    network: network,
    manifest: manifest,
    actions: actions,
    baseOrigin: BASE,
    displayOrigin: "localhost:8081",
    trace: new TraceBus(),
    isTop: true,
    frontMan: network.findFrontMan(),
    history: [],
    llm: model,
    confirmWebsiteActions: async () => true,
  };
  const spec = network.getAgentSpec(network.findFrontMan());
  const table = await buildToolTable(ctx, spec, [], null);
  assert.equal(table.toolByName.get("contract_desk").kind, "remote");
  assert.equal(table.toolByName.get("contract_desk").label, "Contract Desk");
  const result = await runAgent(ctx, ctx.frontMan, "The orders schema drift alert", null, []);
  assert.equal(model.toolResults(1)[0].status, "succeeded");
  assert.equal(model.toolResults(1)[0].result.alert.dataset, "staging.stg_orders");
  assert.match(result.text, /staging\.stg_orders/);
});

test("the bridge shares the alert reads and not the page state", async () => {
  const actions = new ActionRegistry();
  const seen = [];
  const scope = {base: "https://contract-desk-fawn.vercel.app", network: "oncall_desk"};
  await registerBridge({
    register(definition) {
      seen.push(definition);
      actions.register(scope, definition);
    },
  });
  assert.deepEqual(seen.map((entry) => entry.name), ["list_alerts", "get_alert"]);
  for (const entry of seen) {
    assert.equal(entry.effect, "read");
    assert.equal(entry.availability, "bridge");
    assert.deepEqual(entry.callerOrigins, ["*"]);
  }
  const catalog = actions.catalog(scope).map((entry) => entry.name);
  assert.equal(catalog.includes("get_desk_state"), false);
});
