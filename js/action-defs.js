// Shared read-action definitions. The page registry and the action bridge both
// register these, so a partner site asks for the same names and arguments.
import { Catalog } from "./catalog.js";

/**
 * Schema and description fragments for the catalog reads.
 *
 * Descriptions stay short: every model call sends all of them.
 */
export class ActionDefs {
  /**
   * A short string argument.
   *
   * :param description: What the model should pass.
   * :param maxLength: The longest value the schema accepts.
   * :return: The schema.
   */
  static text(description, maxLength) {
    return {
      type: "string",
      maxLength: maxLength,
      description: description,
    };
  }

  /**
   * The list, dataset, lineage, check, impact and incident reads.
   *
   * :return: Action definitions without a page effect. Callers set effect.
   */
  static reads() {
    return [
      ActionDefs.listDatasets(),
      ActionDefs.getDataset(),
      ActionDefs.getLineage(),
      ActionDefs.checkChange(),
      ActionDefs.downstreamImpact(),
      ActionDefs.explainBreak(),
      ActionDefs.listIncidents(),
    ];
  }

  /**
   * List datasets.
   *
   * :return: The action definition.
   */
  static listDatasets() {
    return {
      name: "list_datasets",
      description: "List datasets. Optional domain, layer, owner team id and text narrow the list. Returns name, domain, layer, owner, freshness, row count and a personal-data flag. Call again each turn you need the list. Changes nothing.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          domain: ActionDefs.text("Domain from website_get_catalog_state, such as orders. Omit for all.", 40),
          layer: ActionDefs.text("Layer: raw, staging, mart or dashboard. Omit for all.", 40),
          owner: ActionDefs.text("Owner team id from website_get_catalog_state. Omit for all.", 40),
          text: ActionDefs.text("Text matched against name, description and column names. Omit for all.", 80),
        },
      },
      execute: (args) => Catalog.listDatasets(args),
    };
  }

  /**
   * One dataset.
   *
   * :return: The action definition.
   */
  static getDataset() {
    return {
      name: "get_dataset",
      description: "Read one dataset: columns, contract (version, required columns, types, enums, not-null, freshness, breaking-change policy) and the owner team with its on-call email. Call again each turn you need it. Changes nothing.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["name"],
        properties: {
          name: ActionDefs.text("Dataset name from website_list_datasets.", 80),
        },
      },
      execute: (args) => Catalog.getDataset(args.name),
    };
  }

  /**
   * Lineage.
   *
   * :return: The action definition.
   */
  static getLineage() {
    return {
      name: "get_lineage",
      description: "Read datasets upstream, downstream or both, up to depth (default 4, max 12). Call again each turn you need lineage. Changes nothing.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["name"],
        properties: {
          name: ActionDefs.text("Dataset name from website_list_datasets.", 80),
          direction: ActionDefs.text("upstream, downstream or both. Omit for both.", 20),
          depth: {
            type: "integer",
            minimum: 0,
            maximum: 12,
            description: "How many hops. Omit for 4.",
          },
        },
      },
      execute: (args) => Catalog.getLineage(args.name, {direction: args.direction, depth: args.depth}),
    };
  }

  /**
   * Contract check.
   *
   * :return: The action definition.
   */
  static checkChange() {
    return {
      name: "check_change",
      description: "Check one schema change against the contract. kind is drop_column, rename_column, change_type, make_nullable, add_enum_value or add_column. Returns broken rules, whether it is breaking, and the blast radius (datasets, jobs, dashboards, owners, highest tier). Call again each turn you need it. Changes nothing.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["dataset", "change"],
        properties: {
          dataset: ActionDefs.text("Dataset name from website_list_datasets.", 80),
          change: {
            type: "object",
            additionalProperties: false,
            required: ["kind", "column"],
            description: "The single change to check.",
            properties: {
              kind: ActionDefs.text("drop_column, rename_column, change_type, make_nullable, add_enum_value or add_column.", 40),
              column: ActionDefs.text("Column to change, or the new column name for add_column.", 64),
              to: ActionDefs.text("New name, type or enum value. Needed for rename, type, enum and add.", 64),
            },
          },
        },
      },
      execute: (args) => Catalog.checkChange(args.dataset, args.change),
    };
  }

  /**
   * Downstream consumers.
   *
   * :return: The action definition.
   */
  static downstreamImpact() {
    return {
      name: "downstream_impact",
      description: "Read who consumes a dataset. Pass column to limit the blast to that column. Returns datasets, jobs, dashboards, owners and the highest tier. Call again each turn you need it. Changes nothing.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["dataset"],
        properties: {
          dataset: ActionDefs.text("Dataset name from website_list_datasets.", 80),
          column: ActionDefs.text("Column name when the caller asked about one column. Omit for the whole dataset.", 64),
        },
      },
      execute: (args) => Catalog.downstreamImpact(args.dataset, args.column),
    };
  }

  /**
   * One incident.
   *
   * :return: The action definition.
   */
  static explainBreak() {
    return {
      name: "explain_break",
      description: "Read one contract-break incident by id, such as CB-1042: what changed, the rule, the root cause, status, and who downstream to notify. Call again each turn you need it. Changes nothing.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["incidentId"],
        properties: {
          incidentId: ActionDefs.text("Incident id from website_list_incidents.", 20),
        },
      },
      execute: (args) => Catalog.explainBreak(args.incidentId),
    };
  }

  /**
   * Incident list.
   *
   * :return: The action definition.
   */
  static listIncidents() {
    return {
      name: "list_incidents",
      description: "List contract-break incidents. Optional status is open, resolved or monitoring. Call again each turn you need the list. Changes nothing.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          status: ActionDefs.text("open, resolved or monitoring. Omit for all.", 20),
        },
      },
      execute: (args) => Catalog.listIncidents(args),
    };
  }
}
