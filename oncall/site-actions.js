// Registers this website's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// The list and the get call Alerts. The page-state read calls the page, which is
// the same object the list uses. js/app.js is imported by the same URL index.html uses.
import { App } from "./js/app.js";
import { Alerts } from "./js/alerts.js";

/**
 * Describes On-Call Desk's operations as actions the agents can call.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.listAlertsAction());
    actions.register(SiteActions.getAlertAction());
  }

  /**
   * Describe the read of the page state, including the Contract Desk link.
   *
   * :return: The action definition.
   */
  static readStateAction() {
    return {
      name: "get_desk_state",
      description: "Read the about, contact and limits text, the Contract Desk page link, the alert ids, and which alert is open. Call it when you need the Contract Desk link to give the visitor, and again in each turn that needs the page.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SiteActions.readState,
    };
  }

  /**
   * Return a fresh copy of the page state.
   *
   * :return: The page state as plain JSON.
   */
  static readState() {
    return App.page.getState();
  }

  /**
   * Describe the alert list.
   *
   * :return: The action definition.
   */
  static listAlertsAction() {
    return {
      name: "list_alerts",
      description: "Read the current pipeline alerts: id, kind, title, dataset name, when it opened, and the summary. Call it before answering which alerts are open or which dataset an alert names. Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SiteActions.listAlerts,
    };
  }

  /**
   * Return every current alert.
   *
   * :return: The alert list.
   */
  static listAlerts() {
    return Alerts.list();
  }

  /**
   * Describe the single-alert read.
   *
   * :return: The action definition.
   */
  static getAlertAction() {
    return {
      name: "get_alert",
      description: "Read one pipeline alert by id from website_list_alerts. Returns the alert, or ok false with a reason when the id is unknown. Changes nothing.",
      effect: "read",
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
      execute: SiteActions.getAlert,
    };
  }

  /**
   * Return one alert through the site's own lookup.
   *
   * :param args: The validated arguments with id.
   * :return: The alert, or a refusal.
   */
  static getAlert(args) {
    return Alerts.get(args.id);
  }
}

export const registerActions = SiteActions.registerActions;
