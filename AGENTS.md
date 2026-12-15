# SQL Workbench Lab

- Keep SQL execution in the PGlite worker. UI features call the typed RPC boundary and use the live catalog for schema details.
- Keep workspace metadata separate from PostgreSQL data and hold the workspace Web Lock until its worker closes.
- Add or update deterministic fixture validation when changing a dataset or challenge.
- Run `npm run check` before handing off changes. Build before running browser tests.
- Record browser and compatibility evidence in `docs/HANDOFF.md` when changing supported behavior.
