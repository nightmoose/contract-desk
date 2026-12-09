# On-Call Desk

On-Call Desk is the pipeline-alert page for **Lakeshore Cycle Co.**, a fictional mid-size bike retailer. The three alerts, their dataset names, and the timestamps are synthetic.

Deploy this folder as its own site root. The page and the assistant load only files inside this folder.

The assistant runs in the visitor's browser. The visitor brings their own key. The network is `oncall_desk`. It reads the alert list. For a contract or a dashboard question it calls Contract Desk at `https://contract-desk-fawn.vercel.app/contract_desk` after the visitor agrees on a card labeled Contract Desk.

This site is live at [https://oncall-desk.vercel.app](https://oncall-desk.vercel.app). The network URL is [https://oncall-desk.vercel.app/oncall_desk](https://oncall-desk.vercel.app/oncall_desk).

From the Contract Desk repository root:

```shell
npm run serve:oncall
npm run check:oncall
npm run test:oncall
```

`npm run serve:oncall` prints `http://localhost:8081/`. Serve Contract Desk on the other host name with `npm run serve:linked` (`http://127.0.0.1:8080/`). See the repository README for the cross-site flow.
