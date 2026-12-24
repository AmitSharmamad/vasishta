// Vasishta as you see it in the house: a small light. It hovers, glides from place to place, and lights
// what it is near. One for each chat that runs; the first throws shadows.
import { AdditiveBlending, CanvasTexture, Color, Mesh, MeshBasicMaterial, PointLight, Scene, SphereGeometry, Sprite, SpriteMaterial, Vector3 } from "three";
import type { State } from "./errands";
import type { Spot } from "./plan";

/** What its colour says: at work, waiting for you, refused. */
const TONES: Record<State, { heart: Color; glow: Color }> = {
  works: { heart: new Color("#dcecff"), glow: new Color("#4fa3f5") },
  waits: { heart: new Color("#fff1d2"), glow: new Color("#f6b94a") },
  refused: { heart: new Color("#ffe0dd"), glow: new Color("#e5484d") },
};
/** How strongly it lights the room, against the daylight and against the lamps. */
const POWER = { day: 1.1, evening: 0.15 };
/** Its heart and the glow round it, in metres. */
const HEART = 0.024;
const GLOW = 0.68;
/** A trip takes this long, in seconds, and so much more a metre, up to the longest. */
const TRIP = { least: 0.55, metre: 0.17, most: 2.2 };
/** It passes over things, but stays under the ceiling. */
const HIGHEST = 2.25;

const smooth = (share: number) => share * share * share * (share * (share * 6 - 15) + 10);

/** Bright at the heart, and gone well before the edge, as the light round a flame is. */
function glowing(): CanvasTexture {
  const canvas = Object.assign(document.createElement("canvas"), { width: 256, height: 256 });
  const pen = canvas.getContext("2d")!;
  const round = pen.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (let n = 0; n <= 16; n += 1) round.addColorStop(n / 16, `rgb(255 255 255 / ${(1 - n / 16) ** 3.2})`);
  pen.fillStyle = round;
  pen.fillRect(0, 0, 256, 256);
  return new CanvasTexture(canvas);
}

/** The lamp of another chat's light has no shadow: its light is told to the surfaces straight (surface.ts). */
export type Other = { at: Vector3; glow: Vector3 };

type Trip = { from: Vector3; over: Vector3; to: Vector3; went: number; takes: number };

export type Flame = {
  /** Where it is seen. */
  seen: Vector3;
  goTo: (place: Spot) => void;
  say: (state: State) => void;
  show: (shown: boolean) => void;
  /** Whether it has come to where it was sent. */
  there: () => boolean;
  /** One step; true while it is on its way or changes. */
  draw: (seconds: number, evening: number, still: boolean) => boolean;
  end: () => void;
};

const spotOf = ({ x, y, z }: Spot) => new Vector3(x, y, z);

export function flameIn(scene: Scene, first: Spot, other: Other | null): Flame {
  const large = other ? 0.72 : 1;
  const heart = new Mesh(new SphereGeometry(HEART, 24, 16), new MeshBasicMaterial({ transparent: true, toneMapped: false }));
  const glow = new Sprite(new SpriteMaterial({ map: glowing(), blending: AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }));
  const lamp = new PointLight("#ffffff", 0, 9, 2);
  if (!other) {
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(512, 512);
    lamp.shadow.camera.near = 0.04;
    lamp.shadow.camera.far = 9;
    lamp.shadow.bias = -0.004;
    lamp.shadow.radius = 3;
    lamp.shadow.autoUpdate = false;
    scene.add(lamp);
  }
  scene.add(heart, glow);

  const at = spotOf(first);
  const shadowed = new Vector3(0, -9, 0);
  const tone = { heart: TONES.works.heart.clone(), glow: TONES.works.glow.clone() };
  let [state, shown, wanted, beat]: [State, number, number, number] = ["works", 0, 0, large * 7];
  let trip: Trip | null = null;
  let goal = at.clone();

  const travel = (seconds: number) => {
    if (!trip) return;
    trip.went = Math.min(1, trip.went + seconds / trip.takes);
    const share = smooth(trip.went);
    at.copy(trip.from).multiplyScalar((1 - share) ** 2).addScaledVector(trip.over, 2 * share * (1 - share)).addScaledVector(trip.to, share * share);
    if (trip.went === 1) trip = null;
  };
  const shine = (evening: number, breath: number) => {
    lamp.color.copy(tone.glow).lerp(tone.heart, 0.6);
    lamp.intensity = (POWER.day * (1 - evening) + POWER.evening * evening) * large * large * shown * (1 + breath * 0.05);
    lamp.position.copy(at);
    if (other) {
      other.at.copy(at);
      other.glow.set(lamp.color.r, lamp.color.g, lamp.color.b).multiplyScalar(lamp.intensity);
    } else if (shadowed.distanceTo(at) > 0.002) {
      shadowed.copy(at);
      lamp.shadow.needsUpdate = true;
    }
  };

  return {
    seen: heart.position,
    say: (name) => (state = name),
    show: (on) => {
      // One that was out starts where it is sent, instead of coming from where it last was.
      if (on && shown === 0 && other) {
        at.copy(goal);
        trip = null;
      }
      wanted = on ? 1 : 0;
    },
    there: () => trip === null,
    goTo: (place) => {
      const to = spotOf(place);
      if (to.distanceTo(goal) < 0.01) return;
      goal = to;
      const far = at.distanceTo(to);
      const over = at.clone().lerp(to, 0.5);
      over.y = Math.min(HIGHEST, Math.max(at.y, to.y) + 0.1 + far * 0.09);
      trip = { from: at.clone(), over, to, went: 0, takes: Math.min(TRIP.most, TRIP.least + far * TRIP.metre) };
    },
    draw: (seconds, evening, still) => {
      beat += seconds;
      travel(still ? Infinity : seconds);
      const ease = still ? 1 : 1 - Math.exp(-5 * seconds);
      shown += (wanted - shown) * ease;
      if (Math.abs(wanted - shown) < 0.002) shown = wanted;
      tone.heart.lerp(TONES[state].heart, ease);
      tone.glow.lerp(TONES[state].glow, ease);
      // It breathes slowly, and quicker while it waits for you.
      const breath = still ? 0 : Math.sin(beat * (state === "waits" ? 3.4 : 1.5));
      heart.position.copy(at);
      if (!still) heart.position.y += Math.sin(beat * 0.9) * 0.007;
      glow.position.copy(heart.position);
      const size = Math.max(0.001, large * Math.sqrt(shown));
      heart.visible = glow.visible = shown > 0.004;
      heart.scale.setScalar(size * (1 + breath * 0.04));
      glow.scale.setScalar(size * (GLOW + breath * 0.03));
      heart.material.color.copy(tone.heart);
      glow.material.color.copy(tone.glow);
      glow.material.opacity = 0.8 + breath * 0.08;
      shine(evening, breath);
      return trip !== null || shown !== wanted;
    },
    end: () => {
      heart.geometry.dispose();
      heart.material.dispose();
      glow.material.map?.dispose();
      glow.material.dispose();
      lamp.dispose();
    },
  };
}
