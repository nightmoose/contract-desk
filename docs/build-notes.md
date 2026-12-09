# Build notes

The Contract Desk site in this repository was written with the Cursor agent CLI (model grok-4.7-medium-fast). The primary coding tool was at its usage cap, so this session used that CLI instead.

The live end-to-end run, the screenshots, and On-Call Desk were also written with the Cursor agent CLI (model grok-4.7-medium-fast), because the primary coding tool was at its usage cap.

The browser runtime and the network build script are copied from the vendored agentify-website skill. They were not edited. Generated network, discovery, and bridge files were produced by `vendor/agentify-website/scripts/build_network.mjs`.
