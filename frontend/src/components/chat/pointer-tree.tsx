"use client";

// The pointer DAG: a chat's steps drawn as the trajectory they made. Each turn
// is a section opening at what started it (your message, or an event); every
// step sits one row below the deepest step it depends on (lib/pointer-tree.ts),
// under its parents, with a tie to each, so a step that rests on two earlier
// ones is drawn from both. Documents and memories are not steps: they ride the
// step as tags, with what went wrong said in words. A tie is quiet when it
// holds and red when the judge said no. The whole chat is laid out as one graph
// in levels (ELK), so a tie to an earlier turn runs down between the nodes of
// the levels it crosses, never around the outside. A turn's chip lights it and
// everything tied to it, in earlier turns or later ones. A switch on the bar
// draws the same graph left to right, each turn's header over its own columns.
//
// It is drawn on a canvas (React Flow) you pan and zoom, with a minimap and the
// zoom controls: our own nodes and ties, ELK's positions and routes. It opens
// readable from the top; a pick or a lit turn glides the camera to fit it.
//
// Picking an item opens the stage on the right, full height like the chat's:
// the item as the chat draws it (a step's own row and card, your message, the
// answer), its line back to you, what it rests on with the judge's word, what
// rides with it, and what depends on it. ↑ ↓ walk the DAG (← → when it runs left
// to right); Esc closes.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import ELK, { type ElkNode } from "elkjs/lib/elk.bundled.js";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useStore,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { toast } from "sonner";
import { Icons } from "@/lib/icons";
import type { Entry } from "@/lib/chat-stream";
import { lineOf, pathBack, readTree, turnLine, type PointerTree, type Tag, type TreeNode } from "@/lib/pointer-tree";
import { setPref, usePrefs, type Prefs } from "@/lib/prefs";
import { citedAt, citedIn, type Cited } from "@/lib/judge";
import { Layer } from "@/lib/layer";
import { cn } from "@/lib/utils";
import { JudgeRings } from "./judge";
import { Button } from "@/components/ui/button";
import { CountBadge } from "@/components/app/count-badge";
import { Prose } from "@/components/vasishta/markdown";
import { PointerProvider } from "./pointers";
import { Step } from "./steps";
import { ToolGlyph } from "./tool-icons";
import { UserMessage } from "./message";

const R = 18;
const HEAD = 52;
/** One node's width: its words sit centred under it in this much room. */
const SLOT = 196;

type Filter = "failed" | "weak" | null;
type Point = { x: number; y: number };
type Placed = Point & { foot: number };
type Direction = Prefs["thoughtsDirection"];
/** Where everything sits: each node by its centre, each turn's header by its corner and width, each tie as the points it passes. */
type Laid = { direction: Direction; pos: Map<string, Placed>; heads: Map<number, Point & { width: number }>; seq: string[]; routes: Map<string, Point[]>; height: number };

const elk = new ELK();
const EMPTY: Laid = { direction: "down", pos: new Map(), heads: new Map(), seq: [], routes: new Map(), height: 0 };
const tieId = (from: string, to: string) => `${to}>${from}`;

/** How far under a node's centre its words end: the title, its meta line, its tags. */
function footOf(n: TreeNode, folded: boolean) {
  const meta = folded || n.kind === "step" || !!n.pointer;
  return R + 22 + (meta ? 16 : 0) + (n.tags.length && !folded ? 16 : 0);
}

/** The whole chat laid out as one graph in levels (ELK's layered layout): the
 *  turns in order, each node over what rests on it, and a tie that skips
 *  levels routed through a gap each level leaves between its nodes, never
 *  around the outside. Then each turn moves down to make room for its header;
 *  left to right, the headers share one row over the whole graph. */
async function layout(tree: PointerTree, folded: Set<number>, direction: Direction): Promise<Laid> {
  const right = direction === "right";
  const shown = tree.nodes.filter((n) => !folded.has(n.turn) || n.kind === "user");
  const here = new Set(shown.map((n) => n.id));
  /** Each tie drawn, by its id: what it rests on, and the node resting on it. */
  const ends = new Map(shown.flatMap((n) => (tree.drawn.get(n.id) ?? []).filter((t) => here.has(t.to)).map((t) => [tieId(n.id, t.to), [t.to, n.id] as const])));
  const input: ElkNode = {
    id: "run",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": right ? "RIGHT" : "DOWN",
      "elk.partitioning.activate": "true",
      "elk.edgeRouting": "POLYLINE",
      // One graph, never packed side by side, and every node as high as its ties let it sit.
      "elk.separateConnectedComponents": "false",
      "elk.layered.layering.strategy": "LONGEST_PATH_SOURCE",
      "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
      "elk.layered.nodePlacement.bk.fixedAlignment": "BALANCED",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.spacing.nodeNode": "16",
      "elk.spacing.edgeNode": "18",
      "elk.spacing.edgeEdge": "12",
      "elk.layered.spacing.nodeNodeBetweenLayers": "34",
      "elk.layered.spacing.edgeNodeBetweenLayers": "14",
    },
    children: shown.map((n) => ({
      id: n.id,
      width: SLOT,
      height: R + footOf(n, folded.has(n.turn)) + 6,
      layoutOptions: { "elk.partitioning.partition": String(tree.turns.indexOf(n.turn)), ...(right && { "elk.portConstraints": "FIXED_POS" }) },
      // Left to right, a tie meets its node level with the circle, above the words.
      ...(right && {
        ports: [
          { id: `${n.id}:in`, x: 0, y: R, layoutOptions: { "elk.port.side": "WEST" } },
          { id: `${n.id}:out`, x: SLOT, y: R, layoutOptions: { "elk.port.side": "EAST" } },
        ],
      }),
    })),
    edges: [...ends].map(([id, [to, from]]) => ({ id, sources: [right ? `${to}:out` : to], targets: [right ? `${from}:in` : from] })),
  };
  const graph = await elk.layout(input);

  // Each turn, from the top, moves down by the headers above it and its own.
  const tops = tree.turns.map((t) => Math.min(...(graph.children ?? []).filter((c) => tree.byId.get(c.id)?.turn === t).map((c) => c.y ?? 0)));
  const shift = (y: number) => {
    if (right) return HEAD + 20;
    let k = 0;
    for (let i = 0; i < tops.length; i++) if (tops[i]! <= y + 1) k = i;
    return (k + 1) * HEAD + 20;
  };
  const pos = new Map<string, Placed>();
  for (const c of graph.children ?? []) {
    const n = tree.byId.get(c.id)!;
    pos.set(c.id, { x: (c.x ?? 0) + SLOT / 2, y: (c.y ?? 0) + R + shift(c.y ?? 0), foot: footOf(n, folded.has(n.turn)) });
  }
  const heads = new Map(
    tree.turns.map((t, i) => {
      if (!right) return [t, { x: -24, y: tops[i]! + shift(tops[i]!) - HEAD, width: (graph.width ?? 0) + 48 }];
      const xs = shown.filter((n) => n.turn === t).map((n) => pos.get(n.id)!.x);
      const left = Math.min(...xs) - SLOT / 2;
      return [t, { x: left, y: 0, width: Math.max(...xs) + SLOT / 2 - left }];
    }),
  );
  // A tie as ELK routed it: out of the foot of its node, down through the gaps, into the next node's top.
  const routes = new Map<string, Point[]>();
  for (const e of graph.edges ?? []) {
    const section = e.sections?.[0];
    if (!section) continue;
    const moved = (p: Point) => ({ x: p.x, y: p.y + shift(p.y) });
    const points = [section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map(moved);
    if (right) {
      // ELK stops at the edge of the words' room; the tie goes on, level, to the circle.
      const [to, from] = ends.get(e.id)!;
      const a = pos.get(to)!;
      const b = pos.get(from)!;
      points.unshift({ x: a.x + R, y: a.y });
      points.push({ x: b.x - R, y: b.y });
    }
    routes.set(e.id, points);
  }
  const seq = [...pos.entries()].sort(([, a], [, b]) => (right ? a.x - b.x || a.y - b.y : a.y - b.y || a.x - b.x)).map(([id]) => id);
  const bottom = Math.max(0, ...[...pos.values()].map((p) => p.y + p.foot));
  return { direction, pos, heads, seq, routes, height: bottom + 48 };
}

/** A route as one smooth line: each leg leaves and arrives along the direction, so a long tie runs straight through its gap. */
function smooth(points: Point[], direction: Direction) {
  let d = `M ${points[0]!.x} ${points[0]!.y}`;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    d += direction === "right" ? ` C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x} ${b.y}` : ` C ${a.x} ${my}, ${b.x} ${my}, ${b.x} ${b.y}`;
  }
  return d;
}

type RunData = { node: TreeNode; me: boolean; dim: boolean; folded: number; delay: number };
type TurnData = { turn: number; steps: number; failed: number; open: boolean; width: number; onToggle: () => void };
type RouteData = { points: Point[]; direction: Direction; strong: boolean; className: string };

/** One node on the canvas: its circle and glyph on top, its words centred under it. */
function RunNode({ data }: NodeProps<Node<RunData>>) {
  const { node: n, me, dim, folded } = data;
  const ring =
    n.kind === "user"
      ? isEvent(n) ? "bg-paused border-paused" : "bg-foreground border-foreground"
      : n.kind === "answer"
        ? "bg-success border-success"
        : n.failed || n.tags.some((t) => t.kind === "fault") ? "bg-background border-danger" : "bg-background border-line";
  const glyph = n.kind === "user" || n.kind === "answer" ? "text-background" : n.failed ? "text-danger" : "text-foreground";
  return (
    <div className="rise group/node flex cursor-pointer flex-col items-center gap-1 text-center" style={{ width: SLOT, animationDelay: `${data.delay}ms` }}>
      <Handle type="target" position={Position.Top} className="pointer-events-none! opacity-0!" />
      <span
        className={cn(
          "grid place-items-center rounded-full border-[1.5px] transition-[colors,box-shadow] [&_svg]:size-3.5",
          ring,
          dim && (n.kind === "step" ? "border-foreground/15" : "opacity-35"),
          me ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : "group-hover/node:ring-1 group-hover/node:ring-foreground/30",
        )}
        style={{ width: R * 2, height: R * 2 }}
      >
        <span className={cn("flex size-4 items-center justify-center", dim ? "text-line" : glyph)}>
          <NodeGlyph node={n} />
        </span>
      </span>
      <span className={cn("mt-2 w-full truncate px-3 text-ui font-medium", dim ? "text-faint" : "text-foreground")}>{n.title.split("\n")[0]}</span>
      {folded ? (
        <span className="text-xs text-faint">{folded} items folded</span>
      ) : n.kind === "step" ? (
        <span className={cn("w-full truncate px-3 text-xs", dim ? "text-faint" : "text-muted-foreground")}>
          Step {n.step!.n} · <span className={cn(n.failed && !dim && "text-danger")}>{n.step!.outcome}</span>
        </span>
      ) : n.pointer ? (
        <span className="font-mono text-xs text-faint">{isEvent(n) ? "an event, not your words" : n.pointer}</span>
      ) : null}
      {n.tags.length && !folded ? (
        <span className="w-full truncate px-3 text-xs">
          {n.tags.slice(0, 2).map((t, k) => (
            <span key={k} className={dim ? "text-faint" : TAG_INK[t.kind]}>
              {k ? " · " : ""}
              {t.text}
            </span>
          ))}
          {n.tags.length > 2 ? <span className="text-faint"> +{n.tags.length - 2}</span> : null}
        </span>
      ) : null}
      <Handle type="source" position={Position.Bottom} className="pointer-events-none! opacity-0!" />
    </div>
  );
}

/** A turn's header across the canvas: a click folds the turn to its message, or opens it. */
function TurnNode({ data }: NodeProps<Node<TurnData>>) {
  return (
    <Button
      variant="ghost"
      onClick={data.onToggle}
      aria-expanded={data.open}
      className="nodrag h-9 justify-start gap-2 rounded-lg px-2 text-ui font-normal hover:bg-wash"
      style={{ width: data.width }}
    >
      <Icons.Disclose className={cn("size-3.5 text-muted-foreground transition-transform", data.open && "rotate-180")} aria-hidden />
      <span className="font-semibold text-foreground">Turn {data.turn}</span>
      <span className="text-xs text-muted-foreground">
        {data.steps} step{data.steps === 1 ? "" : "s"}
        {data.failed ? <span className="text-danger"> · {data.failed} failed</span> : null}
        {data.open ? "" : " · folded"}
      </span>
    </Button>
  );
}

/** A tie drawn along the points ELK routed it through. */
function RouteEdge({ data }: EdgeProps<Edge<RouteData>>) {
  if (!data) return null;
  return <path d={smooth(data.points, data.direction)} className={data.className} strokeWidth={data.strong ? 2 : 1.5} />;
}

const NODE_TYPES = { run: RunNode, turn: TurnNode };
const EDGE_TYPES = { route: RouteEdge };

/** The smallest zoom the canvas opens at: the words still read. */
const READABLE = 0.75;

/** The canvas's own parts drawn in the app's tokens, both modes. */
const CANVAS_INK = {
  "--xy-background-color": "transparent",
  "--xy-background-pattern-dots-color": "var(--border)",
  "--xy-minimap-background-color": "var(--card)",
  "--xy-controls-button-background-color": "var(--card)",
  "--xy-controls-button-background-color-hover": "var(--wash)",
  "--xy-controls-button-color": "var(--foreground)",
  "--xy-controls-button-color-hover": "var(--foreground)",
  "--xy-controls-button-border-color": "var(--border)",
  "--xy-controls-box-shadow": "none",
  "--xy-attribution-background-color": "transparent",
} as CSSProperties;

/** The run on a canvas you pan and zoom. It opens fitted to the width and
 *  readable, top first; picking a node or lighting a turn glides the camera to
 *  fit what is lit. Scrolling pans, pinching or the controls zoom. */
function Canvas({
  nodes,
  edges,
  focus,
  direction,
  ready,
  onPick,
  onHover,
}: {
  nodes: Node[];
  edges: Edge[];
  focus: Set<string> | null;
  direction: Direction;
  ready: boolean;
  onPick: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  const flow = useReactFlow();
  const [w, h] = useStore((st) => [st.width, st.height]);
  /** Whether the first sight has been set: once, so the user's own pan and zoom are kept after. */
  const placed = useRef(false);

  // First sight: the whole run when it fits at a readable size; otherwise its first turn, centred,
  // or from its start when it runs left to right past the canvas's edge.
  useEffect(() => {
    if (!ready || placed.current || !w || !h) return;
    const runs = nodes.filter((n) => n.type === "run");
    if (!runs.length) return;
    const all = flow.getNodesBounds(runs);
    const whole = Math.min((w - 48) / all.width, (h - 48) / all.height) >= READABLE;
    const turnOf = (n: Node) => (n.data as RunData).node.turn;
    const first = runs.filter((n) => turnOf(n) === turnOf(runs[0]!));
    const opening = flow.getNodesBounds(first);
    if (direction === "right" && !whole && opening.width * READABLE > w - 48) {
      void flow.setViewport({ x: 24 - opening.x * READABLE, y: h / 2 - (opening.y + opening.height / 2) * READABLE, zoom: READABLE });
    } else void flow.fitView({ nodes: (whole ? runs : first).map((n) => ({ id: n.id })), padding: 0.12, maxZoom: 1, minZoom: READABLE });
    placed.current = true;
  }, [ready, w, h, nodes, direction, flow]);

  // A pick or a lit turn: fit what it lights, after the stage has made its room.
  const key = focus ? [...focus].sort().join(",") : "";
  useEffect(() => {
    if (!key) return;
    const timer = setTimeout(() => void flow.fitView({ nodes: key.split(",").map((id) => ({ id })), duration: 450, padding: 0.18, maxZoom: 1 }), 320);
    return () => clearTimeout(timer);
  }, [key, flow]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={NODE_TYPES}
      edgeTypes={EDGE_TYPES}
      onNodeClick={(_, n) => n.type === "run" && onPick(n.id)}
      onNodeMouseEnter={(_, n) => n.type === "run" && onHover(n.id)}
      onNodeMouseLeave={() => onHover(null)}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable={false}
      panOnScroll
      zoomOnScroll={false}
      zoomOnPinch
      minZoom={0.15}
      maxZoom={1.75}
      proOptions={{ hideAttribution: true }}
      style={CANVAS_INK}
    >
      <Background variant={BackgroundVariant.Dots} gap={22} size={1} />
      <Controls showInteractive={false} position="bottom-left" />
      <MiniMap
        pannable
        zoomable
        position="bottom-right"
        // An SVG fill cannot read a CSS variable as an attribute, so the nodes take a class.
        nodeClassName={(n) => (n.type === "turn" ? "fill-transparent" : "fill-muted-foreground")}
        nodeBorderRadius={18}
        maskColor="rgb(0 0 0 / 0.4)"
        style={{ width: 150, height: 100 }}
        className="overflow-hidden rounded-lg! border! border-border!"
      />
    </ReactFlow>
  );
}

const isEvent = (n: TreeNode) => n.kind === "user" && n.entry?.kind === "user" && !!n.entry.source;
const name = (n: TreeNode) => (isEvent(n) ? "Event" : n.kind === "user" ? "You" : n.kind === "step" ? `Step ${n.step!.n}` : "Answer");
const KIND_LABEL: Record<TreeNode["kind"], string> = { user: "Your message", answer: "Answer", step: "Step" };
const TAG_INK: Record<Tag["kind"], string> = { document: "text-info", memory: "text-paused", fault: "text-danger" };

export function PointerTreeView({
  entries,
  chat,
  full,
  onFull,
}: {
  entries: Entry[];
  chat: string;
  /** Over the whole window: the review's header asks for it, Esc or the shrink button gives it back. */
  full: boolean;
  onFull: (full: boolean) => void;
}) {
  const tree = useMemo(() => readTree(entries), [entries]);
  const { thoughtsDirection } = usePrefs();
  const [picked, setPicked] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>(null);
  const [folded, setFolded] = useState<Set<number>>(new Set());
  const [hovered, setHovered] = useState<string | null>(null);
  const shown = useMemo(() => {
    if (!picked) return folded;
    const next = new Set(folded);
    next.delete(tree.byId.get(picked)?.turn ?? -1);
    return next;
  }, [folded, picked, tree]);
  // ELK answers in its own time; until it has, the last layout stands (none on the first draw).
  const [laid, setLaid] = useState<Laid | null>(null);
  useEffect(() => {
    let live = true;
    void layout(tree, shown, thoughtsDirection).then((next) => live && setLaid(next));
    return () => {
      live = false;
    };
  }, [tree, shown, thoughtsDirection]);
  const { direction, pos, heads, seq, routes } = laid ?? EMPTY;
  /** A turn lit from its chip: it and everything tied to it, in earlier turns or later ones. */
  const [turnOn, setTurnOn] = useState<number | null>(null);

  const lens = useMemo(() => {
    if (picked) return lineOf(tree, picked);
    if (turnOn !== null) return turnLine(tree, turnOn);
    if (!filter) return null;
    const on = new Set<string>();
    for (const n of tree.nodes) {
      const hit = filter === "failed" ? n.failed : n.ties.some((t) => t.weak) || n.tags.some((t) => t.weak);
      if (!hit) continue;
      for (const id of pathBack(tree, n.id)) on.add(id);
      for (const t of tree.drawn.get(n.id) ?? []) on.add(t.to);
    }
    return on;
  }, [picked, turnOn, filter, tree]);

  const pick = (id: string | null) => {
    setPicked(id);
    if (id) requestAnimationFrame(() => document.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }));
  };
  const walk = (dir: 1 | -1) => {
    const k = picked ? seq.indexOf(picked) : -1;
    const next = seq[k + dir];
    if (next) pick(next);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (!picked && full && e.key === "Escape") return onFull(false);
      if (!picked) return;
      if (e.key === "Escape") {
        const was = picked;
        setPicked(null);
        requestAnimationFrame(() => document.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(was)}"]`)?.focus({ preventScroll: true }));
      }
      const [back, forward] = direction === "right" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
      if ((e.key === forward || e.key === back) && !(e.target as HTMLElement).closest("input, textarea, [role=tablist]")) {
        e.preventDefault();
        const k = seq.indexOf(picked);
        const next = seq[k + (e.key === forward ? 1 : -1)];
        if (next) pick(next);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const failed = tree.nodes.filter((n) => n.failed).length;
  const weak = tree.nodes.filter((n) => n.ties.some((t) => t.weak) || n.tags.some((t) => t.weak)).length;
  const on = (a: string, b?: string) => !lens || (lens.has(a) && (b === undefined || lens.has(b)));
  const lit = (a: string, b: string) => hovered !== null && (hovered === a || hovered === b);
  const toggleTurn = useCallback(
    (t: number) =>
      setFolded((f) => {
        const next = new Set(f);
        if (next.has(t)) next.delete(t);
        else next.add(t);
        return next;
      }),
    [],
  );

  // ── the canvas: each turn's header, each node, each tie as ELK routed it ──
  // The nodes are made again only when what they show changes, never on a hover:
  // fresh node objects make the canvas measure and draw every node again.
  const flowNodes = useMemo((): Node[] => [
    ...tree.turns.map((t): Node<TurnData> => {
      const steps = tree.nodes.filter((n) => n.turn === t && n.kind === "step");
      const { x, y, width } = heads.get(t) ?? { x: 0, y: 0, width: 0 };
      return {
        id: `turn-${t}`,
        type: "turn",
        position: { x, y },
        draggable: false,
        selectable: false,
        focusable: false,
        data: { turn: t, steps: steps.length, failed: steps.filter((n) => n.failed).length, open: !shown.has(t), width, onToggle: () => toggleTurn(t) },
      };
    }),
    ...tree.nodes.flatMap((n, i): Node<RunData>[] => {
      const p = pos.get(n.id);
      if (!p) return [];
      return [
        {
          id: n.id,
          type: "run",
          position: { x: p.x - SLOT / 2, y: p.y - R },
          draggable: false,
          ariaLabel: n.kind === "step" ? `Step ${n.step!.n}: ${n.title}${n.failed ? ", failed" : ""}` : `${isEvent(n) ? "Event" : KIND_LABEL[n.kind]}: ${n.title}`,
          data: {
            node: n,
            me: picked === n.id,
            dim: !!lens && !lens.has(n.id),
            folded: shown.has(n.turn) && n.kind === "user" ? tree.nodes.filter((m) => m.turn === n.turn && m.kind !== "user").length : 0,
            delay: Math.min(i, 40) * 20,
          },
        },
      ];
    }),
  ], [tree, pos, heads, shown, picked, lens, toggleTurn]);
  const flowEdges: Edge<RouteData>[] = tree.nodes.flatMap((n) =>
    (tree.drawn.get(n.id) ?? []).flatMap((t) => {
      const points = routes.get(tieId(n.id, t.to));
      if (!points || !pos.has(n.id) || !pos.has(t.to)) return [];
      const dim = !!lens && !on(n.id, t.to);
      const strong = (!!lens && !dim) || lit(n.id, t.to);
      return [
        {
          id: tieId(n.id, t.to),
          source: t.to,
          target: n.id,
          type: "route",
          focusable: false,
          selectable: false,
          data: {
            points,
            direction,
            strong,
            className: cn(
              "fill-none transition-[opacity,stroke] duration-200",
              t.word === "retry" ? "stroke-warning [stroke-dasharray:3_4]" : t.word === "placed" ? "stroke-faint [stroke-dasharray:1_4]" : t.weak ? "stroke-danger" : strong ? "stroke-foreground" : "stroke-[#3a3d44]",
              dim && "opacity-10",
              lit(n.id, t.to) && "opacity-100",
            ),
          },
        },
      ];
    }),
  );
  // What the camera brings into view: the picked node's line, or the lit turn and its ties.
  const focus = picked || turnOn !== null ? lens : null;

  const node = picked ? tree.byId.get(picked) ?? null : null;
  const k = picked ? seq.indexOf(picked) : -1;

  const view = (
      <div className={cn("flex flex-col transition-[padding] duration-300", full && "h-full", picked && "lg:pr-[456px]")}>
        <div className="flex flex-wrap items-center gap-2 pb-3">
          {tree.turns.map((t) => (
            <Button
              key={t}
              variant={turnOn === t ? "secondary" : "ghost"}
              size="sm"
              aria-pressed={turnOn === t}
              // Lights the turn and everything tied to it, above or below; again, lets it go.
              onClick={() => {
                setTurnOn(turnOn === t ? null : t);
                setFolded((f) => {
                  const next = new Set(f);
                  next.delete(t);
                  return next;
                });
              }}
            >
              Turn {t}
            </Button>
          ))}
          <span className="mx-1 h-4 w-px bg-border" aria-hidden />
          <Button variant={filter === "failed" ? "secondary" : "ghost"} size="sm" aria-pressed={filter === "failed"} onClick={() => setFilter(filter === "failed" ? null : "failed")}>
            <span className="size-1.5 rounded-full bg-danger" aria-hidden />
            Failed
            <CountBadge value={failed} active={filter === "failed"} />
          </Button>
          <Button variant={filter === "weak" ? "secondary" : "ghost"} size="sm" aria-pressed={filter === "weak"} onClick={() => setFilter(filter === "weak" ? null : "weak")}>
            <span className="size-1.5 rounded-full bg-warning" aria-hidden />
            Weak citations
            <CountBadge value={weak} active={filter === "weak"} />
          </Button>
          <span className="mx-1 h-4 w-px bg-border" aria-hidden />
          <Button
            variant={thoughtsDirection === "right" ? "secondary" : "ghost"}
            size="icon-sm"
            aria-label="Left to right"
            aria-pressed={thoughtsDirection === "right"}
            title={thoughtsDirection === "right" ? "Show top to bottom" : "Show left to right"}
            onClick={() => setPref("thoughtsDirection", thoughtsDirection === "right" ? "down" : "right")}
          >
            <Icons.ArrowRight />
          </Button>
          {full ? (
            <Button variant="ghost" size="icon-sm" aria-label="Exit full screen" title="Exit full screen (Esc)" onClick={() => onFull(false)} className="ml-auto text-muted-foreground">
              <Icons.Shrink />
            </Button>
          ) : null}
        </div>
        <div className={cn("relative min-h-0 overflow-hidden rounded-xl border border-border bg-card/40", full ? "flex-1" : "h-[72vh] min-h-[480px]")}>
          {/* A new direction is a new canvas, so the camera finds its first sight again. */}
          <ReactFlowProvider key={direction}>
            <Canvas nodes={flowNodes} edges={flowEdges} focus={focus} direction={direction} ready={laid !== null} onPick={(id) => pick(picked === id ? null : id)} onHover={setHovered} />
          </ReactFlowProvider>
        </div>
        {/* How to read the ties: a key under the map, as a chart's legend sits, so the bar above holds only what filters it. */}
        <span className="flex flex-wrap gap-x-4 gap-y-1 pt-3 text-xs text-faint" aria-label="How to read the ties">
          <Legend className="border-solid border-line">depends on</Legend>
          <Legend className="border-dashed border-warning">retry</Legend>
          <Legend className="border-solid border-danger">the judge said no</Legend>
        </span>
      </div>
  );

  return (
    <PointerProvider entries={entries}>
      {/* Full screen, the tree leaves the page for the body, as the stage does, and fills the window. */}
      {full && typeof document !== "undefined"
        ? createPortal(<div className="fixed inset-0 z-40 flex flex-col bg-background px-6 py-5">{view}</div>, document.body)
        : view}

      {/* The stage lives on the body: the page's own arrival motion would
          otherwise hold a fixed panel inside it. */}
      {node && typeof document !== "undefined" ? createPortal(
        <aside
          key="stage"
          aria-label={`${KIND_LABEL[node.kind]} on its own`}
          className="stage-in fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-border-muted bg-background sm:w-[440px]"
        >
          <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border-muted pr-2 pl-5">
            <p className="min-w-0 truncate text-ui text-muted-foreground">
              <span className="font-medium text-foreground">{name(node)}</span> · turn {node.turn}
              {node.pointer ? <span className="font-mono text-xs text-faint"> · {node.pointer}</span> : null}
            </p>
            <span className="flex-1" />
            <Button variant="ghost" size="icon-sm" aria-label="Previous item" disabled={k <= 0} onClick={() => walk(-1)} className="text-muted-foreground">
              <Icons.ChevronUp />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Next item" disabled={k < 0 || k >= seq.length - 1} onClick={() => walk(1)} className="text-muted-foreground">
              <Icons.ChevronDown />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={() => pick(null)} className="text-muted-foreground">
              <Icons.Close />
            </Button>
          </div>
          <div key={node.id} className="stage-swap min-h-0 flex-1 overflow-y-auto">
            {/* The stage lies over the page, so what opens from it does too, not over the window behind. */}
            <Layer.Provider value={null}>
              <Isolated tree={tree} node={node} onGo={pick} />
            </Layer.Provider>
          </div>
          <div className="flex shrink-0 gap-2 border-t border-border-muted px-5 py-3">
            {node.pointer ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  navigator.clipboard
                    .writeText(node.pointer!)
                    .then(() => toast("Pointer copied"))
                    .catch(() => toast.error("Couldn't copy — the clipboard was refused"));
                }}
              >
                Copy pointer
              </Button>
            ) : null}
            <Button variant="outline" size="sm" asChild>
              <a href={`/chat/${encodeURIComponent(chat)}`}>Open the chat</a>
            </Button>
          </div>
        </aside>,
        document.body,
      ) : null}
    </PointerProvider>
  );
}

function Legend({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <i className={cn("inline-block w-4 border-t-[1.5px]", className)} aria-hidden />
      {children}
    </span>
  );
}

function NodeGlyph({ node }: { node: TreeNode }) {
  if (isEvent(node)) return <Icons.Webhook aria-hidden />;
  if (node.kind === "user") return <Icons.User aria-hidden />;
  if (node.kind === "answer") return <Icons.Check aria-hidden />;
  return <ToolGlyph name={node.step!.entry.name} />;
}

/** The picked item on its own: as the chat draws it, then its ties. */
function Isolated({ tree, node, onGo }: { tree: PointerTree; node: TreeNode; onGo: (id: string) => void }) {
  const judged = node.step ? citedIn(node.step.entry) : [];
  // What the rings show is not listed again.
  const ties = node.ties.filter((t) => !citedAt(judged, tree.byId.get(t.to)!.pointer ?? ""));
  const tags = judged.length ? [] : node.tags;
  const back = pathBack(tree, node.id);
  const citedBy = tree.nodes.filter((n) => (tree.drawn.get(n.id) ?? []).some((t) => t.to === node.id));
  const Hop = ({ id }: { id: string }) =>
    id === node.id ? (
      <span className="inline-flex h-7 items-center rounded-full bg-foreground px-3 text-xs text-background">{name(tree.byId.get(id)!)}</span>
    ) : (
      <Button variant="secondary" size="sm" className="h-7 rounded-full px-3 text-xs" onClick={() => onGo(id)}>
        {name(tree.byId.get(id)!)}
      </Button>
    );
  return (
    <>
      <div className="px-5 pt-5">
        <h2 className="type-h2 text-balance">{node.title.split(/\r?\n/)[0]}</h2>
      </div>
      <section aria-label="As the chat draws it" className="px-5 py-4">
        {node.kind === "step" && node.step ? (
          <PickedStep entry={node.step.entry} judged={judged} />
        ) : node.kind === "user" ? (
          <UserMessage text={node.title} onOpenFile={() => {}} />
        ) : node.kind === "answer" ? (
          <div className="text-read text-foreground">
            <Prose source={node.title} />
          </div>
        ) : null}
      </section>
      {back.length > 1 ? (
        <section className="border-t border-border-muted px-5 py-4">
          <h3 className="label-sm mb-2">
            Its line back to you · {back.length - 1} hop{back.length > 2 ? "s" : ""}
          </h3>
          <div className="flex flex-wrap items-center gap-1">
            {back.map((id, i) => (
              <span key={id} className="inline-flex items-center gap-1">
                {i ? <Icons.ArrowRight className="size-3 text-faint" aria-hidden /> : null}
                <Hop id={id} />
              </span>
            ))}
          </div>
        </section>
      ) : null}
      {ties.length ? (
        <section className="border-t border-border-muted px-5 py-4">
          <h3 className="label-sm mb-2">What it rests on</h3>
          <ul className="grid gap-1">
            {ties.map((t, i) => {
              const m = tree.byId.get(t.to)!;
              return (
                <li key={i}>
                  <Button variant="ghost" className="-mx-2 grid h-auto w-[calc(100%+1rem)] grid-cols-[minmax(0,1fr)_auto] gap-3 px-2 py-2 font-normal" onClick={() => onGo(m.id)}>
                    <span className="min-w-0 truncate text-left text-ui text-foreground">
                      <span className="mr-2 font-mono text-xs text-faint">{name(m)}</span>
                      {m.title.split(/\r?\n/)[0]}
                    </span>
                    <span className={cn("shrink-0 rounded-full bg-wash px-2 text-xs", t.word === "retry" ? "text-warning" : "text-muted-foreground")}>
                      {t.word}
                    </span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      {tags.length ? (
        <section className="border-t border-border-muted px-5 py-4">
          <h3 className="label-sm mb-2">What rides with it</h3>
          <ul className="grid gap-1">
            {tags.map((t, i) => (
              <li key={i} className={cn("text-ui", t.kind === "document" ? "text-info" : t.kind === "memory" ? "text-paused" : "text-danger")}>
                {t.text}
                {t.pointer ? <span className="ml-2 font-mono text-xs text-faint">{t.pointer}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {citedBy.length ? (
        <section className="border-t border-border-muted px-5 py-4">
          <h3 className="label-sm mb-2">Depended on by {citedBy.length}</h3>
          <div className="flex flex-wrap gap-1">
            {citedBy.map((m) => (
              <Hop key={m.id} id={m.id} />
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}

/** A step in the pane. A judged one shows its rings first, and its card on a press. */
function PickedStep({ entry, judged }: { entry: Extract<Entry, { kind: "tool" }>; judged: Cited[] }) {
  const [open, setOpen] = useState(judged.length === 0);
  if (open) return <Step entry={entry} busy={false} defaultOpen />;
  return (
    <>
      <JudgeRings cited={judged} className="-mx-2" />
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} className="mt-2">
        Call and result
      </Button>
    </>
  );
}
