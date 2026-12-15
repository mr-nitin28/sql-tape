import type { Relation } from "../engine/protocol";
import { ident, qualified, sqlType } from "../lib/sql";

export type Field = {
  id: string;
  original?: string;
  name: string;
  type: string;
  size: string;
  nullable: boolean;
  unique: boolean;
  primary: boolean;
  defaultValue: string;
};
export type ForeignField = {
  columns: string;
  relation: string;
  target: string;
  onDelete: string;
  onUpdate: string;
};
export type DesignDraft = {
  schema: string;
  name: string;
  fields: Field[];
  removedConstraints: string[];
  check: string;
  foreign: ForeignField;
};

export function newField(name = ""): Field {
  return {
    id: crypto.randomUUID(),
    name,
    type: "text",
    size: "",
    nullable: true,
    unique: false,
    primary: false,
    defaultValue: "",
  };
}

function splitType(type: string) {
  const match =
    /^(varchar|character varying|numeric|timestamp|timestamp with time zone|timestamp without time zone)(?:\(([^)]+)\))?(.*)$/.exec(
      type,
    );
  const name = match ? match[1] + match[3] : type;
  const aliases: Record<string, string> = {
    "character varying": "varchar",
    "timestamp without time zone": "timestamp",
    "timestamp with time zone": "timestamptz",
  };
  return { type: aliases[name] ?? name, size: match?.[2] ?? "" };
}

export function describeDesign(
  relation?: Relation,
  schema = "public",
): DesignDraft {
  return {
    schema: relation?.schema ?? schema,
    name: relation?.name ?? "",
    removedConstraints: [],
    check: "",
    foreign: {
      columns: "",
      relation: "",
      target: "",
      onDelete: "NO ACTION",
      onUpdate: "NO ACTION",
    },
    fields: relation
      ? relation.columns.map((column) => ({
          ...newField(column.name),
          ...splitType(column.dataType),
          original: column.name,
          nullable: column.nullable,
          defaultValue: column.generated ? "" : (column.defaultValue ?? ""),
        }))
      : [
          {
            ...newField("id"),
            type: "integer",
            nullable: false,
            primary: true,
          },
          newField(),
        ],
  };
}

const actions = ["NO ACTION", "RESTRICT", "CASCADE", "SET NULL", "SET DEFAULT"];
export { actions as foreignActions };

export function designSql(
  draft: DesignDraft,
  relation: Relation | undefined,
  references: Relation[],
) {
  const { fields, foreign } = draft;
  const target = qualified(draft.schema, draft.name);
  if (!fields.length) throw new Error("Add at least one column.");
  if (new Set(fields.map((field) => field.name)).size !== fields.length)
    throw new Error("Each column needs a unique name.");
  const part = (field: Field) => {
    const type = sqlType(field.type, field.size);
    return [
      ident(field.name),
      type,
      field.primary || !field.nullable ? "NOT NULL" : "",
      field.unique ? "UNIQUE" : "",
      field.defaultValue.trim() ? `DEFAULT (${field.defaultValue.trim()})` : "",
    ]
      .filter(Boolean)
      .join(" ");
  };
  const commands: string[] = [];
  const constraints: string[] = [];
  const primary = fields
    .filter((field) => field.primary)
    .map((field) => ident(field.name));
  if (primary.length) constraints.push(`PRIMARY KEY (${primary.join(", ")})`);
  if (draft.check.trim()) constraints.push(`CHECK (${draft.check.trim()})`);
  if (foreign.columns || foreign.target || foreign.relation) {
    const reference = references.find(
      (entry) =>
        JSON.stringify([entry.schema, entry.name]) === foreign.relation,
    );
    if (
      !reference ||
      !foreign.columns ||
      !foreign.target ||
      !actions.includes(foreign.onDelete) ||
      !actions.includes(foreign.onUpdate)
    )
      throw new Error("Choose the source and target of the foreign key.");
    const names = (value: string) =>
      value.split(",").map((name) => name.trim());
    const sources = names(foreign.columns);
    const targets = names(foreign.target);
    if (
      sources.length !== targets.length ||
      sources.some((name) => !fields.some((field) => field.name === name)) ||
      targets.some(
        (name) => !reference.columns.some((field) => field.name === name),
      )
    ) {
      throw new Error(
        "Foreign key column lists must have matching lengths and valid names.",
      );
    }
    constraints.push(
      `FOREIGN KEY (${sources.map(ident).join(", ")}) REFERENCES ${qualified(reference.schema, reference.name)} (${targets.map(ident).join(", ")}) ON UPDATE ${foreign.onUpdate} ON DELETE ${foreign.onDelete}`,
    );
  }
  if (!relation)
    return [
      `CREATE TABLE ${target} (\n  ${[...fields.map(part), ...constraints].join(",\n  ")}\n)`,
    ];
  const original = qualified(relation.schema, relation.name);
  const alter = (change: string) =>
    commands.push(`ALTER TABLE ${original} ${change}`);
  for (const name of draft.removedConstraints)
    alter(`DROP CONSTRAINT ${ident(name)}`);
  for (const column of relation.columns) {
    const edited = fields.find((entry) => entry.original === column.name);
    if (!edited) {
      alter(`DROP COLUMN ${ident(column.name)}`);
      continue;
    }
    const before = splitType(column.dataType);
    const name = ident(edited.name);
    if (column.name !== edited.name)
      alter(`RENAME COLUMN ${ident(column.name)} TO ${name}`);
    if (edited.type !== before.type || edited.size !== before.size)
      alter(`ALTER COLUMN ${name} TYPE ${sqlType(edited.type, edited.size)}`);
    if (edited.nullable !== column.nullable)
      alter(
        `ALTER COLUMN ${name} ${edited.nullable ? "DROP" : "SET"} NOT NULL`,
      );
    if (
      !column.generated &&
      column.identity !== "a" &&
      edited.defaultValue.trim() !== (column.defaultValue ?? "")
    ) {
      alter(
        `ALTER COLUMN ${name} ${edited.defaultValue.trim() ? `SET DEFAULT (${edited.defaultValue.trim()})` : "DROP DEFAULT"}`,
      );
    }
    if (edited.unique) alter(`ADD UNIQUE (${name})`);
  }
  for (const field of fields.filter((entry) => entry.original === undefined))
    alter(`ADD COLUMN ${part(field)}`);
  for (const constraint of constraints) alter(`ADD ${constraint}`);
  if (draft.name !== relation.name) alter(`RENAME TO ${ident(draft.name)}`);
  if (draft.schema !== relation.schema)
    commands.push(
      `ALTER TABLE ${qualified(relation.schema, draft.name)} SET SCHEMA ${ident(draft.schema)}`,
    );
  return commands;
}
