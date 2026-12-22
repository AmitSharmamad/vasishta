"use client";

// The pointer DAG: a chat's steps drawn as the trajectory they made. Each turn
// is a section opening at what started it (your message, or an event); every
// step sits one row below the deepest step it depends on (lib/pointer-tree.ts),
// under its parents, with a tie to each, so a step that rests on two earlier
// ones is drawn from both. Documents and memories are not steps: they ride the
// step as tags, with what went wrong said in words. A tie is quiet when it
// holds and red when the judge said no. The whole chat is laid out as one graph
// in levels (ELK), so a tie to an earlier turn runs down between the nodes of
// the levels it crosses, never around the outside.
//
// It is drawn on a canvas (React Flow) you pan and zoom, with a minimap and the
// zoom controls: our own nodes and ties, ELK's positions and routes. It opens
// readable, on the latest turn when the whole chat does not fit; a pick glides
// the camera to fit it. What went wrong is a chip over the map, only when there
// is some.
//
// Picking an item opens its stage inside the map's own box, over all of it where
// that is narrow (the pane beside a chat), at its right edge where it is wide:
// the item as the chat draws it (a step's own row and card, your message, the
// answer), its line back to you, what it rests on with the judge's word, what
// rides with it, and what depends on it. ↑ ↓ walk the DAG; Esc closes.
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
import { Icons } from "@/lib/icons";
import type { Entry } from "@/lib/chat-stream";
import { lineOf, pathBack, readTree, type PointerTree, type Tag, type TreeNode } from "@/lib/pointer-tree";
import { citedAt, citedIn, type Cited } from "@/lib/judge";
import { Layer } from "@/lib/layer";
import { cn } from "@/lib/utils";
import { JudgeRings } from "./judge";
import { Button } from "@/components/ui/button";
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
/** Where everything sits: each node by its centre, each turn's header by its corner and width, each tie as the points it passes. */
type Laid = { pos: Map<string, Placed>; heads: Map<number, Point & { width: number }>; seq: string[]; routes: Map<string, Point[]>; height: number };

const elk = new ELK();
const EMPTY: Laid = { pos: new Map(), heads: new Map(), seq: [], routes: new Map(), height: 0 };
const tieId = (from: string, to: string) => `${to}>${from}`;

/** How far under a node's centre its words end: the title, its meta line, its tags. */
function footOf(n: TreeNode, folded: boolean) {
  const meta = folded || n.kind === "step" || !!n.pointer;
  return R + 22 + (meta ? 16 : 0) + (n.tags.length && !folded ? 16 : 0);
}

/** The whole chat laid out as one graph in levels (ELK's layered layout): the
 *  turns in order, each node over what rests on it, and a tie that skips
 *  levels routed through a gap each level leaves between its nodes, never
 *  around the outside. Then each turn moves down to make room for its header. */
async function layout(tree: PointerTree, folded: Set<number>): Promise<Laid> {
  const shown = tree.nodes.filter((n) => !folded.has(n.turn) || n.kind === "user");
  const here = new Set(shown.map((n) => n.id));
  const input: ElkNode = {
    id: "run",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "DOWN",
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
      layoutOptions: { "elk.partitioning.partition": String(tree.turns.indexOf(n.turn)) },
    })),
    edges: shown.flatMap((n) => (tree.drawn.get(n.id) ?? []).filter((t) => here.has(t.to)).map((t) => ({ id: tieId(n.id, t.to), sources: [t.to], targets: [n.id] }))),
  };
  const graph = await elk.layout(input);

  // Each turn, from the top, moves down by the headers above it and its own.
  const tops = tree.turns.map((t) => Math.min(...(graph.children ?? []).filter((c) => tree.byId.get(c.id)?.turn === t).map((c) => c.y ?? 0)));
  const shift = (y: number) => {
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
    tree.turns.map((t, i) => [t, { x: -24, y: tops[i]! + shift(tops[i]!) - HEAD, width: (graph.width ?? 0) + 48 }]),
  );
  // A tie as ELK routed it: out of the foot of its node, down through the gaps, into the next node's top.
  const routes = new Map<string, Point[]>();
  for (const e of graph.edges ?? []) {
    const section = e.sections?.[0];
    if (!section) continue;
    const moved = (p: Point) => ({ x: p.x, y: p.y + shift(p.y) });
    routes.set(e.id, [section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map(moved));
  }
  const seq = [...pos.entries()].sort(([, a], [, b]) => a.y - b.y || a.x - b.x).map(([id]) => id);
  const bottom = Math.max(0, ...[...pos.values()].map((p) => p.y + p.foot));
  return { pos, heads, seq, routes, height: bottom + 48 };
}

/** A route as one smooth line: each leg leaves and arrives straight down, so a long tie runs straight through its gap. */
function smooth(points: Point[]) {
  let d = `M ${points[0]!.x} ${points[0]!.y}`;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const my = (a.y + b.y) / 2;
    d += ` C ${a.x} ${my}, ${b.x} ${my}, ${b.x} ${b.y}`;
  }
  return d;
}

type RunData = { node: TreeNode; me: boolean; dim: boolean; folded: number; delay: number };
type TurnData = { turn: number; steps: number; failed: number; open: boolean; width: number; onToggle: () => void };
type RouteData = { points: Point[]; strong: boolean; className: string };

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
  return <path d={smooth(data.points)} className={data.className} strokeWidth={data.strong ? 2 : 1.5} />;
}

const NODE_TYPES = { run: RunNode, turn: TurnNode };
const EDGE_TYPES = { route: RouteEdge };

/** The smallest zoom the canvas opens at: a turn of five steps abreast fits the pane beside a chat. */
const READABLE = 0.5;
/** The room kept round the first sight: at the top, the row of tabs and counts laid over the map. */
const FIRST_ROOM = { top: "72px", x: "16px", bottom: "16px" } as const;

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
 *  readable; picking a node glides the camera to fit what it lights. Scrolling pans, pinching or the controls zoom. */
function Canvas({
  nodes,
  edges,
  focus,
  ready,
  onPick,
  onHover,
}: {
  nodes: Node[];
  edges: Edge[];
  focus: Set<string> | null;
  ready: boolean;
  onPick: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  const flow = useReactFlow();
  const [w, h] = useStore((st) => [st.width, st.height]);
  /** Whether the first sight has been set: once, so the user's own pan and zoom are kept after. */
  const placed = useRef(false);

  // First sight: the whole run when it fits at a readable size; otherwise its latest turn, centred.
  useEffect(() => {
    if (!ready || placed.current || !w || !h) return;
    const runs = nodes.filter((n) => n.type === "run");
    if (!runs.length) return;
    const all = flow.getNodesBounds(runs);
    const whole = Math.min((w - 32) / all.width, (h - 88) / all.height) >= READABLE;
    const turnOf = (n: Node) => (n.data as RunData).node.turn;
    const latest = runs.filter((n) => turnOf(n) === turnOf(runs[runs.length - 1]!));
    void flow.fitView({ nodes: (whole ? runs : latest).map((n) => ({ id: n.id })), padding: FIRST_ROOM, maxZoom: 1, minZoom: READABLE });
    placed.current = true;
  }, [ready, w, h, nodes, flow]);

  // A pick: fit what it lights, after the stage has made its room.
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
  whole = false,
  full,
  onFull,
}: {
  entries: Entry[];
  /** On the whole width of the chat it stands beside; its first sight is set afresh when that changes. */
  whole?: boolean;
  /** Over the whole window: the review's header asks for it, Esc or the shrink button gives it back. */
  full: boolean;
  onFull: (full: boolean) => void;
}) {
  const tree = useMemo(() => readTree(entries), [entries]);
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
    void layout(tree, shown).then((next) => live && setLaid(next));
    return () => {
      live = false;
    };
  }, [tree, shown]);
  const { pos, heads, seq, routes } = laid ?? EMPTY;

  const lens = useMemo(() => {
    if (picked) return lineOf(tree, picked);
    if (!filter) return null;
    const on = new Set<string>();
    for (const n of tree.nodes) {
      const hit = filter === "failed" ? n.failed : n.ties.some((t) => t.weak) || n.tags.some((t) => t.weak);
      if (!hit) continue;
      for (const id of pathBack(tree, n.id)) on.add(id);
      for (const t of tree.drawn.get(n.id) ?? []) on.add(t.to);
    }
    return on;
  }, [picked, filter, tree]);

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
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !(e.target as HTMLElement).closest("input, textarea, [role=tablist]")) {
        e.preventDefault();
        const k = seq.indexOf(picked);
        const next = seq[k + (e.key === "ArrowDown" ? 1 : -1)];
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
  // What the camera brings into view: the picked node's line.
  const focus = picked ? lens : null;

  const node = picked ? tree.byId.get(picked) ?? null : null;
  const k = picked ? seq.indexOf(picked) : -1;

  const view = (
    <div className="@container relative min-h-0 flex-1 overflow-hidden">
      <div className={cn("h-full transition-[padding] duration-300", node && "@4xl:pr-[440px]")}>
        <ReactFlowProvider>
          <Canvas key={String(whole)} nodes={flowNodes} edges={flowEdges} focus={focus} ready={laid !== null} onPick={(id) => pick(picked === id ? null : id)} onHover={setHovered} />
        </ReactFlowProvider>
      </div>
      <div className="absolute top-4 right-4 flex items-center gap-1">
        {failed ? <Fault dot="bg-danger" on={filter === "failed"} onPress={() => setFilter(filter === "failed" ? null : "failed")}>{failed} failed</Fault> : null}
        {weak ? <Fault dot="bg-warning" on={filter === "weak"} onPress={() => setFilter(filter === "weak" ? null : "weak")}>{weak} weak</Fault> : null}
        {full ? (
          <Button variant="ghost" size="icon-sm" aria-label="Exit full screen" title="Exit full screen (Esc)" onClick={() => onFull(false)} className="text-muted-foreground">
            <Icons.Shrink />
          </Button>
        ) : null}
      </div>
      {node ? (
        <aside
          aria-label={`${KIND_LABEL[node.kind]} on its own`}
          className="stage-in absolute inset-0 z-20 flex flex-col bg-background @4xl:left-auto @4xl:w-[440px] @4xl:border-l @4xl:border-border-muted"
        >
          <div className="flex h-12 shrink-0 items-center gap-1 px-4">
            <Button variant="ghost" size="sm" onClick={() => pick(null)} className="-ml-2 text-muted-foreground">
              <Icons.ArrowLeft aria-hidden />
              Tree
            </Button>
            <span className="flex-1" />
            <Button variant="ghost" size="icon-sm" aria-label="Previous item" disabled={k <= 0} onClick={() => walk(-1)} className="text-muted-foreground">
              <Icons.ChevronUp />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Next item" disabled={k < 0 || k >= seq.length - 1} onClick={() => walk(1)} className="text-muted-foreground">
              <Icons.ChevronDown />
            </Button>
          </div>
          <div key={node.id} className="stage-swap min-h-0 flex-1 overflow-y-auto">
            <Isolated tree={tree} node={node} onGo={pick} />
          </div>
        </aside>
      ) : null}
    </div>
  );

  return (
    <PointerProvider entries={entries}>
      {/* Full screen, the tree leaves the page for the body, as the stage does, and fills the
          window; what opens from it lies over the page too, not over the window behind. */}
      {full && typeof document !== "undefined"
        ? createPortal(
            <Layer.Provider value={null}>
              <div className="fixed inset-0 z-40 flex flex-col bg-background">{view}</div>
            </Layer.Provider>,
            document.body,
          )
        : view}
    </PointerProvider>
  );
}

/** How many of one fault the chat holds; pressed, the map lights where they are. */
function Fault({ dot, on, onPress, children }: { dot: string; on: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <Button variant={on ? "secondary" : "ghost"} size="sm" aria-pressed={on} onClick={onPress}>
      <span className={cn("size-1.5 rounded-full", dot)} aria-hidden />
      {children}
    </Button>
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
