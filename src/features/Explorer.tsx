import { memo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Code2,
  Link2,
  ListTree,
  Hash,
  CalendarDays,
  Type,
  ToggleLeft,
  FileCode2,
  GitFork,
  KeyRound,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Table2,
  X,
  Zap,
} from "lucide-react";
import type { Catalog, Relation } from "../engine/protocol";
import { relationId } from "../engine/catalog";
import { IconButton } from "../components/ui";

type Props = {
  catalog: Catalog;
  selected?: Relation;
  closeDrawer: () => void;
  ready: boolean;
  refresh: () => void;
  create: () => void;
  openRelation: (relation: Relation) => void;
  preview: (relation: Relation) => void;
  diagram: () => void;
};

function columnIcon(type: string) {
  if (
    /^(smallint|bigint|integer|numeric|real|double precision|decimal)/i.test(
      type,
    )
  )
    return Hash;
  if (/^(time|date)/i.test(type)) return CalendarDays;
  if (type === "boolean") return ToggleLeft;
  return Type;
}

function shortType(type: string) {
  return type
    .replace(/^character varying\b/, "varchar")
    .replace(/^timestamp with time zone$/, "timestamptz")
    .replace(/^timestamp without time zone$/, "timestamp");
}

export const Explorer = memo(function Explorer({
  catalog,
  selected,
  closeDrawer,
  ready,
  refresh,
  create,
  openRelation,
  preview,
  diagram,
}: Props) {
  const [search, setSearch] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [expansion, setExpansion] = useState(new Map<string, boolean>());
  const filter = search.trim().toLowerCase();
  const matchesName = (entry: { schema: string; name: string }) =>
    `${entry.schema}.${entry.name}`.toLowerCase().includes(filter);
  const matchesColumn = (entry: { name: string }) =>
    entry.name.toLowerCase().includes(filter);
  const matches = (entry: Relation) =>
    matchesName(entry) || entry.columns.some(matchesColumn);
  function toggle(
    set: Set<string>,
    update: (value: Set<string>) => void,
    name: string,
  ) {
    const next = new Set(set);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    update(next);
  }
  return (
    <aside className="explorer" id="schema-drawer" aria-label="Schema explorer">
      <div className="explorer-heading">
        <h2>Explorer</h2>
        <IconButton label="Refresh schema" disabled={!ready} onClick={refresh}>
          <RefreshCw />
        </IconButton>
        <IconButton
          className="icon-button drawer-close"
          label="Close schema explorer"
          onClick={closeDrawer}
        >
          <X />
        </IconButton>
      </div>
      <div className="schema-search">
        <Search />
        <input
          className="explorer-search"
          aria-label="Filter schema objects"
          placeholder="Find tables or columns"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {search && (
          <IconButton label="Clear schema filter" onClick={() => setSearch("")}>
            <X />
          </IconButton>
        )}
      </div>
      <div className="explorer-tree">
        {catalog.schemas.map((schema) => {
          const relations = catalog.relations.filter(
            (entry) => entry.schema === schema && matches(entry),
          );
          const routines = catalog.routines.filter(
            (entry) =>
              entry.schema === schema &&
              (!filter ||
                `${schema}.${entry.name}`.toLowerCase().includes(filter)),
          );
          if (filter && !relations.length && !routines.length) return null;
          const schemaKey = JSON.stringify([schema, !!filter]);
          const schemaOpen = !collapsed.has(schemaKey);
          return (
            <div className="schema-group" key={schema}>
              <button
                className="schema-title"
                type="button"
                aria-expanded={schemaOpen}
                onClick={() => toggle(collapsed, setCollapsed, schemaKey)}
              >
                {schemaOpen ? <ChevronDown /> : <ChevronRight />}
                <Layers className="schema-icon" />
                <span>{schema}</span>
                <small>{relations.length + routines.length}</small>
              </button>
              {schemaOpen && (
                <ul>
                  {relations.map((relation) => {
                    const id = relationId(relation);
                    const isSelected = Boolean(
                      selected && relationId(selected) === id,
                    );
                    const byColumn = !matchesName(relation);
                    const key = JSON.stringify([id, byColumn]);
                    const open = expansion.get(key) ?? (byColumn || isSelected);
                    const foreignKeys = open
                      ? catalog.foreignKeys.filter(
                          (fk) =>
                            fk.sourceSchema === schema &&
                            fk.source === relation.name,
                        )
                      : [];
                    return (
                      <li key={id}>
                        <div
                          className={`relation-item ${isSelected ? "chosen" : ""}`}
                        >
                          <button
                            type="button"
                            className="tree-expand"
                            aria-label={`Columns of ${relation.name}`}
                            aria-expanded={open}
                            onClick={() =>
                              setExpansion(new Map(expansion).set(key, !open))
                            }
                          >
                            {open ? <ChevronDown /> : <ChevronRight />}
                          </button>
                          <button
                            type="button"
                            className="relation-name"
                            title={relation.name}
                            aria-label={`Inspect ${schema}.${relation.name}`}
                            onClick={() => openRelation(relation)}
                          >
                            {relation.kind === "Table" ? (
                              <Table2 />
                            ) : (
                              <FileCode2 />
                            )}
                            <span>{relation.name}</span>
                          </button>
                          {relation.kind !== "Sequence" && (
                            <IconButton
                              label={`Open SELECT for ${schema}.${relation.name}`}
                              disabled={!ready}
                              onClick={() => preview(relation)}
                            >
                              <Code2 />
                            </IconButton>
                          )}
                        </div>
                        {open && (
                          <ul className="column-list">
                            {relation.columns.map((column) => {
                              const foreign = foreignKeys.find((fk) =>
                                fk.sourceColumns.includes(column.name),
                              );
                              const primary = relation.key.includes(
                                column.name,
                              );
                              const Icon = primary
                                ? KeyRound
                                : foreign
                                  ? Link2
                                  : columnIcon(column.dataType);
                              return (
                                <li
                                  key={column.name}
                                  title={`${column.name} · ${column.dataType}${primary ? " · Primary key" : ""}${foreign ? ` · References ${foreign.targetSchema}.${foreign.target}` : ""}`}
                                  className={
                                    filter && matchesColumn(column)
                                      ? "column-hit"
                                      : ""
                                  }
                                >
                                  <Icon
                                    className={
                                      primary
                                        ? "primary-key"
                                        : foreign
                                          ? "foreign-key"
                                          : undefined
                                    }
                                  />
                                  <span>{column.name}</span>
                                  <small>{shortType(column.dataType)}</small>
                                </li>
                              );
                            })}
                            {relation.indexes.map((entry) => (
                              <li
                                key={`idx:${entry.name}:${entry.definition}`}
                                className="relation-meta"
                                title={entry.definition}
                              >
                                <ListTree />
                                <span>{entry.name}</span>
                                <small>index</small>
                              </li>
                            ))}
                            {relation.triggers.map((entry) => (
                              <li
                                key={`trg:${entry.name}:${entry.definition}`}
                                className="relation-meta"
                                title={entry.definition}
                              >
                                <Zap />
                                <span>{entry.name}</span>
                                <small>trigger</small>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                  {routines.map((entry) => (
                    <li
                      key={`${entry.name}(${entry.args})`}
                      className="routine"
                      title={`${entry.kind}(${entry.args})`}
                    >
                      <FileCode2 />
                      {entry.name}
                    </li>
                  ))}
                  {!relations.length && !routines.length && (
                    <li className="tree-empty">No objects yet</li>
                  )}
                </ul>
              )}
            </div>
          );
        })}
        {filter &&
          !catalog.relations.some(matches) &&
          !catalog.routines.some((entry) =>
            `${entry.schema}.${entry.name}`.toLowerCase().includes(filter),
          ) && <p className="tree-empty">No matching objects</p>}
      </div>
      <div className="explorer-footer">
        <button className="button new-table" disabled={!ready} onClick={create}>
          <Plus /> New table
        </button>
        <button
          className="button relationship-button"
          onClick={diagram}
          disabled={!ready}
        >
          <GitFork /> Relationships
        </button>
      </div>
    </aside>
  );
});
