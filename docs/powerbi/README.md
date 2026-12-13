# PRAMAAN in Power BI

PRAMAAN keeps every review in a small star-schema warehouse (`backend/data/warehouse.db`, SQLite), rebuilt whenever a review changes. Power BI can read it in two ways. Both run on the officer's own machine or the office network; nothing goes to a cloud service.

The same figures are on the in-app **Warehouse** page, for anyone without Power BI.

## The model

| Table | One row per | Key |
|---|---|---|
| `dim_dpr` | DPR: corridor, consultant, length, synthetic or not | `cid` |
| `dim_rule` | rule: title, area, code and clause it checks against | `rule_id` |
| `fact_finding` | finding: severity raised, severity and status after the officer, chainage | `obs_id` |
| `fact_check` | rule run on a DPR: items checked, passed, findings | `cid`, `rule_id` |
| `fact_boq_item` | bill of quantities line: unit, quantity, rate, amount | none |
| `fact_decision` | officer decision in the audit record | `id` |

Relationships (Model view, many-to-one, single direction): `fact_finding[cid]`, `fact_check[cid]` and `fact_boq_item[cid]` to `dim_dpr[cid]`; `fact_finding[rule_id]` and `fact_check[rule_id]` to `dim_rule[rule_id]`; `fact_decision[obs_id]` to `fact_finding[obs_id]`. The export's `README.md` lists them with the DAX measures.

Most DPRs in it are synthetic: filter on `dim_dpr[synthetic]` and label any visual that includes them.

## Way 1: OData feed (live)

1. Start PRAMAAN (`docker compose up`, or the two development commands in the README).
2. In Power BI Desktop: **Get data → OData feed**, and enter `http://127.0.0.1:8080/odata/` when PRAMAAN runs in Docker, or `http://127.0.0.1:8000/odata/` with the development commands.
3. Tick the six tables and **Load**. Power BI reads the column types from `$metadata`.
4. Set the relationships above, then **Refresh** whenever you want the latest reviews.

The feed is read-only and pages at 5,000 rows (`@odata.nextLink`), which Power BI follows on its own. It supports `$top`, `$skip` and `$select`. Check it in a browser at `/odata/$metadata`.

Scheduled refresh in the Power BI service needs an on-premises data gateway on a machine that can reach PRAMAAN. Keep the feed on the office network: it has no sign-in of its own.

## Way 2: file export (offline)

1. In PRAMAAN open **Warehouse** and choose **Power BI**, or fetch `/api/warehouse/powerbi.zip`.
2. Unzip it, for example to `C:\PRAMAAN\`. It holds one CSV per table, `PRAMAAN.pq` (Power Query that types each column) and a README with the relationships and measures.
3. In Power BI Desktop: **Get data → Blank query → Advanced editor**. Paste one block of `PRAMAAN.pq` per query, name each query after its table, and set `Folder` to where you unzipped the pack.
4. Set the relationships and add the measures from the README.

Use this way to hand the figures to someone who cannot reach PRAMAAN.

## Suggested pages

- **Portfolio:** findings by DPR and severity (stacked bar on `fact_finding`, legend `severity_final`), findings per 100 km, crore per km from `fact_boq_item`.
- **Rules:** the ten rules raising most findings, and the pass rate per rule (`SUM(passed) / SUM(checks)` on `fact_check`).
- **Decisions:** share of findings decided, and accepted against rejected by rule, from `fact_finding[status]` and `fact_decision`.

No `.pbit` template is shipped. A template is a binary file saved from Power BI Desktop, which runs only on Windows, and it was not built on this project's machines. The steps above build the same model.
