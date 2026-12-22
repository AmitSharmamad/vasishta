"use client";

// Music: every audio file the sandbox keeps and every track a chat played on
// this desktop, as a music app lays them out. Down the left the library (From
// chats first, then In your sandbox), each row its tile, its name and where it
// came from, the one playing showing its bars; Add files (or a drop anywhere on
// the window) keeps new audio in the sandbox, as the composer's attachments
// are (POST /files). On the right, what is playing: its artwork in the app's
// colour with a visualiser that moves with the sound (the Web Audio analyser;
// still under reduced motion), its name and source, the scrubber, previous /
// play / next through the library, and volume. The track in the address
// (`?item=`) plays; a chat's own player drives this window as before.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import type { FileRow } from "@/lib/agent";
import { stillness } from "@/lib/appearance";
import { fileUrl, kindOf, sizeOf } from "@/lib/files";
import { Icons } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { Working } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { chatHref } from "../../links";
import { usePlayed, type Played } from "../media";

/** A track the library lists: where it lives, its name, where it came from, and the address that plays it. */
type Track = { path: string; label: string; meta: string; href: string; session: string | null };

const BARS = 28;
const hrefOf = (path: string, name: string, extra: Record<string, unknown> = {}) =>
  `/music?view=Audio&item=${encodeURIComponent(JSON.stringify({ path, name, playing: true, ...extra }))}`;

function tracksOf(played: Played[], files: FileRow[]): { fromChats: Track[]; sandbox: Track[] } {
  const fromChats = played.map((p) => {
    const path = String(p.element.props.path ?? "");
    return { path, label: p.label, meta: "From a chat", href: hrefOf(path, p.label), session: p.session };
  });
  const sandbox = files
    .filter((f) => kindOf({ content_type: f.content_type, name: f.path }) === "audio" && !fromChats.some((t) => t.path === f.path))
    .map((f) => {
      const name = f.name ?? f.path.slice(f.path.lastIndexOf("/") + 1);
      const ext = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toUpperCase() : "Audio";
      return { path: f.path, label: name, meta: `${ext} · ${sizeOf(f.bytes)}`, href: hrefOf(f.path, name), session: null };
    });
  return { fromChats, sandbox };
}

export function MusicApp({ raw, props, files }: { raw: string | null; props: Record<string, unknown> | null; files: FileRow[] }) {
  const router = useRouter();
  const played = usePlayed("/music");
  const { fromChats, sandbox } = tracksOf(played, files);
  const all = [...fromChats, ...sandbox];
  const path = props ? String(props.path ?? "") : "";
  const at = all.findIndex((t) => t.path === path);
  const current: Track | null =
    at >= 0 ? all[at]! : props ? { path, label: String(props.name ?? path.split("/").pop() ?? ""), meta: "", href: "", session: null } : null;
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [adding, setAdding] = useState(0);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const add = async (picked: File[]) => {
    const fits = picked.filter((f) => kindOf({ content_type: f.type, name: f.name }) === "audio");
    if (fits.length < picked.length) toast(`Music plays audio only. ${picked.length - fits.length} skipped.`);
    if (!fits.length) return;
    setAdding(fits.length);
    const kept: FileRow[] = [];
    for (const file of fits) {
      const res = await fetch(`/api/agent/files?name=${encodeURIComponent(file.name)}`, {
        method: "POST",
        headers: { "content-type": file.type || "application/octet-stream" },
        body: file,
      }).catch(() => null);
      if (res?.ok) kept.push((await res.json()) as FileRow);
    }
    setAdding(0);
    if (kept.length < fits.length) toast.error(`${fits.length - kept.length} of ${fits.length} could not be added. Is the agent running?`);
    if (kept.length === 1) return router.push(hrefOf(kept[0]!.path, fits[0]!.name));
    router.refresh();
  };

  return (
    <div
      className="relative flex h-full min-h-0"
      onDragOver={(event) => {
        if (![...event.dataTransfer.types].includes("Files")) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && setOver(false)}
      onDrop={(event: DragEvent) => {
        event.preventDefault();
        setOver(false);
        void add([...event.dataTransfer.files]);
      }}
    >
      <Input
        ref={input}
        type="file"
        multiple
        hidden
        accept="audio/*,.mp3,.wav,.ogg,.m4a"
        onChange={(event) => {
          void add([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
      <nav aria-label="Library" className="flex w-72 shrink-0 flex-col bg-card shadow-[1px_0_0_0_var(--border)] max-md:hidden">
        <div className="flex h-12 shrink-0 items-center gap-2 px-4">
          <h2 className="type-h4 flex-1">Library</h2>
          <Button variant="ghost" size="sm" onClick={() => input.current?.click()} disabled={!!adding} className="text-muted-foreground">
            {adding ? <Working className="size-3.5" /> : <Icons.Add />}
            {adding ? `Adding ${adding}…` : "Add files"}
          </Button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pb-4">
          {[
            ["From chats", fromChats],
            ["In your sandbox", sandbox],
          ].map(([title, list]) =>
            (list as Track[]).length ? (
              <section key={title as string} aria-label={title as string} className="flex flex-col gap-1">
                <h3 className="label-sm px-2 pt-2">{title as string}</h3>
                {(list as Track[]).map((t) => (
                  <TrackRow key={t.path} track={t} current={t.path === path} playing={playing && t.path === path} />
                ))}
              </section>
            ) : null,
          )}
          {!all.length ? (
            <p className="px-2 pt-2 text-ui text-muted-foreground">No music yet. Add audio files, drop them here, or play one from a chat.</p>
          ) : null}
        </div>
      </nav>
      <section aria-label="Now playing" className="flex min-w-0 flex-1 items-center justify-center overflow-y-auto p-6">
        {current && raw ? (
          <Player
            key={raw}
            track={current}
            props={props!}
            previous={at > 0 ? all[at - 1]! : null}
            next={at >= 0 && at < all.length - 1 ? all[at + 1]! : null}
            onPlaying={setPlaying}
            volume={volume}
            onVolume={setVolume}
            muted={muted}
            onMuted={setMuted}
            openChat={(session) => router.push(chatHref(session))}
            go={(href) => router.push(href)}
          />
        ) : (
          <div className="flex max-w-xs flex-col items-center gap-4 text-center">
            <span data-app-icon data-app="music" className="grid size-24 place-items-center rounded-3xl bg-secondary text-muted-foreground [&_svg]:size-10">
              <Icons.Music />
            </span>
            <h2 className="type-h2">Nothing playing</h2>
            <p className="text-ui text-muted-foreground">
              {all.length ? "Pick a track from your library." : "Add audio files, or play one from a chat. It opens here."}
            </p>
            {all.length ? (
              <Button onClick={() => router.push(all[0]!.href)}>Play {all[0]!.label.length > 24 ? "the first track" : all[0]!.label}</Button>
            ) : (
              <Button onClick={() => input.current?.click()}>Add files</Button>
            )}
          </div>
        )}
      </section>
      {over ? (
        <div aria-hidden className="pointer-events-none absolute inset-2 grid place-items-center rounded-xl border-2 border-dashed border-input bg-background/80">
          <p className="text-read font-medium">Drop to add to your music</p>
        </div>
      ) : null}
    </div>
  );
}

/** One track in the library: its tile (its bars while it plays), its name and where it came from. */
function TrackRow({ track, current, playing }: { track: Track; current: boolean; playing: boolean }) {
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      aria-current={current ? "true" : undefined}
      onClick={() => router.push(track.href)}
      className={cn("h-auto w-full justify-start gap-3 rounded-lg p-2 text-left font-normal whitespace-normal", current && "bg-wash")}
    >
      <span data-app-icon data-app="music" className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground [&_svg]:size-4">
        {playing ? <MiniBars /> : <Icons.Music />}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className={cn("truncate text-ui", current && "font-medium")}>{track.label}</span>
        <span className="truncate text-xs text-muted-foreground">{track.meta}</span>
      </span>
    </Button>
  );
}

/** Three bars that rise and fall: a track playing, at a glance (still under reduced motion). */
function MiniBars() {
  return (
    <span aria-label="Playing" role="img" className="flex h-4 items-end gap-px">
      {[0, 1, 2].map((i) => (
        <span key={i} className="music-bar w-[3px] rounded-full bg-current" style={{ animationDelay: `${i * 160}ms` }} />
      ))}
    </span>
  );
}

/** The track playing: its artwork and visualiser, its name and source, the scrubber, the transport and volume. */
function Player({
  track,
  props,
  previous,
  next,
  onPlaying,
  volume,
  onVolume,
  muted,
  onMuted,
  openChat,
  go,
}: {
  track: Track;
  props: Record<string, unknown>;
  previous: Track | null;
  next: Track | null;
  onPlaying: (on: boolean) => void;
  /** Kept by the app, so the next track plays as loud as this one. */
  volume: number;
  onVolume: (volume: number) => void;
  muted: boolean;
  onMuted: (muted: boolean) => void;
  openChat: (session: string) => void;
  go: (href: string) => void;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const bars = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);
  const url = fileUrl({ staged_file: track.path, name: "", content_type: "", bytes: 0 });
  const graph = useRef<{ ctx: AudioContext; analyser: AnalyserNode } | null>(null);

  useEffect(() => {
    if (!audio.current) return;
    audio.current.volume = volume;
    audio.current.muted = muted;
  }, [volume, muted]);

  // The visualiser: the analyser's levels drawn as bars while the track plays.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const data = new Uint8Array(64);
    const draw = () => {
      const g = graph.current;
      const nodes = bars.current?.children;
      if (g && nodes && !stillness()) {
        g.analyser.getByteFrequencyData(data);
        for (let i = 0; i < nodes.length; i++) {
          const level = data[Math.min(data.length - 1, Math.floor((i / nodes.length) * 40) + 1)]! / 255;
          (nodes[i] as HTMLElement).style.transform = `scaleY(${Math.max(0.08, level)})`;
        }
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [playing]);
  useEffect(() => () => void graph.current?.ctx.close().catch(() => {}), []);

  /** The analyser is set up on the first play (a browser needs a click to start audio). */
  const listen = () => {
    const el = audio.current;
    if (!el || graph.current) return;
    try {
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      ctx.createMediaElementSource(el).connect(analyser);
      analyser.connect(ctx.destination);
      graph.current = { ctx, analyser };
    } catch {
      /* no analyser: the track plays, the bars rest */
    }
  };
  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (el.paused) {
      listen();
      void graph.current?.ctx.resume().catch(() => {});
      Promise.resolve(el.play()).catch(() => {});
    } else el.pause();
  };
  const measure = (el: HTMLAudioElement) => setLength(Number.isFinite(el.duration) ? el.duration : 0);

  return (
    <div className="flex w-full max-w-sm flex-col items-center gap-6">
      <audio
        ref={audio}
        src={url}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          measure(el);
          if (typeof props.at === "number") el.currentTime = props.at;
          if (props.playing === true || props.at !== undefined) Promise.resolve(el.play()).catch(() => {});
        }}
        onDurationChange={(e) => measure(e.currentTarget)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onPlay={() => {
          listen();
          void graph.current?.ctx.resume().catch(() => {});
          setPlaying(true);
          onPlaying(true);
        }}
        onPause={() => {
          setPlaying(false);
          onPlaying(false);
        }}
        onEnded={() => next && go(next.href)}
      />
      <div data-app-icon data-app="music" className="relative grid aspect-square w-full max-w-64 place-items-center overflow-hidden rounded-3xl bg-secondary text-muted-foreground shadow-raised">
        <Icons.Music className={cn("size-16 transition-transform duration-500 ease-(--motion-ease) motion-reduce:transition-none", playing && "scale-90 -translate-y-4")} aria-hidden />
        <div ref={bars} aria-hidden className={cn("absolute inset-x-6 bottom-6 flex h-16 items-end justify-between transition-opacity duration-300", playing ? "opacity-100" : "opacity-40")}>
          {Array.from({ length: BARS }, (_, i) => (
            <span key={i} className="h-full w-[3px] origin-bottom rounded-full bg-current transition-transform duration-75" style={{ transform: "scaleY(0.08)" }} />
          ))}
        </div>
      </div>
      <div className="flex w-full flex-col items-center gap-1 text-center">
        <h2 className="type-h2 line-clamp-2">{track.label}</h2>
        {track.session ? (
          <Button variant="link" size="sm" onClick={() => openChat(track.session!)} className="h-auto p-0 text-muted-foreground">
            From a chat
          </Button>
        ) : (
          <p className="text-ui text-muted-foreground">In your sandbox</p>
        )}
      </div>
      <div className="flex w-full flex-col gap-2">
        <Slider
          aria-label="Position"
          min={0}
          max={length || 1}
          step={0.1}
          value={[Math.min(time, length || 1)]}
          disabled={!length}
          onValueChange={([v]) => {
            if (audio.current) audio.current.currentTime = v;
          }}
          className="h-4 cursor-pointer data-[disabled]:cursor-default"
        />
        <div className="flex justify-between font-mono text-xs text-muted-foreground tabular-nums">
          <span>{clock(time)}</span>
          <span>{length ? `-${clock(Math.max(0, length - time))}` : "--:--"}</span>
        </div>
      </div>
      <div className="flex items-center gap-6">
        <Button variant="ghost" size="icon" aria-label="Previous" disabled={!previous} onClick={() => previous && go(previous.href)} className="size-11 rounded-full [&_svg]:size-5">
          <Icons.Previous />
        </Button>
        <Button aria-label={playing ? "Pause" : "Play"} onClick={toggle} className="size-16 rounded-full [&_svg]:size-7">
          {playing ? <Icons.Pause /> : <Icons.Play className="translate-x-0.5" />}
        </Button>
        <Button variant="ghost" size="icon" aria-label="Next" disabled={!next} onClick={() => next && go(next.href)} className="size-11 rounded-full [&_svg]:size-5">
          <Icons.Next />
        </Button>
      </div>
      <div className="flex w-full max-w-56 items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          aria-label={muted ? "Unmute" : "Mute"}
          onClick={() => onMuted(!muted)}
          className="size-8 rounded-full text-muted-foreground"
        >
          {muted || volume === 0 ? <Icons.Muted /> : <Icons.Volume />}
        </Button>
        <Slider
          aria-label="Volume"
          min={0}
          max={1}
          step={0.01}
          value={[muted ? 0 : volume]}
          onValueChange={([v]) => {
            onVolume(v!);
            onMuted(false);
          }}
          className="h-4 flex-1 cursor-pointer"
        />
      </div>
    </div>
  );
}

/** Seconds as m:ss. */
function clock(seconds: number): string {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
