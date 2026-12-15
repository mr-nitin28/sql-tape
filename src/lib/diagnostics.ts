// PostgreSQL uses one-based character offsets. A Unicode code point may span
// two UTF-16 code units, so String.slice(position) alone would misplace it.
export function locateError(sql: string, position?: number) {
  if (!position || !Number.isSafeInteger(position) || position < 1) return;
  let line = 1,
    column = 1,
    at = 1;
  let afterCR = false;
  for (const character of sql) {
    if (at === position) break;
    if (character === "\n" || character === "\r") {
      if (character !== "\n" || !afterCR) line++;
      column = 1;
    } else column++;
    afterCR = character === "\r";
    at++;
  }
  if (at !== position) return;
  return { line, column };
}

const advice: Record<string, string> = {
  "42601":
    "Review the SQL near the indicated position. Check commas, quotes and parentheses.",
  "42P01":
    "Find the table in Explorer. Check the active workspace and use the schema name when needed.",
  "42703":
    "Search Explorer for the column. Use double quotes around names that contain capital letters or spaces.",
  "42702": "Add a table alias before the ambiguous column name.",
  "23505": "Choose an unused key or update the existing row instead.",
  "23503":
    "Check the parent and child keys in Relationships before changing this row.",
  "23502": "Provide a value for each required column or use a defined default.",
  "23514":
    "Inspect the table constraints and adjust the value to satisfy its check.",
  "22P02": "Check that each value matches the data type shown in Explorer.",
  "22012":
    "Check the denominator. Use NULLIF(denominator, 0) if a missing ratio is appropriate.",
  "57014": "Try a smaller date range or use Explain query to inspect the plan.",
};
export function errorAdvice(code?: string) {
  return code ? advice[code] : undefined;
}
