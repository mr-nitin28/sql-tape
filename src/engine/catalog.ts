import type { PGlite } from "@electric-sql/pglite";
import type { Catalog, ForeignKey, Relation } from "./protocol";

export async function readCatalog(db: PGlite): Promise<Catalog> {
  const { rows } = await db.query<{ catalog: Catalog }>(`
    WITH namespaces AS (
      SELECT oid, nspname FROM pg_namespace
      WHERE nspname NOT IN ('pg_catalog', 'information_schema')
        AND nspname NOT LIKE 'pg_toast%' AND nspname NOT LIKE 'pg_temp_%'
    ),
    relations AS (
      SELECT c.oid, n.nspname AS schema, c.relname AS name,
        CASE c.relkind WHEN 'v' THEN 'View' WHEN 'm' THEN 'Materialized view'
          WHEN 'f' THEN 'Foreign table' WHEN 'S' THEN 'Sequence' ELSE 'Table' END AS kind
      FROM pg_class c JOIN namespaces n ON n.oid = c.relnamespace
      WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
    ),
    details AS (
      SELECT r.schema, r.name, r.kind,
        COALESCE((SELECT json_agg(json_build_object(
          'name', a.attname, 'dataType', format_type(a.atttypid, a.atttypmod),
          'nullable', NOT a.attnotnull, 'defaultValue', pg_get_expr(d.adbin, d.adrelid),
          'generated', a.attgenerated <> '', 'identity', NULLIF(a.attidentity::text, '')
        ) ORDER BY a.attnum)
        FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
        WHERE a.attrelid = r.oid AND a.attnum > 0 AND NOT a.attisdropped), '[]') AS columns,
        COALESCE((SELECT json_agg(a.attname ORDER BY k.pos)
          FROM (
            SELECT i.indkey, i.indnkeyatts FROM pg_index i WHERE i.indrelid = r.oid AND i.indisunique
              AND i.indisvalid AND i.indimmediate AND i.indpred IS NULL AND i.indexprs IS NULL
              AND NOT EXISTS (
                SELECT 1 FROM unnest(i.indkey) WITH ORDINALITY AS cols(attnum, pos)
                LEFT JOIN pg_attribute a ON a.attrelid = r.oid AND a.attnum = cols.attnum
                WHERE cols.pos <= i.indnkeyatts AND a.attnotnull IS DISTINCT FROM true
              )
            ORDER BY i.indisprimary DESC, i.indexrelid LIMIT 1
          ) i
          CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum, pos)
          JOIN pg_attribute a ON a.attrelid = r.oid AND a.attnum = k.attnum
          WHERE k.pos <= i.indnkeyatts
        ), '[]') AS key,
        COALESCE((SELECT json_agg(json_build_object('name', conname, 'definition', pg_get_constraintdef(oid)) ORDER BY conname)
          FROM pg_constraint WHERE conrelid = r.oid AND conparentid = 0), '[]') AS constraints,
        COALESCE((SELECT json_agg(json_build_object('name', c.relname, 'definition', pg_get_indexdef(i.indexrelid)) ORDER BY c.relname)
          FROM pg_index i JOIN pg_class c ON i.indexrelid = c.oid WHERE i.indrelid = r.oid), '[]') AS indexes,
        COALESCE((SELECT json_agg(json_build_object('name', tgname, 'definition', pg_get_triggerdef(oid)) ORDER BY tgname)
          FROM pg_trigger WHERE tgrelid = r.oid AND NOT tgisinternal), '[]') AS triggers
      FROM relations r
    ),
    foreign_keys AS (
      SELECT con.conname AS name,
        src.schema AS "sourceSchema", src.name AS source,
        dst.schema AS "targetSchema", dst.name AS target,
        (SELECT json_agg(a.attname ORDER BY k.pos)
          FROM unnest(con.conkey) WITH ORDINALITY AS k(attnum, pos)
          JOIN pg_attribute a ON a.attrelid = src.oid AND a.attnum = k.attnum) AS "sourceColumns",
        (SELECT json_agg(a.attname ORDER BY k.pos)
          FROM unnest(con.confkey) WITH ORDINALITY AS k(attnum, pos)
          JOIN pg_attribute a ON a.attrelid = dst.oid AND a.attnum = k.attnum) AS "targetColumns"
      FROM pg_constraint con
      JOIN relations src ON src.oid = con.conrelid JOIN relations dst ON dst.oid = con.confrelid
      WHERE con.contype = 'f' AND con.conparentid = 0
    )
    SELECT json_build_object(
      'schemas', COALESCE((SELECT json_agg(nspname ORDER BY nspname) FROM namespaces), '[]'),
      'relations', COALESCE((SELECT json_agg(details ORDER BY schema, name) FROM details), '[]'),
      'foreignKeys', COALESCE((SELECT json_agg(foreign_keys ORDER BY "sourceSchema", source, name) FROM foreign_keys), '[]'),
      'routines', COALESCE((SELECT json_agg(json_build_object('schema', n.nspname, 'name', p.proname,
        'args', pg_get_function_identity_arguments(p.oid), 'kind', CASE p.prokind WHEN 'p' THEN 'Procedure' ELSE 'Function' END)
        ORDER BY n.nspname, p.proname, p.oid)
        FROM pg_proc p JOIN namespaces n ON n.oid = p.pronamespace WHERE p.prokind IN ('f', 'p')), '[]')
    ) AS catalog
  `);
  return rows[0].catalog;
}

export function relationId(relation: Pick<Relation, "schema" | "name">) {
  return JSON.stringify([relation.schema, relation.name]);
}

export function relationshipCaption(key: ForeignKey) {
  return `${key.sourceSchema}.${key.source} (${key.sourceColumns.join(", ")}) → ${key.targetSchema}.${key.target} (${key.targetColumns.join(", ")})`;
}
