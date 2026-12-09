// The catalog page. Buttons and the assistant call the same methods.
import { Catalog } from "./catalog.js";

const DRAFT_KEY = "contract-desk.drafts";
const NOTE_MAX = 500;
const CHANGE_MAX = 240;

/**
 * A tiny localStorage stand-in for when the page is loaded without one.
 */
class MemoryStorage {
  /**
   * Create an empty store.
   */
  constructor() {
    this.map = new Map();
  }

  /**
   * Read one key.
   *
   * :param key: The storage key.
   * :return: The value, or null.
   */
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }

  /**
   * Store one key.
   *
   * :param key: The storage key.
   * :param value: The value.
   */
  setItem(key, value) {
    this.map.set(String(key), String(value));
  }

  /**
   * Remove one key.
   *
   * :param key: The storage key.
   */
  removeItem(key) {
    this.map.delete(key);
  }
}

/**
 * The storage the drafts use. Tests may set localStorage before this module loads.
 *
 * :return: localStorage, or a memory store.
 */
function draftStore() {
  try {
    if (typeof localStorage !== "undefined" && localStorage) {
      return localStorage;
    }
  } catch {
    // A blocked storage API falls through to memory.
  }
  if (!draftStore.memory) {
    draftStore.memory = new MemoryStorage();
  }
  return draftStore.memory;
}

/**
 * The human catalog UI and the draft notices.
 *
 * Reads render only when a person uses the forms. The assistant's read actions
 * call Catalog directly, so answering a question does not replace the page.
 */
export class DeskPage {
  /**
   * Fill the controls and show the route in the address, or the catalog.
   */
  constructor() {
    this.route = "catalog";
    this.incidentId = "";
    this.drafts = this.loadDrafts();
    this.fillSelect("filter-domain", DeskPage.options(Catalog.DOMAINS, "All domains"), "all");
    this.fillSelect("filter-layer", DeskPage.options(Catalog.LAYERS, "All layers"), "all");
    this.fillSelect("filter-owner", DeskPage.teamOptions(), "all");
    this.fillSelect("check-dataset", DeskPage.datasetOptions(), Catalog.datasetNames()[0]);
    this.fillSelect("check-kind", [
      {value: "drop_column", label: "Drop column"},
      {value: "rename_column", label: "Rename column"},
      {value: "change_type", label: "Change type"},
      {value: "make_nullable", label: "Make nullable"},
      {value: "add_enum_value", label: "Add enum value"},
      {value: "add_column", label: "Add column"},
    ], "drop_column");
    this.fillSelect("note-dataset", DeskPage.datasetOptions(), Catalog.datasetNames()[0]);
    this.fillSelect("incident-status", [
      {value: "all", label: "All statuses"},
      {value: "open", label: "Open"},
      {value: "resolved", label: "Resolved"},
      {value: "monitoring", label: "Monitoring"},
    ], "all");
    document.getElementById("filter-form").addEventListener("submit", (event) => {
      event.preventDefault();
      this.applyFilters();
    });
    document.getElementById("check-form").addEventListener("submit", (event) => {
      event.preventDefault();
      this.runCheck();
    });
    document.getElementById("note-form").addEventListener("submit", (event) => {
      event.preventDefault();
      this.saveChangeNote({
        dataset: document.getElementById("note-dataset").value,
        change: document.getElementById("note-change").value,
        note: document.getElementById("note-text").value,
      });
    });
    document.getElementById("incident-form").addEventListener("submit", (event) => {
      event.preventDefault();
      this.renderIncidents();
    });
    this.renderDrafts();
    this.showFromHash();
  }

  /**
   * Options for a list of plain values, with an "all" row first.
   *
   * :param values: The values.
   * :param allLabel: The label for the all row.
   * :return: The options.
   */
  static options(values, allLabel) {
    const options = [{value: "all", label: allLabel}];
    for (const value of values) {
      options.push({value: value, label: value});
    }
    return options;
  }

  /**
   * Dataset options.
   *
   * :return: The options.
   */
  static datasetOptions() {
    const options = [];
    for (const name of Catalog.datasetNames()) {
      options.push({value: name, label: name});
    }
    return options;
  }

  /**
   * Owner options, labeled with the team name.
   *
   * :return: The options.
   */
  static teamOptions() {
    const listed = Catalog.listDatasets();
    const options = [{value: "all", label: "All teams"}];
    const seen = new Set();
    for (const row of listed.datasets) {
      if (!seen.has(row.owner.team)) {
        seen.add(row.owner.team);
        options.push({value: row.owner.team, label: row.owner.name});
      }
    }
    return options;
  }

  /**
   * Replace the options in a select and choose one value.
   *
   * :param id: The select id.
   * :param options: Objects with value and label.
   * :param selected: The value to select.
   */
  fillSelect(id, options, selected) {
    const select = document.getElementById(id);
    const nodes = [];
    for (const option of options) {
      nodes.push(new Option(option.label, option.value));
    }
    select.replaceChildren(...nodes);
    select.value = selected;
  }

  /**
   * The address hash, or the catalog when there is no window.
   *
   * :return: The hash, including "#".
   */
  hash() {
    if (typeof window === "undefined" || !window.location) {
      return "#/";
    }
    return window.location.hash || "#/";
  }

  /**
   * Show the view the hash names.
   */
  showFromHash() {
    const body = this.hash().replace(/^#\/?/, "");
    const parts = body.split("/").filter(Boolean).map(DeskPage.decode);
    const head = parts[0] || "catalog";
    if (head === "dataset" && parts[1]) {
      this.showDataset(parts[1]);
      return;
    }
    if (head === "check") {
      this.setView("view-check");
      return;
    }
    if (head === "incidents") {
      this.incidentId = parts[1] || "";
      this.renderIncidents();
      return;
    }
    if (head === "agents") {
      this.setView("view-agents");
      return;
    }
    this.applyFilters();
  }

  /**
   * Decode one hash segment.
   *
   * :param part: The raw segment.
   * :return: The decoded text, or the raw segment when it is not valid encoding.
   */
  static decode(part) {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  }

  /**
   * Show one view and remember its name.
   *
   * :param id: The view element id.
   */
  setView(id) {
    this.route = id.replace(/^view-/, "");
    for (const view of ["view-catalog", "view-dataset", "view-check", "view-incidents", "view-agents"]) {
      document.getElementById(view).hidden = view !== id;
    }
  }

  /**
   * Apply the catalog filters and show the list. A refusal keeps the list.
   *
   * :return: The list result.
   */
  applyFilters() {
    this.setView("view-catalog");
    const result = Catalog.listDatasets({
      domain: document.getElementById("filter-domain").value,
      layer: document.getElementById("filter-layer").value,
      owner: document.getElementById("filter-owner").value,
      text: document.getElementById("filter-text").value,
    });
    const error = document.getElementById("catalog-error");
    const field = document.getElementById("filter-text");
    field.setCustomValidity("");
    if (!result.ok) {
      error.textContent = result.reason;
      if (result.field === "text") {
        field.setCustomValidity(result.reason);
      }
      return result;
    }
    error.textContent = "";
    const noun = result.count === 1 ? "dataset" : "datasets";
    document.getElementById("catalog-count").textContent = `${result.count} ${noun}`;
    const items = [];
    for (const row of result.datasets) {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = `#/dataset/${encodeURIComponent(row.name)}`;
      link.textContent = row.name;
      const meta = document.createElement("span");
      const pii = row.pii ? " / PII" : "";
      meta.textContent = ` ${row.domain} / ${row.layer} / ${row.owner.name}${pii} / ${row.freshness}`;
      item.append(link, meta);
      items.push(item);
    }
    document.getElementById("catalog-list").replaceChildren(...items);
    return result;
  }

  /**
   * Show one dataset: schema, contract and lineage.
   *
   * :param name: The dataset name.
   * :return: The dataset result.
   */
  showDataset(name) {
    this.setView("view-dataset");
    const result = Catalog.getDataset(name);
    const error = document.getElementById("dataset-error");
    if (!result.ok) {
      error.textContent = result.reason;
      document.getElementById("dataset-title").textContent = "Dataset";
      document.getElementById("dataset-summary").textContent = "";
      document.getElementById("schema-table").replaceChildren();
      document.getElementById("contract-card").replaceChildren();
      document.getElementById("lineage-list").replaceChildren();
      return result;
    }
    error.textContent = "";
    const dataset = result.dataset;
    document.getElementById("dataset-title").textContent = dataset.name;
    document.getElementById("dataset-summary").textContent = `${dataset.description} Owner: ${dataset.owner.name} (${dataset.owner.email}). Freshness: ${dataset.freshness}. About ${dataset.rowCount.toLocaleString("en-US")} rows.`;
    const table = document.getElementById("schema-table");
    table.replaceChildren();
    const head = document.createElement("tr");
    for (const label of ["Column", "Type", "Nullable", "PII", "Description"]) {
      const cell = document.createElement("th");
      cell.textContent = label;
      head.append(cell);
    }
    table.append(head);
    for (const column of dataset.columns) {
      const row = document.createElement("tr");
      for (const value of [column.name, column.type, column.nullable ? "yes" : "no", column.pii ? "yes" : "no", column.description]) {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.append(cell);
      }
      table.append(row);
    }
    const contract = dataset.contract;
    const card = document.createElement("p");
    card.textContent = `Contract v${contract.version}. Required: ${contract.requiredColumns.join(", ")}. Not null: ${contract.notNull.join(", ")}. Freshness: ${contract.freshness}. ${contract.breakingChangePolicy}`;
    document.getElementById("contract-card").replaceChildren(card);
    const lineage = Catalog.getLineage(name, {direction: "both", depth: 3});
    const impact = Catalog.downstreamImpact(name);
    const upstream = [];
    const downstream = [];
    for (const node of lineage.nodes) {
      if (node.direction === "upstream") {
        upstream.push(node.name);
      }
      if (node.direction === "downstream") {
        downstream.push(node.name);
      }
    }
    const up = document.createElement("p");
    up.textContent = `Upstream: ${upstream.join(", ") || "none"}`;
    const down = document.createElement("p");
    down.textContent = `Downstream: ${downstream.join(", ") || "none"}`;
    const blast = document.createElement("p");
    blast.textContent = `Jobs: ${impact.jobs.map((job) => job.id).join(", ") || "none"}. Dashboards: ${impact.dashboards.map((board) => `${board.name} (tier ${board.tier})`).join(", ") || "none"}. Highest tier: ${impact.highestTier === null ? "none" : impact.highestTier}.`;
    document.getElementById("lineage-list").replaceChildren(up, down, blast);
    return result;
  }

  /**
   * Run the contract check form and show the blast radius.
   *
   * :return: The check result.
   */
  runCheck() {
    this.setView("view-check");
    const result = Catalog.checkChange(document.getElementById("check-dataset").value, {
      kind: document.getElementById("check-kind").value,
      column: document.getElementById("check-column").value,
      to: document.getElementById("check-to").value,
    });
    const error = document.getElementById("check-error");
    document.getElementById("check-column").setCustomValidity("");
    document.getElementById("check-to").setCustomValidity("");
    if (!result.ok) {
      error.textContent = result.reason;
      const fieldId = result.field === "to" ? "check-to" : "check-column";
      document.getElementById(fieldId).setCustomValidity(result.reason);
      return result;
    }
    error.textContent = "";
    const paragraph = document.createElement("p");
    paragraph.textContent = DeskPage.formatCheck(result);
    document.getElementById("check-summary").replaceChildren(paragraph);
    return result;
  }

  /**
   * The contract-check text the page shows.
   *
   * :param result: A successful checkChange result.
   * :return: The lines.
   */
  static formatCheck(result) {
    const blast = result.blast;
    const rules = result.rules.length ? result.rules.map((rule) => rule.text).join(" ") : "none";
    const datasets = blast.datasets.map((item) => item.name).join(", ") || "none";
    const jobs = blast.jobs.map((item) => item.id).join(", ") || "none";
    const boards = blast.dashboards.map((item) => `${item.name} (tier ${item.tier})`).join(", ") || "none";
    const owners = blast.owners.map((item) => item.email).join(", ");
    return [
      result.breaking ? "Breaking: yes" : "Breaking: no",
      `Rules: ${rules}`,
      `Downstream datasets (${blast.counts.datasets}): ${datasets}`,
      `Jobs (${blast.counts.jobs}): ${jobs}`,
      `Dashboards (${blast.counts.dashboards}): ${boards}`,
      `Owners: ${owners}`,
      `Highest tier: ${blast.highestTier === null ? "none" : blast.highestTier}`,
    ].join("\n");
  }

  /**
   * Show the incident list and, when an id is selected, its explanation.
   *
   * :return: The list result.
   */
  renderIncidents() {
    this.setView("view-incidents");
    const result = Catalog.listIncidents({status: document.getElementById("incident-status").value});
    const error = document.getElementById("incident-error");
    if (!result.ok) {
      error.textContent = result.reason;
      return result;
    }
    error.textContent = "";
    const items = [];
    for (const incident of result.incidents) {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = `#/incidents/${incident.id}`;
      link.textContent = `${incident.id} ${incident.status} ${incident.date} ${incident.dataset}`;
      item.append(link);
      items.push(item);
    }
    document.getElementById("incident-list").replaceChildren(...items);
    const detail = document.getElementById("incident-detail");
    if (!this.incidentId) {
      detail.replaceChildren();
      return result;
    }
    const explained = Catalog.explainBreak(this.incidentId);
    if (!explained.ok) {
      error.textContent = explained.reason;
      detail.replaceChildren();
      return explained;
    }
    const paragraph = document.createElement("p");
    paragraph.textContent = DeskPage.formatIncident(explained);
    detail.replaceChildren(paragraph);
    return result;
  }

  /**
   * The incident text the page shows.
   *
   * :param result: A successful explainBreak result.
   * :return: The lines.
   */
  static formatIncident(result) {
    const incident = result.incident;
    const blast = result.blast;
    const datasets = blast.datasets.map((item) => item.name).join(", ") || "none";
    const owners = blast.owners.map((item) => item.email).join(", ");
    return [
      incident.id,
      `Status: ${incident.status}`,
      `Date: ${incident.date}`,
      `Dataset: ${incident.dataset}`,
      `What changed: ${incident.whatChanged}`,
      `Rule: ${incident.rule}`,
      `Root cause: ${incident.rootCause}`,
      `Downstream datasets: ${datasets}`,
      `Notify: ${owners}`,
      `Highest tier: ${blast.highestTier === null ? "none" : blast.highestTier}`,
    ].join("\n");
  }

  /**
   * Read the drafts from storage.
   *
   * :return: The drafts. A broken store becomes an empty list.
   */
  loadDrafts() {
    const raw = draftStore().getItem(DRAFT_KEY);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return [];
      }
      return parsed;
    } catch {
      return [];
    }
  }

  /**
   * Write the drafts to storage.
   */
  persistDrafts() {
    draftStore().setItem(DRAFT_KEY, JSON.stringify(this.drafts));
  }

  /**
   * The next draft id, from the ids still on the page.
   *
   * :return: An id such as DN-1.
   */
  nextDraftId() {
    let max = 0;
    for (const draft of this.drafts) {
      const number = Number(String(draft.id).slice(3));
      if (number > max) {
        max = number;
      }
    }
    return `DN-${max + 1}`;
  }

  /**
   * Clear the draft form's error. Does not move focus.
   */
  clearNoteError() {
    document.getElementById("note-error").textContent = "";
    for (const id of ["note-dataset", "note-change", "note-text"]) {
      document.getElementById(id).setCustomValidity("");
    }
  }

  /**
   * Show the draft error on the matching field. Does not move focus.
   *
   * :param result: A refusal with reason and field.
   */
  showNoteError(result) {
    document.getElementById("note-error").textContent = result.reason;
    const ids = {dataset: "note-dataset", change: "note-change", note: "note-text"};
    const field = document.getElementById(ids[result.field] || "note-text");
    field.setCustomValidity(result.reason);
  }

  /**
   * Save a draft change notice on the My drafts panel.
   *
   * :param input: dataset, change and note.
   * :return: The draft, or a refusal. A refusal changes nothing.
   */
  saveChangeNote(input) {
    const dataset = Catalog.text(input.dataset);
    const change = Catalog.text(input.change);
    const note = Catalog.text(input.note);
    if (!Catalog.findDataset(dataset)) {
      const result = Catalog.refuse(`No dataset named ${dataset || "(blank)"}.`, "dataset");
      this.showNoteError(result);
      return result;
    }
    if (!change) {
      const result = Catalog.refuse("Describe the change in a few words.", "change");
      this.showNoteError(result);
      return result;
    }
    if (change.length > CHANGE_MAX) {
      const result = Catalog.refuse(`The change must be ${CHANGE_MAX} characters or fewer.`, "change");
      this.showNoteError(result);
      return result;
    }
    if (!note) {
      const result = Catalog.refuse("Write a note for the draft.", "note");
      this.showNoteError(result);
      return result;
    }
    if (note.length > NOTE_MAX) {
      const result = Catalog.refuse(`The note must be ${NOTE_MAX} characters or fewer.`, "note");
      this.showNoteError(result);
      return result;
    }
    const draft = {
      id: this.nextDraftId(),
      dataset: dataset,
      change: change,
      note: note,
    };
    this.drafts.push(draft);
    this.persistDrafts();
    this.renderDrafts();
    this.clearNoteError();
    return {ok: true, draft: structuredClone(draft), drafts: structuredClone(this.drafts)};
  }

  /**
   * Remove one draft. Other drafts stay.
   *
   * :param id: The draft id.
   * :return: The remaining drafts, or a refusal.
   */
  removeChangeNote(id) {
    const draftId = Catalog.text(id);
    if (!draftId) {
      const result = Catalog.refuse("Name the draft to remove.", "id");
      this.showNoteError(result);
      return result;
    }
    if (draftId.length > 40) {
      const result = Catalog.refuse("Draft ids must be 40 characters or fewer.", "id");
      this.showNoteError(result);
      return result;
    }
    const index = this.drafts.findIndex((draft) => draft.id === draftId);
    if (index < 0) {
      const result = Catalog.refuse(`No draft named ${draftId}.`, "id");
      this.showNoteError(result);
      return result;
    }
    this.drafts.splice(index, 1);
    this.persistDrafts();
    this.renderDrafts();
    this.clearNoteError();
    return {ok: true, removed: draftId, drafts: structuredClone(this.drafts)};
  }

  /**
   * Draw the My drafts panel from this.drafts.
   */
  renderDrafts() {
    const summary = document.getElementById("drafts-summary");
    const list = document.getElementById("drafts-list");
    if (this.drafts.length === 0) {
      summary.textContent = "No drafts yet.";
      list.replaceChildren();
      return;
    }
    summary.textContent = this.drafts.length === 1 ? "1 draft" : `${this.drafts.length} drafts`;
    const items = [];
    for (const draft of this.drafts) {
      const item = document.createElement("li");
      const text = document.createElement("p");
      text.textContent = `${draft.id} | ${draft.dataset} | ${draft.change} | ${draft.note}`;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `Remove ${draft.id}`;
      button.addEventListener("click", () => {
        this.removeChangeNote(draft.id);
      });
      item.append(text, button);
      items.push(item);
    }
    list.replaceChildren(...items);
  }

  /**
   * Today's date in the form the actions use, and with its weekday.
   *
   * :return: iso (YYYY-MM-DD) and label.
   */
  static today() {
    const date = new Date();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return {
      iso: `${date.getFullYear()}-${month}-${day}`,
      label: date.toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric", year: "numeric"}),
    };
  }

  /**
   * The page state as plain JSON. Copies drafts. Does not render.
   *
   * :return: The state.
   */
  getState() {
    return {
      ok: true,
      notice: document.getElementById("page-about").textContent,
      contact: document.getElementById("page-contact").textContent,
      limits: document.getElementById("page-limits").textContent,
      today: DeskPage.today(),
      datasetNames: Catalog.datasetNames(),
      domains: Catalog.DOMAINS.slice(),
      layers: Catalog.LAYERS.slice(),
      owners: Catalog.ownerTeams(),
      filters: {
        domain: document.getElementById("filter-domain").value,
        layer: document.getElementById("filter-layer").value,
        owner: document.getElementById("filter-owner").value,
        text: document.getElementById("filter-text").value,
      },
      route: this.route,
      drafts: structuredClone(this.drafts),
      draftCount: this.drafts.length,
    };
  }
}

/**
 * The one page object. The assistant and the buttons share it.
 */
export class App {
  static page = new DeskPage();
}

if (typeof window !== "undefined") {
  window.addEventListener("hashchange", () => {
    App.page.showFromHash();
  });
}
