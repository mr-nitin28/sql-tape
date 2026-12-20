import type { Catalog } from "../engine/protocol";
import { qualified } from "../lib/sql";
import { expansionFor } from "./manifests";
import type { DatasetId } from "./manifests";

// Fingerprints of the original public tables in the pinned engine. Custom tables
// outside this set are preserved. Refuse to insert into altered tables or triggers.
const originalShapes = {
  subscriptions:
    "a389821ca98359c0a935b669c02997708a484cd7c3af3932d017816a53de6315",
  ecommerce: "a77669c88de6241a03707f6e83cfe6668f58670bedd61187b1bc2b0509fc5ab7",
  banking: "57dcc955f68dfc9f7e52955c40a759e57254c762dcad821466a2626a13427ab8",
  education: "25d9954ec8d9395e81c0bf407edaa51d7f37bb09d96f465d9aee4dfc56130dc9",
  healthcare:
    "7694f98394e3fcca6b22b5a219b81921975b3f218d4fd61555e89b19f8eec7e7",
  "software-qa":
    "d04f01be584bb3e19bf8f71d96c60ed8aa8930100bf67e2067cdb4addd6efae4",
} as const;

export async function expansionCheck(id: DatasetId, catalog: Catalog) {
  if (id === "company" || id === "empty") return;
  const names = Object.keys(expansionFor(id, 1)!.counts).sort();
  const tables = names.map((name) =>
    catalog.relations.find((r) => r.schema === "public" && r.name === name),
  );
  const bytes = new TextEncoder().encode(JSON.stringify(tables));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const shape = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  if (shape !== originalShapes[id]) return;

  // The additional rows are self-contained. Even unused IDs in this range
  // must be clear so joins in an expansion can never select a user's data.
  const occupied = names.map(
    (name) =>
      `SELECT 1 FROM ${qualified("public", name)} WHERE id BETWEEN 10001 AND 19999`,
  );
  return {
    sql: `SELECT NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_class c
      WHERE c.relnamespace='public'::regnamespace AND c.relname = ANY(string_to_array($1, ','))
        AND (c.relkind <> 'r' OR c.relhasrules OR c.relrowsecurity OR c.relhassubclass OR c.relispartition)
    ) AND NOT EXISTS (${occupied.join(" UNION ALL ")}) AS compatible`,
    params: [names.join(",")],
  };
}
