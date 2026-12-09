# Changelog

## 2026-12-09

The For agents page now shows the hosted network URL instead of the example.invalid and 127.0.0.1 placeholders. Written with the Cursor agent CLI (grok-4.7-low-fast) because the primary coding tool was at its usage cap.

## 1.1.0

Playwright uses `E2E_BASE_URL` as `baseURL` and skips the local catalog server when that variable is set. `npm run e2e:live` points it at the hosted desk. `SCREENSHOTS=1` saves the catalog, a contract break, an incident, the For agents page, and the assistant settings.

On-Call Desk in `oncall/` is a second origin for the same fictional company. Its `oncall_desk` assistant reads pipeline alerts and, after a consent card, calls the hosted Contract Desk network. On-Call Desk is live at https://oncall-desk.vercel.app. `npm run e2e:live:oncall` opens that site, scripts only the model endpoint, declines Contract Desk once, then allows it and loads the hosted Contract Desk files.

## 1.0.0

First public desk for Lakeshore Cycle Co.: a synthetic data catalog, contract checks, lineage, incidents, draft change notices, and a two-agent network other agentic sites can call.
