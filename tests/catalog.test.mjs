// Catalog rules, lineage counts and the reads shared with other agent sites.
import assert from "node:assert/strict";
import test from "node:test";
import { Catalog } from "../js/catalog.js";
import { registerActions as registerBridge } from "../bridge/bridge-actions.js";

/**
 * Direct checks of the catalog. These do not load the page.
 */
class CatalogTest {
  /**
   * Fifteen datasets, the orders filter, and a search that hits one column.
   */
  static testLists() {
    const all = Catalog.listDatasets();
    assert.equal(all.ok, true);
    assert.equal(all.count, 15);
    assert.equal(all.datasets[0].name, "raw.shop_orders");
    assert.equal(all.datasets[0].rowCount, 18420000);
    const orders = Catalog.listDatasets({domain: "orders", layer: "staging"});
    assert.deepEqual(orders.datasets.map((row) => row.name), ["staging.stg_orders"]);
    const owners = Catalog.listDatasets({owner: "inventory"});
    assert.equal(owners.count, 3);
    const marts = Catalog.listDatasets({layer: "mart"});
    assert.equal(marts.count, 4);
    const revenue = Catalog.listDatasets({text: "revenue"});
    assert.deepEqual(revenue.datasets.map((row) => row.name), [
      "raw.gl_journal_lines",
      "marts.fct_daily_revenue",
      "marts.dim_customer",
      "dashboard.revenue_daily",
    ]);
    const gift = Catalog.listDatasets({text: "gift_note"});
    assert.deepEqual(gift.datasets.map((row) => row.name), ["staging.stg_orders"]);
    const customers = Catalog.listDatasets({domain: "customers"});
    assert.equal(customers.count, 3);
    assert.ok(customers.datasets.every((row) => row.pii));
    assert.equal(Catalog.listDatasets({text: "a".repeat(80)}).ok, true);
    const long = Catalog.listDatasets({text: "a".repeat(81)});
    assert.equal(long.ok, false);
    assert.equal(long.field, "text");
    assert.equal(Catalog.listDatasets({domain: "warehouse"}).ok, false);
    assert.equal(Catalog.listDatasets({layer: "gold"}).ok, false);
    assert.equal(Catalog.listDatasets({owner: "no-such-team"}).ok, false);
  }

  /**
   * One dataset returns its contract. An unknown name is refused.
   */
  static testDataset() {
    const found = Catalog.getDataset("staging.stg_orders");
    assert.equal(found.ok, true);
    assert.equal(found.dataset.contract.version, 3);
    assert.ok(found.dataset.contract.requiredColumns.includes("order_id"));
    assert.equal(found.dataset.contract.types.gross_cents, "integer");
    assert.deepEqual(found.dataset.contract.enums.status, ["placed", "paid", "shipped", "cancelled"]);
    const gift = found.dataset.columns.find((column) => column.name === "gift_note");
    assert.equal(gift.nullable, true);
    assert.equal(gift.pii, false);
    const rider = Catalog.getDataset("marts.dim_customer");
    const email = rider.dataset.columns.find((column) => column.name === "email");
    assert.equal(email.pii, true);
    assert.equal(rider.dataset.owner.email, "oncall.customer-data@lakeshore.example");
    const missing = Catalog.getDataset("marts.not_a_table");
    assert.equal(missing.ok, false);
    assert.equal(missing.field, "dataset");
  }

  /**
   * Lineage depth stops the walk, and a bad direction is refused.
   */
  static testLineage() {
    const one = Catalog.getLineage("raw.shop_orders", {direction: "downstream", depth: 1});
    assert.deepEqual(one.nodes.map((node) => node.name), ["raw.shop_orders", "staging.stg_orders"]);
    const two = Catalog.getLineage("raw.shop_orders", {direction: "downstream", depth: 2});
    assert.deepEqual(two.nodes.map((node) => node.name), [
      "raw.shop_orders",
      "staging.stg_orders",
      "marts.fct_daily_revenue",
    ]);
    const zero = Catalog.getLineage("raw.shop_orders", {direction: "downstream", depth: 0});
    assert.deepEqual(zero.nodes.map((node) => node.name), ["raw.shop_orders"]);
    const up = Catalog.getLineage("marts.fct_daily_revenue", {direction: "upstream", depth: 1});
    assert.deepEqual(up.nodes.map((node) => node.name).sort(), [
      "marts.dim_customer",
      "marts.fct_daily_revenue",
      "raw.gl_journal_lines",
      "staging.stg_orders",
      "staging.stg_payments",
    ]);
    assert.equal(Catalog.getLineage("raw.shop_orders", {direction: "sideways"}).ok, false);
    assert.equal(Catalog.getLineage("missing.table", {direction: "both"}).ok, false);
  }

  /**
   * Breaking changes name a rule. Additive and optional-column changes do not.
   */
  static testChanges() {
    const dropId = Catalog.checkChange("staging.stg_orders", {kind: "drop_column", column: "order_id"});
    const dropStatus = Catalog.checkChange("staging.stg_orders", {kind: "drop_column", column: "status"});
    assert.equal(dropId.breaking, true);
    assert.equal(dropStatus.breaking, true);
    assert.match(dropId.rules[0].text, /order_id/);
    assert.match(dropStatus.rules[0].text, /status/);
    assert.equal(dropId.blast.counts.datasets, 2);
    assert.equal(dropId.blast.counts.jobs, 2);
    assert.equal(dropId.blast.counts.dashboards, 0);
    assert.equal(dropId.blast.highestTier, null);
    const dropGift = Catalog.checkChange("staging.stg_orders", {kind: "drop_column", column: "gift_note"});
    assert.equal(dropGift.breaking, false);
    assert.equal(dropGift.blast.counts.datasets, 0);
    const gross = Catalog.checkChange("staging.stg_orders", {kind: "drop_column", column: "gross_cents"});
    assert.equal(gross.breaking, true);
    assert.equal(gross.blast.counts.dashboards, 1);
    assert.equal(gross.blast.highestTier, 1);
    assert.equal(Catalog.checkChange("staging.stg_orders", {kind: "rename_column", column: "order_id", to: "order_key"}).breaking, true);
    assert.equal(Catalog.checkChange("staging.stg_orders", {kind: "rename_column", column: "gift_note", to: "note"}).breaking, false);
    assert.equal(Catalog.checkChange("staging.stg_orders", {kind: "change_type", column: "order_id", to: "string"}).breaking, false);
    assert.equal(Catalog.checkChange("staging.stg_orders", {kind: "change_type", column: "order_id", to: "integer"}).breaking, true);
    assert.equal(Catalog.checkChange("staging.stg_orders", {kind: "make_nullable", column: "order_id"}).breaking, true);
    assert.equal(Catalog.checkChange("staging.stg_orders", {kind: "make_nullable", column: "gift_note"}).breaking, false);
    assert.equal(Catalog.checkChange("staging.stg_orders", {kind: "add_enum_value", column: "status", to: "returned"}).breaking, true);
    assert.equal(Catalog.checkChange("staging.stg_orders", {kind: "add_enum_value", column: "status", to: "placed"}).breaking, false);
    const added = Catalog.checkChange("staging.stg_orders", {kind: "add_column", column: "gift_wrap", to: "string"});
    assert.equal(added.breaking, false);
    assert.equal(added.blast.counts.datasets, 2);
    assert.equal(added.blast.highestTier, 1);
    assert.equal(Catalog.checkChange("staging.stg_orders", {kind: "add_column", column: "order_id", to: "string"}).ok, false);
    assert.equal(Catalog.checkChange("staging.stg_orders", {kind: "add_enum_value", column: "gift_note", to: "hi"}).ok, false);
    assert.equal(Catalog.checkChange("staging.stg_orders", {kind: "rename_column", column: "order_id"}).ok, false);
    assert.equal(Catalog.checkChange("staging.stg_orders", {kind: "drop_column", column: "nope"}).ok, false);
    assert.equal(Catalog.checkChange("no.table", {kind: "drop_column", column: "order_id"}).ok, false);
    assert.equal(Catalog.checkChange("staging.stg_orders", {kind: "shuffle", column: "order_id"}).ok, false);
    assert.equal(Catalog.checkChange("staging.stg_orders", {kind: "drop_column", column: "c".repeat(64)}).ok, false);
    assert.equal(Catalog.checkChange("staging.stg_orders", {kind: "drop_column", column: "c".repeat(65)}).ok, false);
  }

  /**
   * Column impact is narrower than dataset impact. Incidents name who to notify.
   */
  static testImpactAndIncidents() {
    const table = Catalog.downstreamImpact("staging.stg_orders");
    const column = Catalog.downstreamImpact("staging.stg_orders", "order_id");
    assert.equal(table.counts.dashboards, 1);
    assert.equal(column.counts.datasets, 2);
    assert.equal(column.counts.jobs, 2);
    assert.equal(column.counts.dashboards, 0);
    assert.equal(column.highestTier, null);
    assert.deepEqual(column.owners.map((owner) => owner.team), ["finance-analytics", "shop-platform"]);
    assert.equal(Catalog.downstreamImpact("staging.stg_orders", "missing").ok, false);
    const explained = Catalog.explainBreak("CB-1042");
    assert.equal(explained.ok, true);
    assert.match(explained.incident.rootCause, /connector upgrade/);
    assert.equal(explained.incident.status, "open");
    assert.equal(explained.blast.highestTier, 1);
    assert.deepEqual(explained.blast.owners.map((owner) => owner.email).sort(), [
      "oncall.finance@lakeshore.example",
      "oncall.payments@lakeshore.example",
    ]);
    assert.equal(Catalog.explainBreak("CB-0000").ok, false);
    const listed = Catalog.listIncidents();
    assert.deepEqual(listed.incidents.map((item) => item.id), ["CB-0994", "CB-1042", "CB-1031"]);
    assert.deepEqual(Catalog.listIncidents({status: "open"}).incidents.map((item) => item.id), ["CB-1042"]);
    assert.equal(Catalog.listIncidents({status: "closed"}).ok, false);
  }

  /**
   * The bridge shares every read with every caller and does not share the write.
   */
  static async testBridge() {
    const definitions = [];
    await registerBridge({register: (definition) => definitions.push(definition)});
    const names = definitions.map((definition) => definition.name);
    assert.deepEqual(names, [
      "list_datasets",
      "get_dataset",
      "get_lineage",
      "check_change",
      "downstream_impact",
      "explain_break",
      "list_incidents",
    ]);
    for (const definition of definitions) {
      assert.equal(definition.effect, "read");
      assert.equal(definition.availability, "bridge");
      assert.deepEqual(definition.callerOrigins, ["*"]);
    }
    assert.ok(!names.includes("save_change_note"));
    assert.ok(!names.includes("get_catalog_state"));
    const check = definitions.find((definition) => definition.name === "check_change");
    const result = check.execute({
      dataset: "staging.stg_orders",
      change: {kind: "drop_column", column: "order_id"},
    });
    assert.equal(result.breaking, true);
    assert.equal(result.blast.counts.datasets, 2);
    const bad = definitions.find((definition) => definition.name === "get_dataset").execute({name: "nope"});
    assert.equal(bad.ok, false);
  }
}

test("filters and bad list input", CatalogTest.testLists);
test("dataset contract and unknown name", CatalogTest.testDataset);
test("lineage depth and a bad direction", CatalogTest.testLineage);
test("breaking and non-breaking changes", CatalogTest.testChanges);
test("impact counts and incidents", CatalogTest.testImpactAndIncidents);
test("bridge shares reads only, with every caller", CatalogTest.testBridge);
