import { useEffect, useRef } from "react";
import * as monaco from "monaco-editor/editor/editor.api.js";
import "monaco-editor/languages/definitions/pgsql/register.js";
import "monaco-editor/editor/contrib/suggest/browser/suggestController.js";
import "monaco-editor/editor/contrib/find/browser/findController.js";
import "monaco-editor/editor/contrib/bracketMatching/browser/bracketMatching.js";
import "monaco-editor/editor/contrib/toggleTabFocusMode/browser/toggleTabFocusMode.js";
import EditorWorker from "monaco-editor/editor/editor.worker.js?worker";
import type { Catalog } from "../engine/protocol";
import { ident, qualified } from "../lib/sql";
import type { Tab } from "../storage/local";

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
monaco.editor.defineTheme("lab-light", {
  base: "vs",
  inherit: true,
  rules: [
    { token: "comment", foreground: "417160", fontStyle: "italic" },
    { token: "keyword", foreground: "234fc8" },
    { token: "number", foreground: "a44312" },
    { token: "string.sql", foreground: "04735f" },
    { token: "operator.sql", foreground: "7347b9" },
    { token: "predefined.sql", foreground: "7438ae" },
    { token: "delimiter", foreground: "40526b" },
  ],
  colors: {
    "editor.background": "#ffffff",
    "editor.foreground": "#192c48",
    "editorLineNumber.foreground": "#63738c",
    "editorLineNumber.activeForeground": "#244bb7",
    "editor.lineHighlightBackground": "#f4f7fe",
    "editor.selectionBackground": "#dbe7ff",
    "editorCursor.foreground": "#2c58da",
    "editorIndentGuide.background1": "#e2e8f3",
  },
});
monaco.editor.defineTheme("lab-dark", {
  base: "vs-dark",
  inherit: true,
  rules: [
    { token: "comment", foreground: "87bba6", fontStyle: "italic" },
    { token: "keyword", foreground: "8fbaff" },
    { token: "number", foreground: "ffb178" },
    { token: "string.sql", foreground: "75dac6" },
    { token: "operator.sql", foreground: "dbb6ff" },
    { token: "predefined.sql", foreground: "d2abff" },
    { token: "delimiter", foreground: "c6cfec" },
  ],
  colors: {
    "editor.background": "#131d2e",
    "editor.foreground": "#e4ecfb",
    "editor.lineHighlightBackground": "#1b2a42",
    "editorLineNumber.foreground": "#93a5bf",
    "editorCursor.foreground": "#93b4ff",
    "editor.selectionBackground": "#304f7b",
  },
});

export type EditorCommands = {
  selected: () => string;
  replace: (text: string) => void;
  focus: () => void;
};

const keywords = [
  "SELECT",
  "FROM",
  "WHERE",
  "ORDER BY",
  "GROUP BY",
  "HAVING",
  "LIMIT",
  "INNER JOIN",
  "LEFT JOIN",
  "CREATE TABLE",
  "ALTER TABLE",
  "INSERT INTO",
  "UPDATE",
  "DELETE FROM",
  "RETURNING",
  "DISTINCT",
  "WITH",
  "BEGIN",
  "COMMIT",
  "ROLLBACK",
  "EXPLAIN",
];

type Props = {
  tabs: Tab[];
  active: string;
  catalog: Catalog;
  theme: "light" | "dark";
  commands: { current: EditorCommands | null };
  onChange: (id: string, value: string) => void;
  onRun: () => void;
  workspaceId?: string;
  readOnly: boolean;
};

export default function SqlEditor({
  tabs,
  active,
  catalog,
  theme,
  commands,
  onChange,
  onRun,
  workspaceId,
  readOnly,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<monaco.editor.IStandaloneCodeEditor>(null);
  const models = useRef(new Map<string, monaco.editor.ITextModel>());
  const views = useRef(new Map<string, monaco.editor.ICodeEditorViewState>());
  const callbacks = useRef({ onChange, onRun, catalog });
  useEffect(() => {
    callbacks.current = { onChange, onRun, catalog };
  }, [onChange, onRun, catalog]);

  useEffect(() => {
    if (!host.current) return;
    void document.fonts
      .load('14px "JetBrains Mono Variable"')
      .then(() => monaco.editor.remeasureFonts())
      .catch(() => undefined);
    const narrow = window.matchMedia("(max-width: 760px)");
    const editorSpacing = () =>
      narrow.matches
        ? {
            fontSize: 13,
            lineHeight: 22,
            lineNumbersMinChars: 3,
            lineDecorationsWidth: 10,
          }
        : {
            fontSize: 14,
            lineHeight: 24,
            lineNumbersMinChars: 4,
            lineDecorationsWidth: 16,
          };
    const instance = monaco.editor.create(host.current, {
      model: null,
      automaticLayout: true,
      ariaLabel: "SQL editor",
      accessibilitySupport: "auto",
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      glyphMargin: false,
      folding: false,
      ...editorSpacing(),
      renderLineHighlightOnlyWhenFocus: true,
      scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
      fontFamily:
        "'JetBrains Mono Variable', 'Consolas', 'Courier New', monospace",
      padding: { top: 12, bottom: 10 },
      wordWrap: "on",
      editContext: false,
      tabSize: 4,
      renderLineHighlight: "line",
      overviewRulerLanes: 0,
      fixedOverflowWidgets: true,
    });
    const resize = () => instance.updateOptions(editorSpacing());
    narrow.addEventListener("change", resize);
    editor.current = instance;
    instance.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () =>
      callbacks.current.onRun(),
    );
    const changes = instance.onDidChangeModelContent(() => {
      const model = instance.getModel();
      if (model)
        callbacks.current.onChange(model.uri.path.slice(1), model.getValue());
    });
    const completions = monaco.languages.registerCompletionItemProvider(
      "pgsql",
      {
        provideCompletionItems(model, position) {
          if (model !== instance.getModel()) return { suggestions: [] };
          const word = model.getWordUntilPosition(position);
          const range = new monaco.Range(
            position.lineNumber,
            word.startColumn,
            position.lineNumber,
            word.endColumn,
          );
          const { relations } = callbacks.current.catalog;
          const fieldNames = [
            ...new Set(
              relations.flatMap((relation) =>
                relation.columns.map((column) => column.name),
              ),
            ),
          ];
          const columnText = (column: string) =>
            /^[a-z_][a-z_0-9]*$/.test(column) ? column : ident(column);
          return {
            suggestions: [
              ...keywords.map((label) => ({
                label,
                kind: monaco.languages.CompletionItemKind.Keyword,
                insertText: label,
                range,
              })),
              ...relations.map(({ name, schema }) => ({
                label: `${schema}.${name}`,
                kind: monaco.languages.CompletionItemKind.Struct,
                insertText: qualified(schema, name),
                range,
              })),
              ...fieldNames.map((label) => ({
                label,
                kind: monaco.languages.CompletionItemKind.Field,
                insertText: columnText(label),
                range,
              })),
            ],
          };
        },
      },
    );
    commands.current = {
      selected() {
        const selection = instance.getSelection();
        return selection
          ? (instance.getModel()?.getValueInRange(selection) ?? "")
          : "";
      },
      replace(text) {
        const model = instance.getModel();
        if (!model) return;
        instance.pushUndoStop();
        instance.executeEdits("workbench", [
          { range: model.getFullModelRange(), text },
        ]);
        instance.pushUndoStop();
      },
      focus() {
        instance.focus();
      },
    };
    const currentModels = models.current;
    const currentViews = views.current;
    return () => {
      commands.current = null;
      narrow.removeEventListener("change", resize);
      changes.dispose();
      completions.dispose();
      instance.dispose();
      for (const model of currentModels.values()) model.dispose();
      currentModels.clear();
      currentViews.clear();
      editor.current = null;
    };
  }, [commands, workspaceId]);

  useEffect(() => {
    monaco.editor.setTheme(`lab-${theme}`);
    editor.current?.updateOptions({ readOnly });
  }, [theme, readOnly, workspaceId]);

  useEffect(() => {
    const instance = editor.current;
    if (!instance) return;
    const previous = instance.getModel();
    if (previous && previous.uri.path.slice(1) !== active) {
      const view = instance.saveViewState();
      if (view) views.current.set(previous.uri.path.slice(1), view);
    }
    const target = tabs.find((entry) => entry.id === active);
    if (target) {
      let model = models.current.get(active);
      if (!model) {
        model = monaco.editor.createModel(
          target.text,
          "pgsql",
          monaco.Uri.from({ scheme: "workbench", path: "/" + target.id }),
        );
        models.current.set(active, model);
      }
      if (instance.getModel() !== model) {
        instance.setModel(model);
        const view = views.current.get(active);
        if (view) instance.restoreViewState(view);
      }
    }
    for (const [id, model] of models.current) {
      if (tabs.some((entry) => entry.id === id)) continue;
      model.dispose();
      models.current.delete(id);
      views.current.delete(id);
    }
  }, [active, tabs, workspaceId]);

  return <div className="sql-editor" data-testid="sql-editor" ref={host} />;
}
