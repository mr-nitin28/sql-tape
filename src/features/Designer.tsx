import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { databaseAction } from "../app/workbench";
import { SqlCode } from "../components/SqlCode";
import { IconButton, Modal } from "../components/ui";
import type { Catalog, Relation } from "../engine/protocol";
import { normalizeError } from "../engine/protocol";
import { safeTypes } from "../lib/sql";
import {
  describeDesign,
  designSql,
  foreignActions,
  newField,
} from "./table-schema";
import type { Field } from "./table-schema";

export default function Designer({
  catalog,
  relation,
  close,
  saved,
}: {
  catalog: Catalog;
  relation?: Relation;
  close: () => void;
  saved: (schema: string, name: string) => void;
}) {
  const references = catalog.relations.filter(
    (entry) => entry.kind === "Table",
  );
  const [draft, setDraft] = useState(() =>
    describeDesign(
      relation,
      catalog.schemas.includes("public") ? "public" : catalog.schemas[0],
    ),
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  let commands: string[] = [];
  let validation = "";
  try {
    commands = designSql(draft, relation, references);
  } catch (error) {
    validation = normalizeError(error).message;
  }
  const destructive = Boolean(
    relation?.columns.some(
      (column) => !draft.fields.some((field) => field.original === column.name),
    ) || draft.removedConstraints.length,
  );
  function updateField(id: string, patch: Partial<Field>) {
    setDraft((state) => ({
      ...state,
      fields: state.fields.map((field) =>
        field.id === id ? { ...field, ...patch } : field,
      ),
    }));
  }
  async function apply() {
    if (!commands.length || saving) return;
    setSaving(true);
    setError("");
    try {
      await databaseAction(
        {
          op: "design",
          target: {
            schema: relation?.schema ?? draft.schema,
            name: relation?.name ?? draft.name,
          },
          existing: Boolean(relation),
          sql: JSON.stringify(commands),
        },
        true,
      );
      saved(draft.schema, draft.name);
    } catch (error) {
      setError(normalizeError(error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal
      title={relation ? `Edit ${relation.name}` : "New table"}
      close={() => {
        if (!saving) close();
      }}
      wide
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void apply();
        }}
        className="tool-form"
      >
        <div className="field-grid">
          <label>
            Schema
            <select
              value={draft.schema}
              onChange={(event) =>
                setDraft({ ...draft, schema: event.target.value })
              }
            >
              {catalog.schemas.map((schema) => (
                <option key={schema}>{schema}</option>
              ))}
            </select>
          </label>
          <label>
            Table name
            <input
              value={draft.name}
              onChange={(event) =>
                setDraft({ ...draft, name: event.target.value })
              }
              required
            />
          </label>
        </div>
        <div className="section-heading">
          <h3>Columns</h3>
          <button
            className="button small"
            type="button"
            onClick={() =>
              setDraft({ ...draft, fields: [...draft.fields, newField()] })
            }
          >
            <Plus /> Add column
          </button>
        </div>
        <div className="designer-fields">
          {draft.fields.map((field, index) => {
            const original = relation?.columns.find(
              (entry) => entry.name === field.original,
            );
            const label = `Column ${index + 1}`;
            const types = safeTypes.some((type) => type === field.type)
              ? safeTypes
              : [field.type, ...safeTypes];
            return (
              <fieldset className="column-field" key={field.id}>
                <legend>{label}</legend>
                <div className="column-inputs">
                  <input
                    aria-label={`${label} name`}
                    placeholder="Name"
                    value={field.name}
                    onChange={(event) =>
                      updateField(field.id, { name: event.target.value })
                    }
                    required
                  />
                  <select
                    aria-label={`${label} data type`}
                    value={field.type}
                    onChange={(event) =>
                      updateField(field.id, {
                        type: event.target.value,
                        size: "",
                      })
                    }
                  >
                    {types.map((type) => (
                      <option key={type}>{type}</option>
                    ))}
                  </select>
                  <input
                    aria-label={`${label} type parameters`}
                    placeholder="Size"
                    value={field.size}
                    onChange={(event) =>
                      updateField(field.id, { size: event.target.value })
                    }
                  />
                  <input
                    aria-label={`${label} SQL default`}
                    placeholder="SQL default"
                    disabled={
                      original?.generated || Boolean(original?.identity)
                    }
                    value={field.defaultValue}
                    onChange={(event) =>
                      updateField(field.id, {
                        defaultValue: event.target.value,
                      })
                    }
                  />
                  <IconButton
                    label={`Remove column ${index + 1}`}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        fields: draft.fields.filter(
                          (entry) => entry.id !== field.id,
                        ),
                      })
                    }
                  >
                    <Trash2 />
                  </IconButton>
                </div>
                <div className="inline-options">
                  <label>
                    <input
                      type="checkbox"
                      checked={!field.nullable || field.primary}
                      disabled={field.primary}
                      onChange={(event) =>
                        updateField(field.id, {
                          nullable: !event.target.checked,
                        })
                      }
                    />{" "}
                    Required
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={field.primary}
                      onChange={(event) =>
                        updateField(field.id, { primary: event.target.checked })
                      }
                    />{" "}
                    Add to primary key
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={field.unique}
                      onChange={(event) =>
                        updateField(field.id, { unique: event.target.checked })
                      }
                    />{" "}
                    Add unique
                  </label>
                </div>
              </fieldset>
            );
          })}
        </div>
        <details className="tool-details">
          <summary>Constraints and relationships</summary>
          {relation?.constraints.length ? (
            <ul className="constraint-list">
              {relation.constraints.map((rule) => (
                <li key={rule.name}>
                  <label>
                    <input
                      type="checkbox"
                      checked={draft.removedConstraints.includes(rule.name)}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          removedConstraints: event.target.checked
                            ? [...draft.removedConstraints, rule.name]
                            : draft.removedConstraints.filter(
                                (name) => name !== rule.name,
                              ),
                        })
                      }
                    />{" "}
                    Drop {rule.name}
                  </label>
                  <code>{rule.definition}</code>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="field-grid constraints-inputs">
            <label>
              Check expression
              <input
                value={draft.check}
                placeholder="quantity > 0"
                onChange={(event) =>
                  setDraft({ ...draft, check: event.target.value })
                }
              />
            </label>
            <label>
              Foreign key columns
              <input
                value={draft.foreign.columns}
                placeholder="department_id"
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    foreign: { ...draft.foreign, columns: event.target.value },
                  })
                }
              />
            </label>
            <label>
              Referenced table
              <select
                value={draft.foreign.relation}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    foreign: { ...draft.foreign, relation: event.target.value },
                  })
                }
              >
                <option value="">Select a table</option>
                {references.map((entry) => (
                  <option
                    value={JSON.stringify([entry.schema, entry.name])}
                    key={JSON.stringify([entry.schema, entry.name])}
                  >
                    {entry.schema}.{entry.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Referenced columns
              <input
                value={draft.foreign.target}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    foreign: { ...draft.foreign, target: event.target.value },
                  })
                }
              />
            </label>
            <label>
              On update
              <select
                value={draft.foreign.onUpdate}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    foreign: { ...draft.foreign, onUpdate: event.target.value },
                  })
                }
              >
                {foreignActions.map((action) => (
                  <option key={action}>{action}</option>
                ))}
              </select>
            </label>
            <label>
              On delete
              <select
                value={draft.foreign.onDelete}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    foreign: { ...draft.foreign, onDelete: event.target.value },
                  })
                }
              >
                {foreignActions.map((action) => (
                  <option key={action}>{action}</option>
                ))}
              </select>
            </label>
          </div>
        </details>
        <div>
          <h3>SQL preview</h3>
          {commands.length ? (
            <SqlCode
              sql={commands.join(";\n\n") + ";"}
              label="Generated PostgreSQL DDL"
            />
          ) : (
            <pre className="code-block">
              {validation || "No changes to apply."}
            </pre>
          )}
        </div>
        {destructive && (
          <p className="warning-inline">
            Applying this change removes columns or constraints from the
            database.
          </p>
        )}
        {error && (
          <p className="error-inline" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button
            type="button"
            className="button"
            onClick={close}
            disabled={saving}
          >
            Cancel
          </button>
          <button
            className="button primary"
            disabled={saving || !commands.length}
          >
            {saving ? "Applying…" : "Apply SQL"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
