"use client";

// An embed that lives on the stage: a Google Doc, Sheet, Slides, Drive item
// or Calendar, a map, and the players (YouTube, Vimeo, Spotify). One registry
// entry drawn in two places, as the file components are. In an answer it is
// a StageCard that brings the thing onto the stage, by itself once per answer
// that draws it (an answer that has just written to a document draws it
// again, and the open reloads the frame, since Google's preview never syncs),
// by a click after that, so the chat keeps its reading column and the thing
// gets the stage's room. A restored answer opens only into an empty stage:
// reloading the chat never takes the stage from what the user has open. Every
// card lists its thing on the chat's shelf, the stage's tabs. On the stage
// (render/panel.tsx) it is the provider's frame: filling the stage, or a
// player centred at its own shape. On a phone a player stays in the answer,
// where the floating layer keeps it playing; documents still open over the
// chat. Each provider file builds the frame's source from a fixed template
// around the id it read, so a link never becomes an iframe source. Outside a
// session (the styleguide) the frame draws inline.
import { useContext, useEffect, type ComponentType } from "react";
import { openId, shelve, showElement, useViewer, type Element } from "@/lib/viewer";
import { cn } from "@/lib/utils";
import { RenderAnswer, RenderLive, RenderPlace, RenderSession } from "../session";
import { StageCard, useWide } from "../stage-card";
import { Frame } from "./frame";

/** Things already opened in this page, by answer: a component the renderer
 *  remounts while the answer streams opens its thing once, and a stage the
 *  user closed stays closed. */
const opened = new Set<string>();

export function Doc({
  src,
  title,
  allow,
  kind,
  open,
  shape = "fill",
}: {
  src: string;
  title: string;
  allow: string;
  /** What the card says it is: "Google Doc", "YouTube". */
  kind: string;
  /** Kept for the callers; the glyph now comes from the stage's register. */
  icon?: ComponentType<{ className?: string }>;
  /** The element the stage redraws: this entry's type and props. */
  open: Element;
  /** fill: a document or map takes the whole stage. video: a player at 16:9,
   *  centred. A number: a fixed-height player (Spotify's card). */
  shape?: "fill" | "video" | number;
}) {
  const session = useContext(RenderSession);
  const answer = useContext(RenderAnswer);
  const live = useContext(RenderLive);
  const place = useContext(RenderPlace);
  const viewer = useViewer();
  const wide = useWide();
  const player = shape !== "fill";
  // A phone keeps a player in the answer; everything else goes to the stage.
  const staged = wide || !player;
  const key = `${session}:${answer}:${src}`;
  useEffect(() => {
    if (!session || place !== "answer") return;
    shelve({ id: src, session, label: title, view: open.type, file: null, element: open });
  }, [session, place, src, title]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!session || place !== "answer" || !staged || opened.has(key)) return;
    // A restored answer opens only into an empty stage, and never over the
    // conversation on a phone.
    if (!live && (viewer || !wide)) return;
    opened.add(key);
    showElement(session, open, { label: title, id: src });
    // Decided once, as the card mounts: what is live or open later is not
    // this card's to act on.
  }, [session, place, key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!session) return <Frame src={src} title={title} allow={allow} caption={title} height={typeof shape === "number" ? shape : undefined} />;
  if (place === "panel") {
    const frame = (
      <iframe
        src={src}
        title={title}
        className={cn("w-full bg-inset", player ? "h-full" : "min-h-0 flex-1")}
        allow={allow}
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    );
    if (!player) return frame;
    // The mini player is the frame alone; on the stage a player sits centred
    // at its own shape, on the stage's ground.
    if (viewer?.mini) return <div className={shape === "video" ? "aspect-video" : undefined} style={typeof shape === "number" ? { height: shape } : undefined}>{frame}</div>;
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center bg-inset p-6 lg:p-10">
        <div
          className={cn("w-full max-w-5xl overflow-hidden rounded-xl border border-border shadow-raised", shape === "video" && "aspect-video")}
          style={typeof shape === "number" ? { height: shape } : undefined}
        >
          {frame}
        </div>
      </div>
    );
  }
  if (!staged) return <Frame src={src} title={title} allow={allow} caption={title} height={typeof shape === "number" ? shape : undefined} />;
  return (
    <StageCard
      view={open.type}
      title={title}
      kind={kind}
      showing={openId(viewer) === src && !viewer?.mini && viewer?.session === session}
      onOpen={() => showElement(session, open, { label: title, id: src })}
    />
  );
}
