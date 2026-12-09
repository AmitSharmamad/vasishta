"use client";

// Raga, the raga package's app (apps/build.ts bundles it): the song in the MIDI file
// the window was opened on, its instruments down the left, each with Mute, and its
// notes on the right (roll.tsx), over Play, Stop and the bar it is at. The sound is
// made here (sound.ts). It only opens and plays: a change is asked for in a chat, and
// comes as a new file. Every control has a name, so the agent's mouse finds it.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LOOK } from "./look";
import { song as read, type Song } from "./midi";
import { useOpened, type Opened } from "./opened";
import { COLOURS, Roll, barAt } from "./roll";
import { Player, familyOf, nameOf } from "./sound";

const HELD = "Your browser holds the sound until you click here yourself. Press Play once.";

export function RagaApp() {
  const file = useOpened();
  return (
    <>
      <style>{LOOK}</style>
      {file ? <Open key={file.n} file={file} /> : <Stop title="No song is open" line="Ask for a song in a chat, then click its file. It opens here." />}
    </>
  );
}

function Stop({ title, line }: { title: string; line: string }) {
  return (
    <div className="rg-stop">
      <h1>{title}</h1>
      <p>{line}</p>
    </div>
  );
}

function Open({ file }: { file: Opened }) {
  const got = useMemo(() => {
    try {
      return { song: read(file.bytes) };
    } catch (error) {
      return { why: (error as Error).message };
    }
  }, [file]);
  return got.song ? <Desk name={file.name} song={got.song} /> : <Stop title={`${file.name} can’t be opened`} line={`${got.why} Ask for it again in the chat.`} />;
}

const minutes = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

function Desk({ name, song }: { name: string; song: Song }) {
  const player = useRef<Player | null>(null);
  const [playing, setPlaying] = useState(false);
  /** Where it stands while it does not play; while it plays, where it started. */
  const [at, setAt] = useState(0);
  const [bar, setBar] = useState(0);
  /** What is typed into Bar, until it is gone to. */
  const [typed, setTyped] = useState<string | null>(null);
  const [muted, setMuted] = useState<Set<number>>(() => new Set());
  const [held, setHeld] = useState(false);

  useEffect(() => {
    const own = new Player(song);
    player.current = own;
    return () => own.close();
  }, [song]);

  const stand = (to: number) => {
    player.current?.go(to);
    setPlaying(false);
    setAt(to);
    setBar(barAt(song, to));
  };
  const play = async (from: number) => {
    const started = await player.current!.play(from, muted);
    setHeld(!started);
    setPlaying(started);
    setAt(from);
    setBar(barAt(song, from));
  };
  const go = (to: number) => (playing ? void play(to) : stand(to));

  // The bar it is at, as it plays; at the end, back to the start.
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      const now = player.current!.at;
      if (now < song.length) return setBar(barAt(song, now));
      player.current!.go(0);
      setPlaying(false);
      setAt(0);
      setBar(0);
    }, 100);
    return () => clearInterval(timer);
  }, [playing, song]);

  const mute = (track: number) => {
    const next = new Set(muted);
    if (!next.delete(track)) next.add(track);
    player.current?.mute(next);
    setMuted(next);
  };
  const jump = () => {
    const asked = Math.round(Number(typed));
    setTyped(null);
    if (asked >= 1) go(song.bars[Math.min(asked, song.bars.length) - 1]!);
  };

  return (
    <div className="rg">
      <header className="rg-bar">
        <Button className="rg-play" onClick={() => (playing ? stand(player.current!.at) : void play(at))}>
          {playing ? "Pause" : "Play"}
        </Button>
        <Button variant="secondary" onClick={() => stand(0)}>
          Stop
        </Button>
        {/* No form: the window's sandbox lets none be sent. */}
        <div className="rg-at">
          <span>Bar</span>
          <Input aria-label={`Bar, 1 to ${song.bars.length}`} inputMode="numeric" value={typed ?? String(bar + 1)} onChange={(event) => setTyped(event.target.value)} onKeyDown={(event) => event.key === "Enter" && typed !== null && jump()} onBlur={() => typed !== null && jump()} />
          <span>of {song.bars.length}</span>
        </div>
        <h1 title={name}>{name}</h1>
        <p>
          {song.tempo} beats a minute, {minutes(song.length)}
        </p>
      </header>
      {held ? (
        <p className="rg-held" role="alert">
          {HELD}
        </p>
      ) : null}
      <div className="rg-body">
        <ul className="rg-tracks" aria-label="Instruments">
          {song.tracks.map((track, i) => (
            <li key={i} style={{ "--c": `var(--t${i % COLOURS})` } as CSSProperties}>
              <span className="rg-name" title={nameOf(track)}>
                {nameOf(track)}
              </span>
              {track.name ? <small>{familyOf(track)}</small> : null}
              <Button variant="ghost" aria-label={`${muted.has(i) ? "Unmute" : "Mute"} ${nameOf(track)}`} onClick={() => mute(i)}>
                {muted.has(i) ? "Unmute" : "Mute"}
              </Button>
            </li>
          ))}
        </ul>
        <Roll song={song} muted={muted} player={player} playing={playing} at={at} go={go} />
      </div>
    </div>
  );
}
