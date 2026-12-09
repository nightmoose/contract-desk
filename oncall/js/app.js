// The on-call page. The list and the assistant call the same alert functions.
import { Alerts } from "./alerts.js";

/**
 * The human view of current pipeline alerts.
 *
 * Reads render only when a person uses the page. The assistant's list and
 * get actions call Alerts directly, so answering does not replace the page.
 */
export class OnCallPage {
  /**
   * Show the alert list, or the alert named in the address hash.
   */
  constructor() {
    this.selected = "";
    this.renderList();
    this.showFromHash();
  }

  /**
   * The address hash, or the list when there is no window.
   *
   * :return: The hash, including "#".
   */
  hash() {
    if (typeof window === "undefined") {
      return "#/";
    }
    return window.location.hash || "#/";
  }

  /**
   * Show the view the hash names.
   */
  showFromHash() {
    const body = this.hash().replace(/^#\/?/, "");
    const parts = body.split("/").filter(Boolean);
    if (parts[0] === "alerts" && parts[1]) {
      this.showAlert(parts[1]);
      return;
    }
    if (parts[0] === "agents") {
      this.setView("view-agents");
      return;
    }
    this.selected = "";
    this.setView("view-alerts");
    this.renderDetail();
  }

  /**
   * Show one view and remember its name.
   *
   * :param id: The view element id.
   */
  setView(id) {
    for (const view of ["view-alerts", "view-agents"]) {
      const element = document.getElementById(view);
      if (element) {
        element.hidden = view !== id;
      }
    }
  }

  /**
   * Fill the alert list from Alerts.list.
   */
  renderList() {
    const list = document.getElementById("alert-list");
    const count = document.getElementById("alert-count");
    const listed = Alerts.list();
    if (count) {
      const noun = listed.alerts.length === 1 ? "alert" : "alerts";
      count.textContent = `${listed.alerts.length} ${noun}`;
    }
    if (!list) {
      return;
    }
    list.replaceChildren();
    for (const alert of listed.alerts) {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = `#/alerts/${alert.id}`;
      link.textContent = `${alert.id} · ${alert.title}`;
      link.addEventListener("click", (event) => {
        event.preventDefault();
        this.showAlert(alert.id);
      });
      const meta = document.createElement("p");
      meta.textContent = `${alert.kind} · ${alert.dataset}`;
      item.append(link, meta);
      list.append(item);
    }
  }

  /**
   * Show one alert, or the refusal when the id is unknown.
   *
   * :param id: The alert id.
   */
  showAlert(id) {
    this.selected = id;
    this.setView("view-alerts");
    if (typeof window !== "undefined") {
      const next = `#/alerts/${id}`;
      if (window.location.hash !== next) {
        window.location.hash = next;
      }
    }
    this.renderDetail();
  }

  /**
   * Render the selected alert into the detail card.
   */
  renderDetail() {
    const detail = document.getElementById("alert-detail");
    if (!detail) {
      return;
    }
    detail.replaceChildren();
    if (!this.selected) {
      detail.textContent = "Select an alert to read its dataset.";
      return;
    }
    const result = Alerts.get(this.selected);
    if (!result.ok) {
      detail.textContent = result.reason;
      return;
    }
    const alert = result.alert;
    const title = document.createElement("h3");
    title.id = "alert-title";
    title.textContent = `${alert.id} · ${alert.title}`;
    const kind = document.createElement("p");
    kind.textContent = `Kind: ${alert.kind}`;
    const dataset = document.createElement("p");
    dataset.id = "alert-dataset";
    dataset.textContent = `Dataset: ${alert.dataset}`;
    const opened = document.createElement("p");
    opened.textContent = `Opened: ${alert.opened}`;
    const summary = document.createElement("p");
    summary.textContent = alert.summary;
    detail.append(title, kind, dataset, opened, summary);
  }

  /**
   * The page state as plain JSON. Copies nothing private: there is none.
   *
   * :return: The state.
   */
  getState() {
    const link = document.getElementById("contract-desk-link");
    return {
      ok: true,
      notice: document.getElementById("page-about").textContent,
      contact: document.getElementById("page-contact").textContent,
      limits: document.getElementById("page-limits").textContent,
      contractDeskHref: link ? (link.getAttribute("href") || "") : "",
      alertIds: Alerts.ids(),
      selected: this.selected,
    };
  }
}

/**
 * The one page object. The assistant and the list share it.
 */
export class App {
  static page = new OnCallPage();
}

if (typeof window !== "undefined") {
  window.addEventListener("hashchange", () => {
    App.page.showFromHash();
  });
}
