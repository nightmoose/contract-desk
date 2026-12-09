// The read actions this site shares with other agent sites, through its action bridge.
// The bridge frame has no catalog page, so these call the static catalog only.
// Draft notices stay on the visitor's own page and are not shared.
// Every read returns public catalog facts, so callerOrigins is "*".
import { ActionDefs } from "../js/action-defs.js";

/**
 * Shares the catalog reads with any agent site that calls this network.
 */
class BridgeActions {
  /**
   * Every site on the web. The reads return only the public catalog.
   */
  static EVERY_SITE = ["*"];

  /**
   * Register the shared reads. The draft write is not registered here.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    for (const definition of ActionDefs.reads()) {
      actions.register({
        ...definition,
        effect: "read",
        availability: "bridge",
        callerOrigins: BridgeActions.EVERY_SITE,
      });
    }
  }
}

export const registerActions = BridgeActions.registerActions;
