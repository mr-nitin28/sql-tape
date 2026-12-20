import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Database, Layers } from "lucide-react";
import { datasetOptions, datasets } from "../datasets/manifests";
import type { DatasetId } from "../datasets/manifests";
import type { Workspace } from "../storage/local";

type Props = {
  workspaces: Workspace[];
  active?: Workspace;
  disabled: boolean;
  onSelectWorkspace: (id: string) => void;
  onSelectDataset: (dataset: DatasetId) => void;
};

export function WorkspaceMenu({
  workspaces,
  active,
  disabled,
  onSelectWorkspace,
  onSelectDataset,
}: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const otherWorkspaces = workspaces.filter((item) => item.id !== active?.id);
  const usedDatasets = new Set(workspaces.map((item) => item.dataset));
  const availableDatasets = datasets.filter(
    (entry) => !usedDatasets.has(entry.id),
  );

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !root.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  return (
    <div className="workspace-picker" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="workspace-trigger"
        aria-label={
          active ? `Active workspace: ${active.title}` : "Active workspace"
        }
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        data-workspace-id={active?.id ?? ""}
        title={active?.title ?? "Switch workspace or start from a dataset"}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
      >
        <Database className="workspace-trigger-icon" aria-hidden="true" />
        <span className="workspace-trigger-label">
          {active?.title ?? "Select workspace"}
        </span>
        <ChevronDown className="picker-chevron" aria-hidden="true" />
      </button>
      {open && (
        <div
          id={menuId}
          className="workspace-popover"
          role="menu"
          aria-label="Workspaces and datasets"
        >
          {otherWorkspaces.length > 0 && (
            <>
              <div className="workspace-group-label" role="presentation">
                Switch workspace
              </div>
              <div className="workspace-group" role="presentation">
                {otherWorkspaces.map((item) => {
                  const source = datasetOptions.find(
                    (entry) => entry.id === item.dataset,
                  );
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      data-workspace-id={item.id}
                      className="workspace-option"
                      onClick={() => {
                        setOpen(false);
                        onSelectWorkspace(item.id);
                      }}
                    >
                      <span
                        className="workspace-option-check"
                        aria-hidden="true"
                      >
                        <Database />
                      </span>
                      <span className="workspace-option-title">
                        {item.title}
                      </span>
                      {source && (
                        <span className="workspace-option-meta">
                          {source.id === "empty" ? "Empty" : source.title}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {otherWorkspaces.length > 0 && availableDatasets.length > 0 && (
            <div className="workspace-divider" role="separator" />
          )}
          {availableDatasets.length > 0 && (
            <>
              <div className="workspace-group-label" role="presentation">
                Built-in datasets
              </div>
              <div className="workspace-group" role="presentation">
                {availableDatasets.map((entry) => {
                  const tables = Object.keys(entry.counts).length;
                  const rows = Object.values(entry.counts).reduce<number>(
                    (sum, count) => sum + count,
                    0,
                  );
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      role="menuitem"
                      data-dataset-id={entry.id}
                      className="workspace-option dataset-option"
                      onClick={() => {
                        setOpen(false);
                        onSelectDataset(entry.id);
                      }}
                    >
                      <span
                        className="workspace-option-check"
                        aria-hidden="true"
                      >
                        <Layers />
                      </span>
                      <span className="workspace-option-title">
                        {entry.title}
                      </span>
                      <span className="workspace-option-meta">
                        {tables}t · {rows.toLocaleString()}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {otherWorkspaces.length === 0 && availableDatasets.length === 0 && (
            <p className="workspace-empty">
              Use New workspace to create another database.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
