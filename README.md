# Contract Desk

Contract Desk is the public data catalog and data-contract site for **Lakeshore Cycle Co.**, a fictional mid-size bike retailer. Every dataset, owner, job, dashboard, incident, and row count is synthetic.

It is for data engineers, analytics engineers, and on-call people who need a straight answer to three questions: what is this dataset, what does its contract promise, and if that promise breaks, who downstream gets hurt?

The catalog is also an [open agentic website](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md) for the Open Agentic Web Challenge (Cognizant AI Lab, MIT NANDA, Mozilla). A visitor's assistant, or an assistant on another agentic site, can discover the network and call the same catalog functions the page uses.

## Why this matters for data teams

A schema change is cheap to type and expensive to discover after the fact. The contract check takes one proposed change (drop a column, rename it, change its type, make it nullable, add an enum value, or add a column) and returns the contract rules it breaks, whether that is a breaking change, and the blast radius: downstream datasets, jobs, dashboards, owners, and the highest dashboard tier. Incidents such as `CB-1042` keep the root cause next to the people who should hear about it.

Nothing here talks to a warehouse. The desk cannot change a contract, page anyone, or run a job. A draft change notice stays in the browser until the visitor removes it.

## How it uses the spec

The site is a static bundle. `agent-manifest.json` names the network `contract_desk` and the front agent `contract_desk_assistant`. The published network file is `contract_desk.network.json`. Discovery copies live at `agent-mcp.json`, `.well-known/nsdeploy.json`, and `.well-known/nsdeploy-agent.json`. There is no public MCP server; the MCP file says so.

Other agent sites load `bridge/action-bridge.html`. The bridge shares the public reads and does not share the draft write. Each shared read sets `callerOrigins` to `*`, because the data is the same public catalog the page shows.

The assistant runs in the visitor's browser. The visitor brings their own key. The default router is `https://api.otari.ai/api/v1`. This site does not pay for model calls and does not hold a key.

## Architecture

```text
index.html          catalog, contract check, incidents, For agents, drafts, assistant
js/catalog.js       list, get, lineage, contract check, impact, incidents
js/app.js           the page object the buttons and the draft write share
js/action-defs.js   the read definitions the page and the bridge both register
site-actions.js     website_* tools, including the two draft writes
site.js             mounts the assistant (BYOK settings, no irreversible dialog)
bridge/             reads shared with other agent sites
contract_desk.hocon source of the network (front agent + impact_analyst)
runtime/            vendored browser runtime, unchanged
data/catalog.json   the synthetic catalog
```

`contract_desk_assistant` talks to the visitor. Blast-radius questions go to `impact_analyst`, which calls the catalog tools and returns facts to the front agent. Facts come only from tool results. There is no demo mode.

## Network and actions

| Action | Effect | What it wraps | Shared with other sites |
| --- | --- | --- | --- |
| `get_catalog_state` | read | Page state: names, filters, drafts, about text | No. Drafts belong to this visitor. |
| `list_datasets` | read | `Catalog.listDatasets` | Yes |
| `get_dataset` | read | `Catalog.getDataset` | Yes |
| `get_lineage` | read | `Catalog.getLineage` | Yes |
| `check_change` | read | `Catalog.checkChange` | Yes |
| `downstream_impact` | read | `Catalog.downstreamImpact` | Yes |
| `explain_break` | read | `Catalog.explainBreak` | Yes |
| `list_incidents` | read | `Catalog.listIncidents` | Yes |
| `save_change_note` | write | `DeskPage.saveChangeNote` | No |
| `remove_change_note` | write | `DeskPage.removeChangeNote` | No |

Tools the model sees are named `website_<action>`. The runtime also adds `render_cruse` for tables and forms in the chat.

Sample questions the desk can answer, and one it must decline, are in `agent-manifest.json` under `sample_queries`. The decline is a request to page someone and change a production contract.

## Run and test

From this folder:

```shell
npm install
npm test
npm run check
npm run e2e
npm run serve
```

`npm run serve` runs `node vendor/agentify-website/scripts/serve_site.mjs . --port 8080` and prints `http://127.0.0.1:8080/`. The catalog works with no key. The assistant needs a key in **AI model settings**. On this host the runtime also keeps that key in a cookie any local site can read, so use a key with a low spending limit. Afterward, delete the saved setup and close the tab. The tab keeps using the key until it is closed.

`npm test` runs `node --test "tests/*.test.mjs"`. `npm run check` rebuilds nothing new when the network is current; it fails on errors and prints warnings. `npm run e2e` serves the site and drives headless Chromium, including a scripted model call that never leaves the test.

Rebuild the network after a change to `contract_desk.hocon` or `agent-manifest.json`:

```shell
node vendor/agentify-website/scripts/build_network.mjs contract_desk.hocon --manifest agent-manifest.json
```

Do not edit `runtime/`, `contract_desk.network.json`, the discovery files, or the two generated files in `bridge/` by hand.

## Calling this site from another agentic site

The network URL is the folder that holds `agent-manifest.json`, then the network name. Served locally that is:

```text
http://127.0.0.1:8080/contract_desk
```

Put that URL in the calling agent's `tools`. The caller's visitor sees a consent card first. After they allow it, the call runs in their browser on their key. The partner gets the seven shared reads and can answer from the live catalog. It does not get `save_change_note`, `remove_change_note`, or this visitor's drafts. If the bridge cannot be loaded, the caller learns what kinds of things the desk offers and is pointed at this page.

Contract Desk calls no other network, so a visitor here is not asked to approve a further hop.

Once the site is hosted, people can list the network URL with the [NANDA Index](https://nandaindex.org/) and the [list of agentic websites](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/agentic_websites.md). This repository does not submit those listings.

## Hosting

`vercel.json` is for static hosting. No build command. These paths are served with `Access-Control-Allow-Origin: *`:

- `agent-manifest.json`
- `contract_desk.network.json`
- `links.json`
- `agent-mcp.json`
- `.well-known/*`
- `bridge/*`

The page sends a Content-Security-Policy that allows the assistant to call the default router and the other providers in the settings panel, and to start the sandbox worker from a blob. `runtime/sandbox-worker.js` keeps the tighter worker policy (`default-src 'none'; script-src blob:`). Do not send `X-Frame-Options` or `frame-ancestors` for `bridge/`: callers load the bridge in a hidden frame.

## Limits

- Static files only, with a patched copy of the nsdeploy browser runtime. The patch is what lets agents call `website_*` tools and what caps a partner network's model and step count.
- `write` actions run without showing the visitor a dialog first. The spec asks for that preview. Draft notes are undoable on the page, but a model that follows text in a partner's answer could still save or remove a draft without asking.
- Every agent in the network can see every `website_*` tool. Instructions tell `impact_analyst` which ones are its job.
- Other sites get only the reads `bridge/bridge-actions.js` shares. Without that file they would get no catalog tools.
- This network does not call other agent sites.
- The visitor's provider must allow browser requests.
- The network file, including instructions, is public.
- Drafts live in this browser's `localStorage` only.
- There is no live database, no contract edit, and no paging.

## Credits

The browser runtime and the build, serve, and check scripts under `vendor/agentify-website/` are vendored from [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) (Apache-2.0). See `vendor/UPSTREAM.txt` and `runtime/LICENSE.txt`. The catalog, the page, and the network source in this repository are MIT, like the rest of the repo.

Lakeshore Cycle Co. and its data are fictional.
