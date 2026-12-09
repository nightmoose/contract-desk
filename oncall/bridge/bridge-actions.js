// The read actions this site shares with other agent sites, through its action bridge.
// The bridge frame has no on-call page, so these call the static alert list only.
// Every read returns the public alert list, so callerOrigins is "*".
import { Alerts } from "../js/alerts.js";

/**
 * Shares the alert reads with any agent site that calls this network.
 */
class BridgeActions {
  /**
   * Every site on the web. The reads return only the public alerts.
   */
  static EVERY_SITE = ["*"];

  /**
   * Register the shared reads.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register({
      name: "list_alerts",
      description: "Read the current pipeline alerts: id, kind, title, dataset name, when it opened, and the summary. Call it before answering which alerts are open or which dataset an alert names. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => Alerts.list(),
    });
    actions.register({
      name: "get_alert",
      description: "Read one pipeline alert by id from website_list_alerts. Returns the alert, or ok false with a reason when the id is unknown. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["id"],
        properties: {
          id: {
            type: "string",
            enum: Alerts.ids(),
            description: "Alert id from website_list_alerts.",
          },
        },
      },
      execute: (args) => Alerts.get(args.id),
    });
  }
}

export const registerActions = BridgeActions.registerActions;
