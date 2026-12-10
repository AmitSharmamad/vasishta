// A link as a chip: the host and a short path in a pill, the full address on
// hover. One face for the composer (CodeMirror draws it from CHIP_CLASS and
// chipLabel) and for a sent message (LinkChip), so a pasted link reads the
// same before and after it is sent. A right click opens it, or copies it as
// it is or as a Markdown link.
import { Menu, copyItem } from "@/components/app/menu";
import { Icons } from "@/lib/icons";

/** The pill's classes, shared with the composer's CodeMirror widget. */
export const CHIP_CLASS =
  "inline-flex max-w-72 items-center gap-1 rounded-full border border-border bg-card px-2 align-baseline font-mono text-xs leading-5 text-foreground no-underline";

/** `https://docs.github.com/en/rest/repos` → `docs.github.com/en/rest/…`. */
export function chipLabel(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (!parts.length) return host;
    const path = parts.slice(0, 2).join("/");
    return `${host}/${path}${parts.length > 2 ? "/…" : ""}`;
  } catch {
    return url;
  }
}

export function LinkChip({ href }: { href: string }) {
  return (
    <Menu
      label="Link"
      items={[
        // A click already opens a new tab, so the bold Open is that tab.
        { label: "Open", primary: true, onSelect: () => void window.open(href, "_blank", "noreferrer") },
        "rule",
        copyItem("Copy link", href),
        copyItem("Copy as Markdown", `[${chipLabel(href)}](${href})`, "link"),
      ]}
    >
      <a href={href} target="_blank" rel="noreferrer" title={href} className={`${CHIP_CLASS} hover:border-foreground/30`}>
        <Icons.External aria-hidden className="size-3 shrink-0 text-faint" />
        <span className="truncate">{chipLabel(href)}</span>
      </a>
    </Menu>
  );
}
