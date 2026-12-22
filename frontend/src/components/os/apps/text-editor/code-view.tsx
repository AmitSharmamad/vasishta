"use client";

// A text file the way an editor shows it: CodeMirror 6, read-only — line
// numbers, folding, ⌘F search, bracket matching — the language picked from
// the file's name (loaded on demand from @codemirror/language-data, so only
// the grammar a file needs is fetched) and inked in the app's own pigments.
// JSON is pretty-printed first (a minified API body becomes a foldable
// document) and can flip to the transcript's JSON tree. Client-only: imported
// through next/dynamic with ssr:false from file-viewer.tsx.
import { useEffect, useMemo, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { createTheme } from "@uiw/codemirror-themes";
import { LanguageDescription } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { tags as t } from "@lezer/highlight";
import { JsonTree, parseJson } from "@/components/chat/code";
import { Segments } from "@/components/chat/request";

// The theme reads the app's tokens, so the editor sits on the card like any
// other surface and its inks are the highlighted-code inks used in chat.
const theme = createTheme({
  theme: "dark",
  settings: {
    background: "var(--card)",
    foreground: "var(--color-ink)",
    caret: "var(--primary)",
    selection: "color-mix(in oklab, var(--primary) 24%, transparent)",
    selectionMatch: "color-mix(in oklab, var(--primary) 14%, transparent)",
    lineHighlight: "transparent",
    gutterBackground: "var(--card)",
    gutterForeground: "var(--color-faint)",
    gutterBorder: "transparent",
    fontFamily: "var(--font-mono)",
  },
  styles: [
    { tag: [t.keyword, t.operatorKeyword, t.modifier, t.bool, t.null, t.atom], color: "var(--color-murrey)" },
    { tag: [t.string, t.special(t.string), t.regexp], color: "var(--color-moss)" },
    { tag: [t.number, t.integer, t.float], color: "var(--color-ochre)" },
    { tag: [t.propertyName, t.attributeName, t.typeName, t.className, t.labelName], color: "var(--color-verdigris)" },
    { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "var(--color-verdigris)" },
    { tag: [t.comment, t.lineComment, t.blockComment, t.meta], color: "var(--color-faint)", fontStyle: "italic" },
    { tag: [t.tagName, t.heading], color: "var(--color-ink)" },
    { tag: [t.punctuation, t.bracket, t.separator], color: "var(--color-dim)" },
  ],
});

/** The editor's own chrome, aligned to the app's type: 13px mono, airy lines. */
const chrome = EditorView.theme({
  "&": { fontSize: "0.8125rem", height: "100%" },
  ".cm-scroller": { lineHeight: "1.5rem", fontFamily: "var(--font-mono)" },
  ".cm-gutters": { paddingRight: "0.25rem" },
  ".cm-foldPlaceholder": { background: "var(--secondary)", border: "none", color: "var(--color-dim)" },
  "&.cm-focused": { outline: "none" },
});

/** The name the language is matched on: the file's own, or one implied by its
 *  content type when the name carries no extension (a staged `…/80d18f` body). */
function nameFor(filename: string, contentType: string): string {
  if (/\.[a-z0-9]+$/i.test(filename)) return filename;
  const type = contentType.toLowerCase();
  if (type.includes("json")) return `${filename}.json`;
  if (type.includes("xml")) return `${filename}.xml`;
  if (type.includes("yaml")) return `${filename}.yaml`;
  if (type.includes("html")) return `${filename}.html`;
  return filename;
}

export function CodeView({ text, filename, contentType }: { text: string; filename: string; contentType: string }) {
  const name = nameFor(filename, contentType);
  const isJson = /\.json$/i.test(name);
  const json = useMemo(() => (isJson ? parseJson(text) : undefined), [isJson, text]);
  // Minified JSON, re-indented, so folding has structure to fold.
  const shown = useMemo(() => (json !== undefined ? JSON.stringify(json, null, 2) : text), [json, text]);
  const [language, setLanguage] = useState<Extension | null>(null);
  const [view, setView] = useState<"code" | "tree">("code");

  useEffect(() => {
    let cancelled = false;
    const description = LanguageDescription.matchFilename(languages, name);
    description
      ?.load()
      .then((support) => {
        if (!cancelled) setLanguage(support);
      })
      .catch(() => {
        /* no grammar — the text still reads, uncoloured */
      });
    return () => {
      cancelled = true;
    };
  }, [name]);

  const extensions = useMemo(
    // The text takes the focus, though it cannot be edited: its search and arrow keys work only there.
    () => [chrome, EditorView.lineWrapping, EditorView.contentAttributes.of({ tabindex: "0", "aria-label": name }), ...(language ? [language] : [])],
    [language, name],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {json !== undefined && json !== null && typeof json === "object" ? (
        <div className="shrink-0 border-b border-border px-3 py-2">
          <Segments
            value={view}
            onChange={(v) => setView(v as "code" | "tree")}
            options={[
              { value: "code", label: "Code" },
              { value: "tree", label: "Tree" },
            ]}
          />
        </div>
      ) : null}
      {view === "tree" && json !== undefined && json !== null && typeof json === "object" ? (
        <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
          <JsonTree value={json} />
        </div>
      ) : (
        <CodeMirror
          value={shown}
          theme={theme}
          extensions={extensions}
          editable={false}
          readOnly
          height="100%"
          className="min-h-0 flex-1 overflow-hidden"
          basicSetup={{
            lineNumbers: true,
            foldGutter: true,
            highlightActiveLine: false,
            highlightActiveLineGutter: false,
            autocompletion: false,
            searchKeymap: true,
            bracketMatching: true,
          }}
        />
      )}
    </div>
  );
}
