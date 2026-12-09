# Linking check

On-Call Desk calls the hosted Contract Desk network. The caller origin is the local On-Call Desk origin from the two-site setup (`http://localhost:8081`).

```shell
node vendor/agentify-website/scripts/check_partner.mjs https://contract-desk-fawn.vercel.app/contract_desk --origin http://localhost:8081
```

```text
Partner network: https://contract-desk-fawn.vercel.app/contract_desk
Caller origin: http://localhost:8081
Read: https://contract-desk-fawn.vercel.app/agent-manifest.json (200)
Read: https://contract-desk-fawn.vercel.app/contract_desk.network.json (200)
Read: https://contract-desk-fawn.vercel.app/links.json (200)
Read: https://contract-desk-fawn.vercel.app/bridge/action-bridge.html (200)
Read: https://contract-desk-fawn.vercel.app/runtime/action-bridge.js (200)
Read: https://contract-desk-fawn.vercel.app/bridge/agent-manifest.json (200)
Read: https://contract-desk-fawn.vercel.app/bridge/bridge-actions.js (200)

What the partner's network can reach. It runs in this site's visitor's browser, on the visitor's key, and its instructions read every request.
Its bridge loads https://contract-desk-fawn.vercel.app/bridge/bridge-actions.js. The partner's agents get the reads in it that list this site's origin or "*" in callerOrigins and are in the partner's actions.agentTools. Each runs in a hidden frame on the partner's origin.
Its front agent's instructions start: "You are the assistant on the Contract Desk website. You help data engineers, analytics engineers and on-call staff with datasets, data contracts, lineage, contract-break incidents and draft change notices."
It runs on the visitor's model, or else this site's front-agent model, within this site's step limit. Below are the models it names:
  - contract_desk_assistant (front agent): model alibaba/qwen3.8-flash, max_steps 12
      nothing beyond the partner's own agents
  - impact_analyst: model alibaba/qwen3.8-flash, max_steps 12
      nothing beyond the partner's own agents
  links.json: none

Add to this site:
  allowed_peers in agent-manifest.json: "https://contract-desk-fawn.vercel.app"
  tools of the calling agent: "https://contract-desk-fawn.vercel.app/contract_desk"
  link_labels in the .hocon: "https://contract-desk-fawn.vercel.app/contract_desk": "Contract Desk" (suggested; write your own)
  Tool name the model sees: contract_desk

OK: https://contract-desk-fawn.vercel.app/contract_desk can be called from http://localhost:8081.
```

On-Call Desk uses those `allowed_peers`, `tools`, and `link_labels` lines. The label on the consent card is Contract Desk.

The hosted On-Call Desk origin is `https://oncall-desk.vercel.app`.

```shell
node vendor/agentify-website/scripts/check_partner.mjs https://contract-desk-fawn.vercel.app/contract_desk --origin https://oncall-desk.vercel.app
```

```text
Partner network: https://contract-desk-fawn.vercel.app/contract_desk
Caller origin: https://oncall-desk.vercel.app
Read: https://contract-desk-fawn.vercel.app/agent-manifest.json (200)
Read: https://contract-desk-fawn.vercel.app/contract_desk.network.json (200)
Read: https://contract-desk-fawn.vercel.app/links.json (200)
Read: https://contract-desk-fawn.vercel.app/bridge/action-bridge.html (200)
Read: https://contract-desk-fawn.vercel.app/runtime/action-bridge.js (200)
Read: https://contract-desk-fawn.vercel.app/bridge/agent-manifest.json (200)
Read: https://contract-desk-fawn.vercel.app/bridge/bridge-actions.js (200)

What the partner's network can reach. It runs in this site's visitor's browser, on the visitor's key, and its instructions read every request.
Its bridge loads https://contract-desk-fawn.vercel.app/bridge/bridge-actions.js. The partner's agents get the reads in it that list this site's origin or "*" in callerOrigins and are in the partner's actions.agentTools. Each runs in a hidden frame on the partner's origin.
Its front agent's instructions start: "You are the assistant on the Contract Desk website. You help data engineers, analytics engineers and on-call staff with datasets, data contracts, lineage, contract-break incidents and draft change notices."
It runs on the visitor's model, or else this site's front-agent model, within this site's step limit. Below are the models it names:
  - contract_desk_assistant (front agent): model alibaba/qwen3.8-flash, max_steps 12
      nothing beyond the partner's own agents
  - impact_analyst: model alibaba/qwen3.8-flash, max_steps 12
      nothing beyond the partner's own agents
  links.json: none

Add to this site:
  allowed_peers in agent-manifest.json: "https://contract-desk-fawn.vercel.app"
  tools of the calling agent: "https://contract-desk-fawn.vercel.app/contract_desk"
  link_labels in the .hocon: "https://contract-desk-fawn.vercel.app/contract_desk": "Contract Desk" (suggested; write your own)
  Tool name the model sees: contract_desk

OK: https://contract-desk-fawn.vercel.app/contract_desk can be called from https://oncall-desk.vercel.app.
```
