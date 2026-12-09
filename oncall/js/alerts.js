// Current pipeline alerts for On-Call Desk.
// The page and the agent actions both call these functions. They read the
// static JSON in data/ and never touch the network.
import rawAlerts from "../data/alerts.json" with { type: "json" };

/**
 * Lookups for the synthetic Lakeshore pipeline alerts.
 *
 * Every public function returns plain JSON. Bad input returns
 * {ok: false, reason, field} and changes nothing. There is no page state here.
 */
export class Alerts {
  /**
   * Kinds of alert the desk lists.
   */
  static KINDS = ["failed_job", "late_table", "schema_drift"];

  /**
   * Return a deep copy so callers cannot edit the list.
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
   * The alert ids, in list order.
   *
   * :return: The ids.
   */
  static ids() {
    return rawAlerts.alerts.map((alert) => alert.id);
  }

  /**
   * Every current alert.
   *
   * :return: The alerts. Nothing is filtered out: the list is the page.
   */
  static list() {
    return {
      ok: true,
      alerts: Alerts.copy(rawAlerts.alerts),
    };
  }

  /**
   * One alert by id.
   *
   * :param id: The alert id, such as AL-222.
   * :return: The alert, or a refusal.
   */
  static get(id) {
    if (typeof id !== "string" || id.trim() === "") {
      return Alerts.refuse("An alert id is required.", "id");
    }
    const found = rawAlerts.alerts.find((alert) => alert.id === id);
    if (!found) {
      return Alerts.refuse(`No alert with id ${id}.`, "id");
    }
    return {
      ok: true,
      alert: Alerts.copy(found),
    };
  }
}
