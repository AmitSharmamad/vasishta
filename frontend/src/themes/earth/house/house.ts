// The house drawn: its rooms by the light of the hour, what moves in it, Vasishta's light, and you in it.
// One canvas behind the windows, loaded only once you first step into the house.
import { AgXToneMapping, BoxGeometry, Color, DirectionalLight, MathUtils, Mesh, MeshBasicMaterial, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Raycaster, RingGeometry, Scene, Vector2, Vector3, WebGLRenderer, type Texture } from "three";
import type { Size } from "../places";
import { sharpnessOf } from "../sky/sky";
import type { Spot as Place } from "../where";
import type { Errand } from "./errands";
import { flameIn, type Flame } from "./flame";
import { FLAMES } from "./flames";
import { frontsIn, type Shown } from "./fronts";
import { nearest } from "./feet";
import { hourOf, sunAt, type Hour } from "./hour";
import { movingIn, NOTHING, type Work } from "./moving";
import { outsideOf } from "./outside";
import { HOVERS, ROOM_NAMES, ROOMS, type RoomName, type Spot } from "./plan";
import { endPatterns, endRoom, roomOf } from "./rooms";
import { light, MIRROR_SIZE } from "./surface";
import { youIn, type You } from "./you";

/** The sun's own strength, as the saved light was worked out by it. */
const SUN = 12;
/** How much a lamp's shade shines by itself. */
const SHADE = 0.03;
/** How long the picture is exposed, by day and once the lamps are the light. */
const EXPOSED = { day: 4.7, evening: 21 };
/** A little of the sky is left at night. */
const NIGHT_SKY = new Color(0.0022, 0.0036, 0.006);
const FLOOR = 0.127;
/** On the carpets the mark for your feet lies a little higher. */
const CARPETS: [number, number, number, number, number][] = [[4, 8.4, -4.5, -2.2, 0.152], [-2.65, 1.65, 0.2, 3.3, 0.155]];

/** What the house is told: who works where, and whether something waits for you. */
export type HouseTold = { errands: Errand[]; waits: boolean };

export type House = {
  you: You;
  camera: PerspectiveCamera;
  size: (size: Size) => void;
  tell: (told: HouseTold) => void;
  show: (shown: Shown, face: string) => void;
  /** The sun has moved on. */
  clock: () => void;
  /** What is under the pointer on the floor, or null; marks it. */
  floorAt: (point: { x: number; y: number } | null) => { x: number; z: number } | null;
  /** Where each light is seen, and whether it shines. */
  flames: Flame[];
  /** One frame: whether you are on your way, and whether anything but breathing goes on. */
  step: (seconds: number, still: boolean) => { walking: boolean; busy: boolean };
  end: () => void;
};

/** Hands the pictures to the graphics card one at a time, so the page moves on between two of them. */
async function handOver(pictures: Texture[], renderer: WebGLRenderer): Promise<void> {
  for (const one of new Set(pictures)) {
    renderer.initTexture(one);
    await new Promise((next) => setTimeout(next));
  }
}

const exposure = (evening: number) => Math.exp(MathUtils.lerp(Math.log(EXPOSED.day), Math.log(EXPOSED.evening), evening));

export async function houseOn(canvas: HTMLCanvasElement, home: Place, wake: () => void): Promise<House> {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  // Asking the card whether a shader is well made holds the page until it is compiled.
  renderer.debug.checkShaderErrors = false;
  renderer.toneMapping = AgXToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 1, 0.05, 200);
  camera.rotation.order = "YXZ";
  const rooms = await Promise.all(ROOM_NAMES.map(roomOf));
  await handOver(rooms.flatMap(({ pictures }) => pictures), renderer);
  const outside = outsideOf();
  scene.add(outside.group, ...rooms.map(({ group }) => group));

  /* The sun shines live, so its edge on a carpet is sharp; what it throws back is saved light. */
  const sun = new DirectionalLight("#fff0de", SUN);
  sun.target.position.set(0, 0.8, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -11.5, right: 11.5, top: 8, bottom: -8, near: 1, far: 46 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.01;
  sun.shadow.radius = 1.6;
  sun.shadow.autoUpdate = false;
  scene.add(sun, sun.target);
  /* The roof keeps the sun and the sky out of the seam where wall and ceiling meet. */
  const roof = new Mesh(new BoxGeometry(18.4, 0.3, 11.4), new MeshBasicMaterial({ color: "#0a0503" }));
  roof.position.set(0, 2.8515, 0);
  roof.castShadow = true;
  /* Where you would walk to. */
  const mark = new Mesh(new RingGeometry(0.14, 0.17, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
  scene.add(roof, mark);

  const you = youIn();
  const moving = movingIn(rooms);
  const fronts = frontsIn(rooms, wake);
  const all = rooms.flatMap(({ pieces }) => pieces);
  const shades = all.map(({ mesh }) => mesh.material).filter(({ emissive }) => emissive.getHex() !== 0);
  /* A letter lies on the table: sealed in saffron while something waits for you, plain paper otherwise. */
  const letter = all.filter(({ moves }) => moves === "letter");
  const [SEALED, PLAIN] = [new Color("#e8920c"), new Color("#d9ceb4")];
  const rests = (n: number): Spot => ({ ...HOVERS.rest, x: HOVERS.rest.x - n * 0.22 });
  const flames = Array.from({ length: FLAMES }, (_, n) => flameIn(scene, rests(n), n === 0 ? null : { at: light.otherAt.value[n - 1]!, glow: light.otherGlow.value[n - 1]! }));
  flames[0]!.show(true);

  let told: HouseTold = { errands: [], waits: false };
  let size: Size = { width: 1, height: 1 };
  let marked = false;

  const lightTo = ({ evening, sky, sun: shines, sides, lamps }: Hour, from: Vector3) => {
    light.sky.value.set(1, 1, 1).multiplyScalar(sky).add(NIGHT_SKY);
    light.sides.value.fromArray(sides);
    light.lamps.value = lamps;
    light.evening.value = evening;
    sun.intensity = SUN * shines;
    sun.position.copy(sun.target.position).addScaledVector(from, 24);
    sun.shadow.needsUpdate = true;
    for (const shade of shades) shade.emissiveIntensity = SHADE * lamps;
    outside.turnTo(1 - sky ** 0.35);
    renderer.toneMappingExposure = exposure(evening);
  };
  const clock = () => {
    const at = sunAt(home, new Date());
    const flat = Math.cos(at.up);
    lightTo(hourOf(at), new Vector3(Math.sin(at.round) * flat, Math.max(0.05, Math.sin(at.up)), Math.cos(at.round) * flat));
  };

  /** Each room mirrored in its own brass and floor, taken once by day and once by evening. */
  const mirror = () => {
    const maker = new PMREMGenerator(renderer);
    const none = maker.fromScene(new Scene()).texture;
    for (const { mirrors } of rooms) mirrors.day.value = mirrors.evening.value = none;
    const from = new Vector3(0.75, 0.45, 0.5).normalize();
    const taken = [{ evening: 0, sky: 1, sun: 1, sides: [0.6, 0.5, 0], lamps: 0 }, { evening: 1, sky: 0, sun: 0, sides: [0, 0, 0], lamps: 1 }].map((hour) => {
      lightTo(hour, from);
      return ROOM_NAMES.map((name: RoomName) => {
        const { x, y, z } = ROOMS[name].middle;
        return maker.fromScene(scene, 0, 0.05, 100, { size: MIRROR_SIZE, position: new Vector3(x, y, z) }).texture;
      });
    });
    rooms.forEach(({ mirrors }, n) => {
      mirrors.day.value = taken[0]![n]!;
      mirrors.evening.value = taken[1]![n]!;
    });
    none.dispose();
    maker.dispose();
    light.mirrored.value = 1;
  };

  mirror();
  clock();
  await renderer.compileAsync(scene, camera);

  /** Each chat's light to its errand, and what moves there once it has come. */
  const work = (): Work => {
    const { errands } = told;
    flames.forEach((flame, n) => {
      const errand = errands[n];
      flame.goTo(errand && errand.station !== "rest" ? errand.at : rests(n));
      flame.say(errand?.state ?? "works");
      flame.show(n === 0 || errand !== undefined);
    });
    const there = errands.slice(0, FLAMES).filter(({ busy }, n) => busy && flames[n]!.there());
    if (!there.length) return NOTHING;
    const first = (part: "screen" | "box") => there.find((one) => one[part] !== null)?.[part] ?? null;
    return { stations: new Set(there.map(({ station }) => station)), screen: first("screen"), box: first("box") };
  };

  const caster = new Raycaster();
  return {
    you,
    camera,
    flames,
    size: (next) => {
      size = next;
      renderer.setPixelRatio(sharpnessOf(next.width, next.height, devicePixelRatio));
      renderer.setSize(next.width, next.height, false);
      camera.aspect = next.width / next.height;
    },
    tell: (next) => {
      told = next;
      for (const { mesh } of letter) mesh.material.color.copy(next.waits ? SEALED : PLAIN);
    },
    show: fronts.show,
    clock,
    floorAt: (point) => {
      marked = false;
      if (!point) return null;
      caster.setFromCamera(new Vector2((point.x / size.width) * 2 - 1, 1 - (point.y / size.height) * 2), camera);
      const [hit] = caster.intersectObjects(rooms.map(({ group }) => group), true);
      if (!hit?.face || hit.face.normal.y < 0.9 || hit.point.y > 0.2) return null;
      const to = nearest({ x: hit.point.x, z: hit.point.z });
      const carpet = CARPETS.find(([left, right, back, front]) => to.x > left && to.x < right && to.z > back && to.z < front);
      mark.position.set(to.x, carpet?.[4] ?? FLOOR + 0.004, to.z);
      marked = true;
      return to;
    },
    step: (seconds, still) => {
      const walking = you.step(seconds, still);
      const errand = work();
      const flying = flames.map((flame) => flame.draw(seconds, light.evening.value, still)).some(Boolean);
      const works = moving.draw(seconds, errand, new Date());
      const wanted = marked ? 0.75 : 0;
      mark.material.opacity += (wanted - mark.material.opacity) * (still ? 1 : 1 - Math.exp(-14 * seconds));
      mark.visible = mark.material.opacity > 0.01;
      camera.position.set(you.at.x, you.at.y, you.at.z);
      camera.rotation.set(you.at.nod, you.at.turn, 0);
      camera.fov = you.at.wide;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
      return { walking, busy: walking || flying || works || Math.abs(wanted - mark.material.opacity) > 0.01 };
    },
    end: () => {
      flames.forEach((flame) => flame.end());
      fronts.end();
      outside.end();
      rooms.forEach(endRoom);
      void endPatterns();
      for (const one of [roof, mark]) {
        one.geometry.dispose();
        one.material.dispose();
      }
      sun.dispose();
      renderer.dispose();
    },
  };
}
