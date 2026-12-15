import { useState } from "react";
import { Check, Copy } from "lucide-react";

const KEYWORDS = new Set([
  "SELECT",
  "FROM",
  "WHERE",
  "AND",
  "OR",
  "NOT",
  "IN",
  "IS",
  "NULL",
  "TRUE",
  "FALSE",
  "AS",
  "ON",
  "USING",
  "JOIN",
  "INNER",
  "LEFT",
  "RIGHT",
  "FULL",
  "CROSS",
  "GROUP",
  "BY",
  "HAVING",
  "ORDER",
  "ASC",
  "DESC",
  "NULLS",
  "FIRST",
  "LAST",
  "LIMIT",
  "OFFSET",
  "DISTINCT",
  "WITH",
  "RECURSIVE",
  "UNION",
  "INTERSECT",
  "EXCEPT",
  "ALL",
  "CASE",
  "WHEN",
  "THEN",
  "ELSE",
  "END",
  "OVER",
  "PARTITION",
  "FILTER",
  "EXISTS",
  "BETWEEN",
  "LIKE",
  "ILIKE",
  "INSERT",
  "INTO",
  "VALUES",
  "UPDATE",
  "SET",
  "DELETE",
  "RETURNING",
  "CREATE",
  "ALTER",
  "DROP",
  "TRUNCATE",
  "TABLE",
  "VIEW",
  "INDEX",
  "SCHEMA",
  "ADD",
  "COLUMN",
  "RENAME",
  "TO",
  "PRIMARY",
  "KEY",
  "FOREIGN",
  "REFERENCES",
  "UNIQUE",
  "CHECK",
  "DEFAULT",
  "CONSTRAINT",
  "CASCADE",
  "RESTRICT",
  "NO",
  "ACTION",
  "BEGIN",
  "COMMIT",
  "ROLLBACK",
  "SAVEPOINT",
  "EXPLAIN",
  "ANALYZE",
  "INTEGER",
  "INT",
  "BIGINT",
  "SMALLINT",
  "NUMERIC",
  "TEXT",
  "VARCHAR",
  "BOOLEAN",
  "DATE",
  "TIMESTAMP",
  "TIMESTAMPTZ",
  "UUID",
  "JSONB",
  "REAL",
  "DOUBLE",
  "PRECISION",
  "BYTEA",
]);

type Token = {
  kind: "comment" | "string" | "number" | "keyword" | "quoted" | "plain";
  text: string;
};

const TOKEN_PATTERN =
  /(--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

export function tokenizeSql(sql: string): Token[] {
  const tokens: Token[] = [];
  let cursor = 0;
  for (const match of sql.matchAll(TOKEN_PATTERN)) {
    const index = match.index ?? 0;
    if (index > cursor) {
      tokens.push({ kind: "plain", text: sql.slice(cursor, index) });
    }
    const text = match[0];
    let kind: Token["kind"] = "plain";
    if (text.startsWith("--") || text.startsWith("/*")) kind = "comment";
    else if (text.startsWith("'")) kind = "string";
    else if (text.startsWith('"')) kind = "quoted";
    else if (/^\d/.test(text)) kind = "number";
    else if (KEYWORDS.has(text.toUpperCase())) kind = "keyword";
    tokens.push({ kind, text });
    cursor = index + text.length;
  }
  if (cursor < sql.length) {
    tokens.push({ kind: "plain", text: sql.slice(cursor) });
  }
  return tokens;
}

export function SqlCode({
  sql,
  copyable = true,
  label,
}: {
  sql: string;
  copyable?: boolean;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);
  const tokens = tokenizeSql(sql);

  function copy() {
    if (!navigator.clipboard) return;
    void navigator.clipboard
      .writeText(sql)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      })
      .catch(() => undefined);
  }

  return (
    <div className="sql-code-frame">
      {(label || copyable) && (
        <div className="sql-code-bar">
          <span className="sql-code-lang">{label ?? "PostgreSQL"}</span>
          {copyable && (
            <button
              type="button"
              className="sql-copy-button"
              onClick={copy}
              aria-label={copied ? "Copied SQL" : "Copy SQL"}
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
          )}
        </div>
      )}
      <pre className="code-block">
        <code>
          {tokens.map((token, index) =>
            token.kind === "plain" ? (
              token.text
            ) : (
              <span key={index} className={`sql-tok-${token.kind}`}>
                {token.text}
              </span>
            ),
          )}
        </code>
      </pre>
    </div>
  );
}
