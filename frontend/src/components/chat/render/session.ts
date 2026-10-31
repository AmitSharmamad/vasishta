"use client";

// What a component knows about where it is drawn: the chat session (for the
// components that read the session's own files), which answer it is in (a
// page-unique id, so a component drawn by two answers acts once per answer),
// whether its answer is arriving right now, and the place — an answer, or
// the side panel. One
// registry draws both places: a file component is a card in an answer and its
// viewer in the panel. Composed provides the answer's values, the panel
// (render/panel.tsx) its own.
import { createContext } from "react";
import type { Element } from "@/lib/viewer";

/** Opens a file in its app's own window — given only on the desktop, which has windows. */
export type OpenWindow = (opened: { session: string; element: Element; label: string; id: string }) => void;
export const RenderWindow = createContext<OpenWindow | null>(null);

export const RenderSession = createContext<string | null>(null);
export const RenderAnswer = createContext<string | null>(null);
export const RenderLive = createContext(false);
export const RenderPlace = createContext<"answer" | "panel">("answer");
