import { useId, useState } from "react";
import { GitFork, KeyRound, Link2, Table2 } from "lucide-react";
import { Modal } from "../components/ui";
import { relationId, relationshipCaption } from "../engine/catalog";
import type { Catalog, ForeignKey, Relation } from "../engine/protocol";

const CARD_W = 224;
const HEADER_H = 34;
const ROW_H = 21;
const FOOTER_H = 12;
const MAX_COLS = 7;
const COL_STEP = 278;
const ROW_GAP = 54;
const PAD_X = 20;
const PAD_Y = 20;

function shortType(type: string) {
  return type
    .replace(/^character varying\b/, "varchar")
    .replace(/^timestamp with time zone$/, "timestamptz")
    .replace(/^timestamp without time zone$/, "timestamp");
}

function cardHeight(table: Relation) {
  const shown = Math.min(table.columns.length, MAX_COLS);
  const extra = table.columns.length > MAX_COLS ? 1 : 0;
  return HEADER_H + Math.max(1, shown + extra) * ROW_H + FOOTER_H;
}

function edgeMatchesTable(fk: ForeignKey, tableId: string) {
  return (
    relationId({ schema: fk.sourceSchema, name: fk.source }) === tableId ||
    relationId({ schema: fk.targetSchema, name: fk.target }) === tableId
  );
}

export default function Relationships({
  catalog,
  close,
}: {
  catalog: Catalog;
  close: () => void;
}) {
  const arrow = useId();
  const arrowActive = useId();
  const [hoveredTable, setHoveredTable] = useState<string>();
  const [hoveredFk, setHoveredFk] = useState<number>();
  const tables = catalog.relations.filter((item) => item.kind === "Table");
  const cols = Math.min(3, Math.max(1, tables.length));

  const rowHeights: number[] = [];
  tables.forEach((table, index) => {
    const r = Math.floor(index / cols);
    rowHeights[r] = Math.max(rowHeights[r] ?? 0, cardHeight(table));
  });

  const rowOffsets: number[] = [];
  let currentY = PAD_Y;
  for (let r = 0; r < rowHeights.length; r++) {
    rowOffsets[r] = currentY;
    currentY += rowHeights[r] + ROW_GAP;
  }

  const points = new Map(
    tables.map((table, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      return [
        relationId(table),
        {
          x: PAD_X + col * COL_STEP,
          y: rowOffsets[row],
          h: cardHeight(table),
          row,
          col,
        },
      ];
    }),
  );

  const svgWidth =
    PAD_X * 2 + cols * CARD_W + Math.max(0, cols - 1) * (COL_STEP - CARD_W);
  const svgHeight = Math.max(180, currentY - ROW_GAP + PAD_Y);

  const hasHover = hoveredTable !== undefined || hoveredFk !== undefined;
  const isFkActive = (fk: ForeignKey, index: number) => {
    if (hoveredFk !== undefined) return hoveredFk === index;
    if (hoveredTable !== undefined) return edgeMatchesTable(fk, hoveredTable);
    return false;
  };
  const isTableActive = (tableId: string) => {
    if (!hasHover) return true;
    if (hoveredTable === tableId) return true;
    if (hoveredFk !== undefined) {
      const fk = catalog.foreignKeys[hoveredFk];
      return fk ? edgeMatchesTable(fk, tableId) : false;
    }
    return catalog.foreignKeys.some(
      (fk) =>
        edgeMatchesTable(fk, hoveredTable!) && edgeMatchesTable(fk, tableId),
    );
  };

  return (
    <Modal title="Relationships" close={close} wide>
      {tables.length === 0 ? (
        <p className="empty-inline">
          Create a table to start a relationship diagram.
        </p>
      ) : (
        <div className="tool-form">
          <div className="erd-toolbar">
            <span className="muted">
              {tables.length} {tables.length === 1 ? "table" : "tables"} ·{" "}
              {catalog.foreignKeys.length}{" "}
              {catalog.foreignKeys.length === 1
                ? "foreign key"
                : "foreign keys"}
            </span>
            <span className="erd-hint">
              Hover a table or relationship to trace connections
            </span>
          </div>
          <div
            className="relationship-scroll"
            role="region"
            tabIndex={0}
            aria-label="Scrollable entity relationship diagram"
          >
            <svg
              className="erd"
              width={svgWidth}
              height={svgHeight}
              role="img"
              aria-label="Foreign key relationships from the active PostgreSQL catalog"
            >
              <defs>
                <marker
                  id={arrow}
                  viewBox="0 0 10 10"
                  markerWidth="7"
                  markerHeight="7"
                  refX="9"
                  refY="5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" />
                </marker>
                <marker
                  id={arrowActive}
                  viewBox="0 0 10 10"
                  markerWidth="7"
                  markerHeight="7"
                  refX="9"
                  refY="5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" />
                </marker>
              </defs>
              {catalog.foreignKeys.map((key, i) => {
                const from = points.get(
                  relationId({ schema: key.sourceSchema, name: key.source }),
                );
                const to = points.get(
                  relationId({ schema: key.targetSchema, name: key.target }),
                );
                if (!from || !to) return null;
                const active = isFkActive(key, i);
                const lane = (i % 5) * 6;
                const y1 = from.y + 18 + (i % 4) * 5;
                const y2 = to.y + 18 + (i % 4) * 5;
                const gutterOut = 14 + lane;
                const gutterY =
                  from.row === to.row
                    ? from.y - 16 - (i % 4) * 5
                    : Math.min(from.y, to.y) +
                      (from.row < to.row ? from.h : to.h) +
                      16 +
                      (i % 4) * 5;
                const path =
                  from === to
                    ? `M ${from.x + CARD_W} ${y1} H ${from.x + CARD_W + gutterOut} V ${from.y - 14} H ${from.x + CARD_W - 44} V ${from.y}`
                    : from.col < to.col && from.row === to.row
                      ? `M ${from.x + CARD_W} ${y1} H ${from.x + CARD_W + gutterOut} V ${y2} H ${to.x}`
                      : from.col > to.col && from.row === to.row
                        ? `M ${from.x} ${y1} H ${from.x - gutterOut} V ${gutterY} H ${to.x + CARD_W + gutterOut} V ${y2} H ${to.x + CARD_W}`
                        : `M ${from.x + CARD_W} ${y1} H ${from.x + CARD_W + gutterOut} V ${gutterY} H ${to.x - gutterOut} V ${y2} H ${to.x}`;
                return (
                  <path
                    key={i}
                    d={path}
                    markerEnd={`url(#${active ? arrowActive : arrow})`}
                    className={`erd-edge ${active ? "active" : hasHover ? "dimmed" : ""}`}
                    onMouseEnter={() => setHoveredFk(i)}
                    onMouseLeave={() => setHoveredFk(undefined)}
                  >
                    <title>{relationshipCaption(key)}</title>
                  </path>
                );
              })}
              {tables.map((table) => {
                const id = relationId(table);
                const pos = points.get(id)!;
                const active = isTableActive(id);
                const highlighted = hoveredTable === id;
                const tableFks = catalog.foreignKeys.filter(
                  (fk) =>
                    fk.sourceSchema === table.schema &&
                    fk.source === table.name,
                );
                const visibleCols = table.columns.slice(0, MAX_COLS);
                const remaining = table.columns.length - visibleCols.length;
                return (
                  <g
                    key={id}
                    transform={`translate(${pos.x},${pos.y})`}
                    className={`erd-node ${highlighted ? "highlighted" : !active ? "dimmed" : ""}`}
                    onMouseEnter={() => setHoveredTable(id)}
                    onMouseLeave={() => setHoveredTable(undefined)}
                  >
                    <rect
                      className="erd-card"
                      width={CARD_W}
                      height={pos.h}
                      rx="8"
                    />
                    <rect
                      className="erd-card-head"
                      width={CARD_W}
                      height={HEADER_H}
                      rx="8"
                    />
                    <rect
                      className="erd-card-head-square"
                      y={HEADER_H - 8}
                      width={CARD_W}
                      height="8"
                    />
                    <line x1="0" x2={CARD_W} y1={HEADER_H} y2={HEADER_H} />
                    <text x="12" y="22" className="erd-title">
                      {table.name.length > 20
                        ? table.name.slice(0, 19) + "…"
                        : table.name}
                      <title>
                        {table.schema}.{table.name}
                      </title>
                    </text>
                    <text
                      x={CARD_W - 10}
                      y="21"
                      textAnchor="end"
                      className="erd-col-count"
                    >
                      {table.columns.length} cols
                    </text>
                    {visibleCols.map((col, idx) => {
                      const isPk = table.key.includes(col.name);
                      const isFk = tableFks.some((fk) =>
                        fk.sourceColumns.includes(col.name),
                      );
                      const rowY = HEADER_H + 17 + idx * ROW_H;
                      const label =
                        col.name.length > 14
                          ? col.name.slice(0, 13) + "…"
                          : col.name;
                      const typeStr = shortType(col.dataType);
                      const short =
                        typeStr.length > 12
                          ? typeStr.slice(0, 11) + "…"
                          : typeStr;
                      return (
                        <g key={col.name}>
                          {isPk ? (
                            <text x="11" y={rowY} className="erd-badge-pk">
                              PK
                            </text>
                          ) : isFk ? (
                            <text x="11" y={rowY} className="erd-badge-fk">
                              FK
                            </text>
                          ) : (
                            <circle
                              cx="17"
                              cy={rowY - 4}
                              r="2"
                              className="erd-dot"
                            />
                          )}
                          <text x="32" y={rowY} className="erd-col-name">
                            {label}
                          </text>
                          <text
                            x={CARD_W - 10}
                            y={rowY}
                            textAnchor="end"
                            className="erd-col-type"
                          >
                            {short}
                          </text>
                        </g>
                      );
                    })}
                    {remaining > 0 && (
                      <text
                        x="12"
                        y={HEADER_H + 17 + visibleCols.length * ROW_H}
                        className="erd-more"
                      >
                        +{remaining} more{" "}
                        {remaining === 1 ? "column" : "columns"}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
          {catalog.foreignKeys.length > 0 ? (
            <ul className="relationships-list">
              {catalog.foreignKeys.map((key, index) => (
                <li
                  key={index}
                  className={isFkActive(key, index) ? "active" : undefined}
                  onMouseEnter={() => setHoveredFk(index)}
                  onMouseLeave={() => setHoveredFk(undefined)}
                >
                  <GitFork />
                  <span>{relationshipCaption(key)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">
              There are no foreign keys in this workspace.
            </p>
          )}
          <div className="diagram-legend">
            <span>
              <Table2 /> Table
            </span>
            <span>
              <KeyRound /> Primary / unique key (PK)
            </span>
            <span>
              <Link2 /> Foreign key (FK)
            </span>
          </div>
        </div>
      )}
    </Modal>
  );
}
