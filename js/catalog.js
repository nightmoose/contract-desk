// Catalog, contracts, lineage and blast radius for Contract Desk.
// The page and the agent actions both call these functions. They read the
// static JSON in data/ and never touch the network or the page.
import rawCatalog from "../data/catalog.json" with { type: "json" };

/**
 * Shared rules and lookups for the Lakeshore Cycle Co. data catalog.
 *
 * Every public function returns plain JSON. Bad input returns
 * {ok: false, reason, field} and reads nothing that would change state.
 * There is no state here: drafts live on the page.
 */
export class Catalog {
  /**
   * Policy quoted on every contract card. checkChange follows this text.
   */
  static BREAKING_POLICY = "Dropping or renaming a required column, changing the type of a contracted column, making a not-null column nullable, or adding a value to a closed enum is breaking. Adding a column, or dropping or renaming a column the contract does not require, is not breaking.";

  /**
   * How far a lineage walk may go. The catalog graph is shallower than this.
   */
  static MAX_DEPTH = 12;

  /**
   * Default lineage depth when the caller does not pass one.
   */
  static DEFAULT_DEPTH = 4;

  /**
   * Schema-change kinds the contract check understands.
   */
  static CHANGE_KINDS = [
    "drop_column",
    "rename_column",
    "change_type",
    "make_nullable",
    "add_enum_value",
    "add_column",
  ];

  /**
   * Incident statuses the catalog records.
   */
  static INCIDENT_STATUSES = ["open", "resolved", "monitoring"];

  /**
   * Domains, in the order filters show them.
   */
  static DOMAINS = ["orders", "payments", "inventory", "customers", "marketing", "finance"];

  /**
   * Warehouse layers, in the order filters show them.
   */
  static LAYERS = ["raw", "staging", "mart", "dashboard"];

  /**
   * Longest free-text search the list accepts.
   */
  static TEXT_MAX = 80;

  /**
   * Longest column or type name a change may name.
   */
  static NAME_MAX = 64;

  /**
   * Return a deep copy so callers cannot edit the catalog.
   *
   * :param value: Any JSON value.
   * :return: A copy.
   */
  static copy(value) {
    return structuredClone(value);
  }

  /**
   * Refuse a call.
   *
   * :param reason: The sentence the page and the agent show.
   * :param field: The argument that failed, when there is one.
   * :return: The refusal.
   */
  static refuse(reason, field) {
    const result = {ok: false, reason: reason};
    if (field) {
      result.field = field;
    }
    return result;
  }

  /**
   * The team record for an id.
   *
   * :param teamId: A key of catalog.teams.
   * :return: The team id, display name and on-call email.
   */
  static team(teamId) {
    const record = rawCatalog.teams[teamId];
    return {
      team: teamId,
      name: record.name,
      email: record.email,
    };
  }

  /**
   * Dataset names in catalog order.
   *
   * :return: The names.
   */
  static datasetNames() {
    const names = [];
    for (const dataset of rawCatalog.datasets) {
      names.push(dataset.name);
    }
    return names;
  }

  /**
   * Team ids in a stable order.
   *
   * :return: The ids.
   */
  static ownerTeams() {
    return Object.keys(rawCatalog.teams);
  }

  /**
   * Incident ids in file order.
   *
   * :return: The ids.
   */
  static incidentIds() {
    const ids = [];
    for (const incident of rawCatalog.incidents) {
      ids.push(incident.id);
    }
    return ids;
  }

  /**
   * Find one dataset record.
   *
   * :param name: The dataset name.
   * :return: The raw record, or null.
   */
  static findDataset(name) {
    for (const dataset of rawCatalog.datasets) {
      if (dataset.name === name) {
        return dataset;
      }
    }
    return null;
  }

  /**
   * A column on a dataset.
   *
   * :param dataset: A raw dataset record.
   * :param column: The column name.
   * :return: The column, or null.
   */
  static findColumn(dataset, column) {
    for (const item of dataset.columns) {
      if (item.name === column) {
        return item;
      }
    }
    return null;
  }

  /**
   * The public shape of one dataset, including its contract and owner.
   *
   * :param dataset: A raw dataset record.
   * :return: A copy safe to return.
   */
  static presentDataset(dataset) {
    let pii = false;
    const columns = [];
    const types = {};
    for (const column of dataset.columns) {
      if (column.pii) {
        pii = true;
      }
      columns.push(Catalog.copy(column));
      types[column.name] = column.type;
    }
    return {
      name: dataset.name,
      domain: dataset.domain,
      layer: dataset.layer,
      owner: Catalog.team(dataset.owner),
      description: dataset.description,
      freshness: dataset.freshness,
      rowCount: dataset.rowCount,
      pii: pii,
      columns: columns,
      contract: {
        version: dataset.contract.version,
        requiredColumns: Catalog.copy(dataset.contract.requiredColumns),
        types: types,
        enums: Catalog.copy(dataset.contract.enums),
        notNull: Catalog.copy(dataset.contract.notNull),
        freshness: dataset.contract.freshness,
        breakingChangePolicy: Catalog.BREAKING_POLICY,
      },
    };
  }

  /**
   * A short row for the catalog list.
   *
   * :param dataset: A raw dataset record.
   * :return: The row.
   */
  static presentSummary(dataset) {
    let pii = false;
    for (const column of dataset.columns) {
      if (column.pii) {
        pii = true;
        break;
      }
    }
    return {
      name: dataset.name,
      domain: dataset.domain,
      layer: dataset.layer,
      owner: Catalog.team(dataset.owner),
      description: dataset.description,
      freshness: dataset.freshness,
      rowCount: dataset.rowCount,
      pii: pii,
    };
  }

  /**
   * Normalize a filter string.
   *
   * :param value: The caller's value.
   * :return: A trimmed string. Missing becomes "".
   */
  static text(value) {
    if (value === undefined || value === null) {
      return "";
    }
    return String(value).trim();
  }

  /**
   * List datasets that match the filters.
   *
   * :param query: Optional domain, layer, owner and text.
   * :return: The matching summaries, or a refusal.
   */
  static listDatasets(query = {}) {
    const domain = Catalog.text(query.domain);
    const layer = Catalog.text(query.layer);
    const owner = Catalog.text(query.owner);
    const text = Catalog.text(query.text);
    if (domain && domain !== "all" && !Catalog.DOMAINS.includes(domain)) {
      return Catalog.refuse(`No domain named ${domain}.`, "domain");
    }
    if (layer && layer !== "all" && !Catalog.LAYERS.includes(layer)) {
      return Catalog.refuse(`No layer named ${layer}.`, "layer");
    }
    if (owner && owner !== "all" && !rawCatalog.teams[owner]) {
      return Catalog.refuse(`No team named ${owner}.`, "owner");
    }
    if (text.length > Catalog.TEXT_MAX) {
      return Catalog.refuse(`Search text must be ${Catalog.TEXT_MAX} characters or fewer.`, "text");
    }
    const needle = text.toLowerCase();
    const datasets = [];
    for (const dataset of rawCatalog.datasets) {
      if (domain && domain !== "all" && dataset.domain !== domain) {
        continue;
      }
      if (layer && layer !== "all" && dataset.layer !== layer) {
        continue;
      }
      if (owner && owner !== "all" && dataset.owner !== owner) {
        continue;
      }
      if (needle) {
        const haystack = [
          dataset.name,
          dataset.domain,
          dataset.layer,
          dataset.description,
          dataset.owner,
        ];
        for (const column of dataset.columns) {
          haystack.push(column.name);
        }
        if (!haystack.join(" ").toLowerCase().includes(needle)) {
          continue;
        }
      }
      datasets.push(Catalog.presentSummary(dataset));
    }
    return {
      ok: true,
      notice: rawCatalog.notice,
      contact: rawCatalog.contact,
      datasets: datasets,
      count: datasets.length,
    };
  }

  /**
   * Return one dataset with its schema, contract and owner.
   *
   * :param name: The dataset name.
   * :return: The dataset, or a refusal.
   */
  static getDataset(name) {
    const dataset = Catalog.findDataset(Catalog.text(name));
    if (!dataset) {
      return Catalog.refuse(`No dataset named ${Catalog.text(name) || "(blank)"}.`, "dataset");
    }
    return {ok: true, dataset: Catalog.presentDataset(dataset)};
  }

  /**
   * Walk lineage from a dataset.
   *
   * :param name: The dataset name.
   * :param options: direction is upstream, downstream or both. depth defaults to 4.
   * :return: The root, the reached datasets and the edges, or a refusal.
   */
  static getLineage(name, options = {}) {
    const dataset = Catalog.findDataset(Catalog.text(name));
    if (!dataset) {
      return Catalog.refuse(`No dataset named ${Catalog.text(name) || "(blank)"}.`, "dataset");
    }
    const direction = Catalog.text(options.direction) || "both";
    if (!["upstream", "downstream", "both"].includes(direction)) {
      return Catalog.refuse("Direction must be upstream, downstream or both.", "direction");
    }
    const depth = options.depth === undefined ? Catalog.DEFAULT_DEPTH : options.depth;
    if (!Number.isInteger(depth) || depth < 0 || depth > Catalog.MAX_DEPTH) {
      return Catalog.refuse(`Depth must be an integer from 0 to ${Catalog.MAX_DEPTH}.`, "depth");
    }
    const directions = direction === "both" ? ["upstream", "downstream"] : [direction];
    const nodes = [{name: dataset.name, depth: 0, direction: "self"}];
    const edges = [];
    const seenEdges = new Set();
    for (const way of directions) {
      const walked = Catalog.walk(dataset.name, way, depth);
      for (const node of walked.nodes) {
        nodes.push(node);
      }
      for (const edge of walked.edges) {
        const key = `${edge.from}->${edge.to}`;
        if (!seenEdges.has(key)) {
          seenEdges.add(key);
          edges.push(edge);
        }
      }
    }
    return {
      ok: true,
      dataset: dataset.name,
      direction: direction,
      depth: depth,
      nodes: nodes,
      edges: edges,
    };
  }

  /**
   * Walk one way from a dataset, not including the start.
   *
   * :param start: The dataset name.
   * :param direction: upstream or downstream.
   * :param depth: How many hops to take.
   * :return: Nodes and edges.
   */
  static walk(start, direction, depth) {
    const nodes = [];
    const edges = [];
    const seen = new Set([start]);
    const queue = [{name: start, depth: 0}];
    while (queue.length) {
      const current = queue.shift();
      if (current.depth >= depth) {
        continue;
      }
      for (const edge of rawCatalog.edges) {
        const next = direction === "upstream" ? edge.from : edge.to;
        const here = direction === "upstream" ? edge.to : edge.from;
        if (here !== current.name) {
          continue;
        }
        edges.push({
          from: edge.from,
          to: edge.to,
          columns: Catalog.copy(edge.columns),
        });
        if (!seen.has(next)) {
          seen.add(next);
          const node = {name: next, depth: current.depth + 1, direction: direction};
          nodes.push(node);
          queue.push(node);
        }
      }
    }
    return {nodes: nodes, edges: edges};
  }

  /**
   * Check one proposed schema change against the contract.
   *
   * :param datasetName: The dataset the change would land on.
   * :param change: kind, column and, when the kind needs it, to.
   * :return: The broken rules and the blast radius, or a refusal.
   */
  static checkChange(datasetName, change) {
    const dataset = Catalog.findDataset(Catalog.text(datasetName));
    if (!dataset) {
      return Catalog.refuse(`No dataset named ${Catalog.text(datasetName) || "(blank)"}.`, "dataset");
    }
    if (!change || typeof change !== "object" || Array.isArray(change)) {
      return Catalog.refuse("A change needs a kind and a column.", "change");
    }
    const kind = Catalog.text(change.kind);
    if (!Catalog.CHANGE_KINDS.includes(kind)) {
      return Catalog.refuse("Kind must be drop_column, rename_column, change_type, make_nullable, add_enum_value or add_column.", "kind");
    }
    const column = Catalog.text(change.column);
    const to = Catalog.text(change.to);
    if (!column) {
      return Catalog.refuse("Name the column this change acts on.", "column");
    }
    if (column.length > Catalog.NAME_MAX) {
      return Catalog.refuse(`Column names must be ${Catalog.NAME_MAX} characters or fewer.`, "column");
    }
    if (to.length > Catalog.NAME_MAX) {
      return Catalog.refuse(`The new name or type must be ${Catalog.NAME_MAX} characters or fewer.`, "to");
    }
    const existing = Catalog.findColumn(dataset, column);
    const needsTo = ["rename_column", "change_type", "add_enum_value", "add_column"].includes(kind);
    if (needsTo && !to) {
      return Catalog.refuse("This change needs a new name, type or enum value in to.", "to");
    }
    if (kind === "add_column") {
      if (existing) {
        return Catalog.refuse(`Column ${column} is already on ${dataset.name}.`, "column");
      }
      return Catalog.finishChange(dataset, {kind: kind, column: column, to: to}, [], "dataset");
    }
    if (!existing) {
      return Catalog.refuse(`Column ${column} is not on ${dataset.name}.`, "column");
    }
    const rules = Catalog.rulesFor(dataset, existing, kind, to);
    return Catalog.finishChange(dataset, {kind: kind, column: column, to: to}, rules, "column");
  }

  /**
   * The contract rules one change breaks. An empty list means it is not breaking.
   *
   * :param dataset: The raw dataset.
   * :param column: The column record.
   * :param kind: The change kind.
   * :param to: The new name, type or enum value.
   * :return: The broken rules.
   */
  static rulesFor(dataset, column, kind, to) {
    const contract = dataset.contract;
    const required = contract.requiredColumns.includes(column.name);
    const rules = [];
    if ((kind === "drop_column" || kind === "rename_column") && required) {
      rules.push({
        id: "required-column",
        text: `Contract v${contract.version} requires column ${column.name} to remain present.`,
      });
    }
    if (kind === "change_type" && to !== column.type) {
      rules.push({
        id: "type",
        text: `Contract v${contract.version} types ${column.name} as ${column.type}.`,
      });
    }
    if (kind === "make_nullable" && contract.notNull.includes(column.name)) {
      rules.push({
        id: "not-null",
        text: `Contract v${contract.version} says ${column.name} is not null.`,
      });
    }
    const allowed = contract.enums[column.name] || [];
    if (kind === "add_enum_value") {
      if (allowed.length === 0) {
        return [{
          id: "no-enum",
          text: "",
          refusal: true,
        }];
      }
      if (!allowed.includes(to)) {
        rules.push({
          id: "closed-enum",
          text: `Contract v${contract.version} closes ${column.name} to ${allowed.join(", ")}.`,
        });
      }
    }
    return rules;
  }

  /**
   * Package a change result with its blast radius.
   *
   * A refusal disguised as a rule (a column with no enum) stops here.
   *
   * :param dataset: The raw dataset.
   * :param change: The normalized change.
   * :param rules: Rules from rulesFor, which may hold a refusal.
   * :param scope: "column" or "dataset".
   * :return: The result, or a refusal.
   */
  static finishChange(dataset, change, rules, scope) {
    if (rules.length === 1 && rules[0].refusal) {
      return Catalog.refuse(`Column ${change.column} has no allowed values to extend.`, "column");
    }
    const breaking = rules.length > 0;
    const blast = Catalog.blast(dataset.name, scope === "column" ? change.column : "", scope);
    return {
      ok: true,
      dataset: dataset.name,
      change: change,
      breaking: breaking,
      rules: rules,
      policy: Catalog.BREAKING_POLICY,
      blast: blast,
    };
  }

  /**
   * Who is downstream of a dataset, and of one column when a column is named.
   *
   * :param datasetName: The dataset name.
   * :param column: Optional column name. Blank means the whole dataset.
   * :return: Datasets, jobs, dashboards, owners and the highest tier, or a refusal.
   */
  static downstreamImpact(datasetName, column) {
    const dataset = Catalog.findDataset(Catalog.text(datasetName));
    if (!dataset) {
      return Catalog.refuse(`No dataset named ${Catalog.text(datasetName) || "(blank)"}.`, "dataset");
    }
    const named = Catalog.text(column);
    if (named.length > Catalog.NAME_MAX) {
      return Catalog.refuse(`Column names must be ${Catalog.NAME_MAX} characters or fewer.`, "column");
    }
    if (named && !Catalog.findColumn(dataset, named)) {
      return Catalog.refuse(`Column ${named} is not on ${dataset.name}.`, "column");
    }
    const blast = Catalog.blast(dataset.name, named, named ? "column" : "dataset");
    return {
      ok: true,
      dataset: dataset.name,
      column: named,
      scope: named ? "column" : "dataset",
      ...blast,
    };
  }

  /**
   * Build the blast radius.
   *
   * Column scope follows column mappings. Dataset scope includes every
   * downstream dataset and every job or dashboard that reads one of them
   * or the dataset itself. The source dataset's owner is always notified.
   *
   * :param start: The dataset name.
   * :param column: The column, or "" for the whole dataset.
   * :param scope: "column" or "dataset".
   * :return: The blast lists and counts.
   */
  static blast(start, column, scope) {
    const reached = new Map();
    if (scope === "column") {
      reached.set(start, new Set([column]));
      Catalog.spreadColumn(start, column, reached);
    } else {
      reached.set(start, new Set(["*"]));
      for (const node of Catalog.walk(start, "downstream", Catalog.MAX_DEPTH).nodes) {
        reached.set(node.name, new Set(["*"]));
      }
    }
    const datasets = [];
    for (const name of reached.keys()) {
      if (name !== start) {
        const record = Catalog.findDataset(name);
        datasets.push({name: name, owner: Catalog.team(record.owner)});
      }
    }
    const jobs = [];
    for (const job of rawCatalog.jobs) {
      if (Catalog.consumerHits(job.reads, reached, scope)) {
        jobs.push({id: job.id, kind: job.kind, owner: Catalog.team(job.owner)});
      }
    }
    const dashboards = [];
    for (const board of rawCatalog.dashboards) {
      if (Catalog.consumerHits(board.reads, reached, scope)) {
        dashboards.push({
          id: board.id,
          name: board.name,
          tier: board.tier,
          owner: Catalog.team(board.owner),
        });
      }
    }
    const ownerIds = new Set([Catalog.findDataset(start).owner]);
    for (const item of datasets) {
      ownerIds.add(item.owner.team);
    }
    for (const item of jobs) {
      ownerIds.add(item.owner.team);
    }
    for (const item of dashboards) {
      ownerIds.add(item.owner.team);
    }
    const owners = [];
    for (const teamId of [...ownerIds].sort()) {
      owners.push(Catalog.team(teamId));
    }
    let highestTier = null;
    for (const board of dashboards) {
      if (highestTier === null || board.tier < highestTier) {
        highestTier = board.tier;
      }
    }
    return {
      scope: scope,
      datasets: datasets,
      jobs: jobs,
      dashboards: dashboards,
      owners: owners,
      highestTier: highestTier,
      counts: {
        datasets: datasets.length,
        jobs: jobs.length,
        dashboards: dashboards.length,
        owners: owners.length,
      },
    };
  }

  /**
   * Follow column mappings downstream, recording the name each dataset uses.
   *
   * :param start: The dataset the column starts on.
   * :param column: The starting column name.
   * :param reached: Map of dataset name to the set of column names reached there.
   */
  static spreadColumn(start, column, reached) {
    const queue = [{dataset: start, column: column, depth: 0}];
    const seen = new Set([`${start}:${column}`]);
    while (queue.length) {
      const current = queue.shift();
      if (current.depth >= Catalog.MAX_DEPTH) {
        continue;
      }
      for (const edge of rawCatalog.edges) {
        if (edge.from !== current.dataset) {
          continue;
        }
        for (const map of edge.columns) {
          if (map.from !== current.column) {
            continue;
          }
          const key = `${edge.to}:${map.to}`;
          if (seen.has(key)) {
            continue;
          }
          seen.add(key);
          if (!reached.has(edge.to)) {
            reached.set(edge.to, new Set());
          }
          reached.get(edge.to).add(map.to);
          queue.push({dataset: edge.to, column: map.to, depth: current.depth + 1});
        }
      }
    }
  }

  /**
   * Whether a job or dashboard reads a reached dataset, and the reached column.
   *
   * :param reads: The consumer's read list.
   * :param reached: Map of dataset to column names, or "*" for every column.
   * :param scope: "column" or "dataset".
   * :return: True when this consumer is in the blast.
   */
  static consumerHits(reads, reached, scope) {
    for (const read of reads) {
      const columns = reached.get(read.dataset);
      if (!columns) {
        continue;
      }
      if (scope === "dataset") {
        return true;
      }
      for (const name of read.columns) {
        if (columns.has(name)) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Explain one contract-break incident and who it hurts.
   *
   * :param incidentId: An id such as CB-1042.
   * :return: The incident, its rule and the blast radius, or a refusal.
   */
  static explainBreak(incidentId) {
    const id = Catalog.text(incidentId);
    let incident = null;
    for (const item of rawCatalog.incidents) {
      if (item.id === id) {
        incident = item;
        break;
      }
    }
    if (!incident) {
      return Catalog.refuse(`No incident named ${id || "(blank)"}.`, "incidentId");
    }
    const impact = Catalog.downstreamImpact(incident.dataset, incident.column);
    if (!impact.ok) {
      return impact;
    }
    return {
      ok: true,
      incident: {
        id: incident.id,
        date: incident.date,
        dataset: incident.dataset,
        column: incident.column,
        whatChanged: incident.whatChanged,
        rule: incident.rule,
        status: incident.status,
        rootCause: incident.rootCause,
      },
      blast: {
        datasets: impact.datasets,
        jobs: impact.jobs,
        dashboards: impact.dashboards,
        owners: impact.owners,
        highestTier: impact.highestTier,
        counts: impact.counts,
        scope: impact.scope,
      },
    };
  }

  /**
   * List contract-break incidents, optionally by status.
   *
   * :param query: Optional status: open, resolved or monitoring.
   * :return: The incidents, newest first, or a refusal.
   */
  static listIncidents(query = {}) {
    const status = Catalog.text(query.status);
    if (status && status !== "all" && !Catalog.INCIDENT_STATUSES.includes(status)) {
      return Catalog.refuse("Status must be open, resolved or monitoring.", "status");
    }
    const incidents = [];
    for (const incident of rawCatalog.incidents) {
      if (status && status !== "all" && incident.status !== status) {
        continue;
      }
      incidents.push({
        id: incident.id,
        date: incident.date,
        dataset: incident.dataset,
        column: incident.column,
        whatChanged: incident.whatChanged,
        status: incident.status,
      });
    }
    incidents.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    return {ok: true, incidents: incidents, count: incidents.length};
  }
}

export const listDatasets = Catalog.listDatasets;
export const getDataset = Catalog.getDataset;
export const getLineage = Catalog.getLineage;
export const checkChange = Catalog.checkChange;
export const explainBreak = Catalog.explainBreak;
export const downstreamImpact = Catalog.downstreamImpact;
export const listIncidents = Catalog.listIncidents;
