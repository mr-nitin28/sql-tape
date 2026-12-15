export function ident(value: string) {
  if (
    !value.trim() ||
    value.includes("\0") ||
    new TextEncoder().encode(value).length > 63
  ) {
    throw new Error(
      "Use a non-empty PostgreSQL identifier of at most 63 bytes.",
    );
  }
  return '"' + value.replaceAll('"', '""') + '"';
}

export function qualified(schema: string, name: string) {
  return `${ident(schema)}.${ident(name)}`;
}

export const safeTypes = [
  "integer",
  "bigint",
  "smallint",
  "numeric",
  "text",
  "varchar",
  "boolean",
  "date",
  "timestamp",
  "timestamptz",
  "uuid",
  "jsonb",
  "real",
  "double precision",
  "bytea",
] as const;

export function sqlType(dataType: string, parameters = "") {
  if (!safeTypes.some((type) => type === dataType))
    throw new Error("Select a supported data type.");
  if (!parameters.trim()) return dataType;
  const match = /^(\d+)(?:\s*,\s*(-?\d+))?$/.exec(parameters.trim());
  if (!match)
    throw new Error("Enter valid type parameters, such as 100 or 12,2.");
  const size = Number(match[1]);
  const scale = match[2] === undefined ? undefined : Number(match[2]);
  if (
    dataType === "varchar" &&
    size >= 1 &&
    size <= 10485760 &&
    scale === undefined
  )
    return `varchar(${size})`;
  if (
    dataType === "numeric" &&
    size >= 1 &&
    size <= 1000 &&
    (scale === undefined || Math.abs(scale) <= 1000)
  ) {
    return `numeric(${size}${scale === undefined ? "" : `,${scale}`})`;
  }
  if (
    ["timestamp", "timestamptz"].includes(dataType) &&
    size <= 6 &&
    scale === undefined
  )
    return `${dataType}(${size})`;
  throw new Error("The selected type does not accept those parameters.");
}
