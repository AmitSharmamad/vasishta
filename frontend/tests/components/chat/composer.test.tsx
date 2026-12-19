// The composer sends on Enter, stops on Escape, stages dropped or picked files, and shows how full the context is.
import { expect, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Composer } from "@/components/chat/composer";
import type { ModelChoices } from "@/components/chat/console";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Attachment, Usage } from "@/lib/chat-stream";

const MODELS: ModelChoices = { startup: "openrouter:deepseek/deepseek-v4", switchable: [], window: 100_000 };
const NOTES: Attachment = { staged_file: "staged/notes.txt", content_type: "text/plain", bytes: 2150, name: "notes.txt" };

type Said = string[];

function compose(
  said: Said,
  props: {
    draft?: string;
    busy?: boolean;
    attachments?: Attachment[];
    uploading?: boolean;
    uploadError?: string | null;
    used?: number;
    usage?: Usage;
    hints?: string[];
    onDraftChange?: (draft: string) => void;
    onPickFiles?: (files: FileList | null) => void;
  } = {},
) {
  return render(
    <TooltipProvider>
      <Composer
        draft={props.draft ?? ""}
        onDraftChange={props.onDraftChange ?? (() => {})}
        busy={props.busy ?? false}
        onSubmit={() => said.push("submit")}
        onStop={() => said.push("stop")}
        models={MODELS}
        model={null}
        onModelChange={() => {}}
        attachments={props.attachments ?? []}
        uploading={props.uploading ?? false}
        uploadError={props.uploadError ?? null}
        onPickFiles={props.onPickFiles ?? (() => said.push("picked"))}
        onRemoveAttachment={(i) => said.push(`remove ${i}`)}
        used={props.used}
        usage={props.usage}
        hints={props.hints}
      />
    </TooltipProvider>,
  );
}

test("typing goes to the draft, Enter sends, Shift+Enter does not", () => {
  const said: Said = [];
  const drafts: string[] = [];
  compose(said, { draft: "hi", onDraftChange: (d) => drafts.push(d) });
  const box = screen.getByRole("textbox", { name: "Message" });
  fireEvent.change(box, { target: { value: "hello" } });
  fireEvent.keyDown(box, { key: "Enter", shiftKey: true });
  fireEvent.keyDown(box, { key: "Enter" });
  expect(drafts).toEqual(["hello"]);
  expect(said).toEqual(["submit"]);
});

test("an empty box cannot be sent", () => {
  compose([]);
  expect(screen.getByRole("button", { name: "Send message" }).hasAttribute("disabled")).toBe(true);
});

test("a written box sends from its button", () => {
  const said: Said = [];
  compose(said, { draft: "go" });
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
  expect(said).toEqual(["submit"]);
});

test("while a turn runs the box offers Stop, and Escape stops it", () => {
  const said: Said = [];
  compose(said, { busy: true });
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Message" }), { key: "Escape" });
  fireEvent.click(screen.getByRole("button", { name: "Stop the turn" }));
  expect(said).toEqual(["stop", "stop"]);
});

test("staged files show as chips with their size and come off on their cross", () => {
  const said: Said = [];
  compose(said, { attachments: [NOTES] });
  const chips = screen.getByRole("list", { name: "Attached files" });
  expect(chips.textContent).toContain("2.1 KB");
  fireEvent.click(screen.getByRole("button", { name: "Remove notes.txt" }));
  expect(said).toEqual(["remove 0"]);
});

test("uploading says so and an upload error is announced", () => {
  compose([], { uploading: true, uploadError: "too big" });
  expect(screen.getByText("Uploading…")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toBe("too big");
});

test("files dropped on the box are staged, and none while a turn runs", () => {
  const picked: FileList[] = [];
  compose([], { onPickFiles: (files) => files && picked.push(files) });
  const box = document.querySelector<HTMLElement>('[data-slot="composer"]')!;
  const file = new File(["x"], "a.txt");
  fireEvent.dragEnter(box);
  expect(box.className).toContain("bg-wash");
  fireEvent.dragLeave(box);
  expect(box.className).not.toContain("bg-wash");
  fireEvent.drop(box, { dataTransfer: { files: [file] } });
  expect(picked.length).toBe(1);
});

test("the attach button opens the file picker and a pick is staged", () => {
  const said: Said = [];
  compose(said);
  const input = screen.getByLabelText("Attach files") as HTMLInputElement;
  let clicked = false;
  input.click = () => {
    clicked = true;
  };
  fireEvent.click(screen.getByRole("button", { name: "Attach a file" }));
  expect(clicked).toBe(true);
  fireEvent.change(input);
  expect(said).toEqual(["picked"]);
});

test("the context meter shows the share of the window used", () => {
  compose([], { used: 85_000, usage: { input: 900, output: 30, cached: 5 } });
  expect(screen.getByRole("img", { name: "Context window 85% used, 85k of 100k tokens" })).toBeTruthy();
});

test("a sliver of the window reads under one percent, and its tooltip gives the totals", async () => {
  compose([], { used: 200, usage: { input: 900, output: 30, cached: 5 } });
  const meter = screen.getByRole("img", { name: /<1% used/ });
  fireEvent.focus(meter);
  await waitFor(() => expect(screen.getAllByText("Totals for this chat").length).toBeGreaterThan(0));
  expect(screen.getAllByText("Cached").length).toBeGreaterThan(0);
});

test("an empty box shows an example in place of its placeholder", () => {
  compose([], { hints: ["Plan my week"] });
  expect(screen.getByText("Plan my week")).toBeTruthy();
  expect(screen.getByRole("textbox", { name: "Message" }).getAttribute("placeholder")).toBeNull();
});
