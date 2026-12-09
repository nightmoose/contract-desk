// Registers this website's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Reads call the catalog. The two writes call the page, which is the same object
// the My drafts form uses. js/app.js is imported by the same URL index.html uses.
import { App } from "./js/app.js";
import { ActionDefs } from "./js/action-defs.js";

/**
 * Describes Contract Desk's operations as actions the agents can call.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.readStateAction());
    for (const definition of ActionDefs.reads()) {
      actions.register({...definition, effect: "read"});
    }
    actions.register(SiteActions.saveNoteAction());
    actions.register(SiteActions.removeNoteAction());
  }

  /**
   * Describe the read of the page state.
   *
   * :return: The action definition.
   */
  static readStateAction() {
    return {
      name: "get_catalog_state",
      description: "Read today's date, dataset names, domains, layers, owner team ids, the filters and route on this page, draft change notices, and the about, contact and limits text. Call it again in each turn that needs the page. Does not return column schemas.",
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
   * Describe the draft save.
   *
   * :return: The action definition.
   */
  static saveNoteAction() {
    return {
      name: "save_change_note",
      description: "Call it only when the visitor asks. Save a draft change notice on the My drafts panel for one dataset, a short change and a note. The visitor can remove it on the page. Does not change a contract or notify anyone. Returns the draft, or ok false with a reason.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["dataset", "change", "note"],
        properties: {
          dataset: {
            type: "string",
            maxLength: 80,
            description: "Dataset name from website_list_datasets.",
          },
          change: {
            type: "string",
            maxLength: 240,
            description: "The change in the visitor's words, such as add column gift_wrap.",
          },
          note: {
            type: "string",
            maxLength: 500,
            description: "The note the visitor asked to save.",
          },
        },
      },
      execute: SiteActions.saveNote,
    };
  }

  /**
   * Save through the page's own draft function.
   *
   * :param args: dataset, change and note.
   * :return: The draft receipt.
   */
  static saveNote(args) {
    return App.page.saveChangeNote(args);
  }

  /**
   * Describe the draft removal.
   *
   * :return: The action definition.
   */
  static removeNoteAction() {
    return {
      name: "remove_change_note",
      description: "Call it only when the visitor asks. Remove one draft change notice by id from the My drafts panel. Ids come from website_get_catalog_state. Does not change a contract. Returns the remaining drafts, or ok false with a reason.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["id"],
        properties: {
          id: {
            type: "string",
            maxLength: 40,
            description: "Draft id from website_get_catalog_state, such as DN-1.",
          },
        },
      },
      execute: SiteActions.removeNote,
    };
  }

  /**
   * Remove through the page's own draft function.
   *
   * :param args: The id.
   * :return: The remaining drafts, or a refusal.
   */
  static removeNote(args) {
    return App.page.removeChangeNote(args.id);
  }
}

export const registerActions = SiteActions.registerActions;
