import { describe, expect, it } from "vitest";
import { compareResults } from "../../src/content/evaluate";
import {
  describeDesign,
  designSql,
  newField,
} from "../../src/features/table-schema";
import type { Result, Value } from "../../src/engine/protocol";
import { csvText, parseCsv } from "../../src/lib/csv";
import { ident, sqlType } from "../../src/lib/sql";
import { locateError } from "../../src/lib/diagnostics";

it("maps PostgreSQL character positions, including surrogate pairs and CRLF", () => {
  expect(locateError("😀ab", 3)).toEqual({ line: 1, column: 3 });
  expect(locateError("😀\r\nSELECT", 5)).toEqual({ line: 2, column: 2 });
  expect(locateError("x\ny", 4)).toEqual({ line: 2, column: 2 });
  expect(locateError("x", 3)).toBeUndefined();
});

function table(rows: Value[][], typeOid = 25): Result {
  return {
    columns: [{ name: "value", typeOid }],
    rows,
    rowCount: rows.length,
    truncated: false,
  };
}

describe("SQL generation", () => {
  it("quotes identifiers and rejects unvalidated type parameters", () => {
    expect(ident('team "A"')).toBe('"team ""A"""');
    expect(() => ident("a".repeat(64))).toThrow(/63 bytes/);
    expect(sqlType("numeric", "14, 2")).toBe("numeric(14,2)");
    expect(() => sqlType("numeric", "12); DROP TABLE t")).toThrow();
  });

  it("generates quoted tables with composite keys", () => {
    const draft = describeDesign();
    draft.name = 'Year "2025"';
    draft.fields = [
      { ...newField("week"), type: "integer", primary: true },
      { ...newField("code"), primary: true },
    ];
    expect(designSql(draft, undefined, [])[0]).toContain(
      'PRIMARY KEY ("week", "code")',
    );
    expect(designSql(draft, undefined, [])[0]).toContain(
      '"public"."Year ""2025"""',
    );
  });
});

describe("challenge comparison", () => {
  it("compares multiplicity, order, NULL, and exact numerics", () => {
    expect(
      compareResults(
        table([[null], [""], ["x"], ["x"]]),
        table([["x"], [""], ["x"], [null]]),
      ),
    ).toBe("");
    expect(
      compareResults(table([["a"], ["b"]]), table([["b"], ["a"]]), true),
    ).toMatch(/row order/);
    expect(
      compareResults(table([["x"], ["x"]]), table([["x"], ["y"]])),
    ).toMatch(/differ/);
    expect(compareResults(table([[null]]), table([[""]]))).toMatch(/differ/);
    expect(
      compareResults(
        table([["9223372036854775807"]], 20),
        table([["9223372036854775807.00"]], 1700),
      ),
    ).toBe("");
    expect(
      compareResults(
        table([["1.00000000000000001"]], 1700),
        table([["1.00000000000000002"]], 1700),
      ),
    ).toMatch(/differ/);
  });
});

describe("CSV", () => {
  it("preserves commas, quotes, NULL and spreadsheet formula escaping", () => {
    const source = table([['a,b "c"'], [null], ["\\N"], ["=1+2"]]);
    expect(parseCsv(csvText(source)).records).toEqual([
      ['a,b "c"'],
      ["\\N"],
      ["\\\\N"],
      ["'=1+2"],
    ]);
    expect(parseCsv(csvText(source, false)).records.at(-1)).toEqual(["=1+2"]);
    expect(() => parseCsv("a,b\n1")).toThrow(/row 2/);
  });

  it("retains single-column empty strings separately from SQL NULL", () => {
    const source = table([[""], [null], [""]]);
    expect(parseCsv(csvText(source, false) + "\r\n").records).toEqual([
      [""],
      ["\\N"],
      [""],
    ]);
  });
});
