// The sky drawn: the backdrop, the stars and the threads, on one canvas behind the windows. Loaded
// only under Earth, and drawn only when something moves.
import { Euler, Matrix3, Matrix4, Mesh, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderer } from "three";
import { standingOf, type Pose } from "../pose";
import type { Point, Turn } from "../view";
import { sunOver } from "../where";
import { BACKDROP } from "./backdrop";
import { mapsOf } from "./ground";
import { starsOf } from "./stars";
import { threadsIn, type Thread } from "./threads";

/** What a frame shows: how you hang over the Earth and look, where the agent is on the screen and how
 *  clearly it shows, how bright it all is, and the threads. */
export type Frame = { pose: Pose; turn: Turn; focal: number; agent: Point; agentShown: number; shown: number; threads: Thread[] };

export type Sky = { size: (width: number, height: number) => void; draw: (frame: Frame) => void; end: () => void };

/** The most pixels drawn for a frame, a laptop's whole screen: the picture is soft, so more is not seen on
 *  a larger one, and every frame would cost more than it has time for. */
const MOST_PIXELS = 5_000_000;
const SHARPEST = 2;

/** As sharp as the screen, as far as the most pixels go. */
export const sharpnessOf = (width: number, height: number, screen: number) => Math.min(screen, SHARPEST, Math.sqrt(MOST_PIXELS / (width * height)));

const uniformsOf = (maps: ReturnType<typeof mapsOf>) => ({
  ground: { value: maps.ground },
  over: { value: maps.over },
  milkyWay: { value: maps.milkyWay },
  eye: { value: new Matrix3() },
  turned: { value: new Matrix3() },
  lens: { value: new Vector2(1, 1) },
  pixel: { value: 0.001 },
  from: { value: new Vector3(0, 1, 1) },
  sun: { value: new Vector3(0, 0, -1) },
  agent: { value: new Vector3(0, 0, -1) },
  agentShown: { value: 0 },
  shown: { value: 0 },
});

export async function skyOn(canvas: HTMLCanvasElement): Promise<Sky> {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  // Asking the card whether a shader is well made holds the page until it is compiled.
  renderer.debug.checkShaderErrors = false;
  renderer.autoClear = false;
  const maps = mapsOf(renderer);
  const uniforms = uniformsOf(maps);
  const sharp = { value: 1 };
  const backdrop = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms, vertexShader: BACKDROP.vertex, fragmentShader: BACKDROP.fragment, depthTest: false, depthWrite: false }));
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -1;
  const stars = starsOf(uniforms, sharp);
  const space = new Scene().add(backdrop, stars);
  const eye = new PerspectiveCamera();
  const flat = new Scene();
  const page = new OrthographicCamera(-1, 1, -1, 1, -1, 1);
  const threads = threadsIn(flat);
  await Promise.all([renderer.compileAsync(space, eye), renderer.compileAsync(flat, page)]);

  return {
    size: (width, height) => {
      sharp.value = sharpnessOf(width, height, devicePixelRatio);
      renderer.setPixelRatio(sharp.value);
      renderer.setSize(width, height, false);
      eye.aspect = width / height;
      Object.assign(page, { left: -width / 2, right: width / 2, top: -height / 2, bottom: height / 2 });
      page.updateProjectionMatrix();
    },
    draw: ({ pose, turn, focal, agent, agentShown, shown, threads: lines }) => {
      const { width, height } = page.right > 0 ? { width: page.right * 2, height: page.bottom * 2 } : { width: 1, height: 1 };
      eye.fov = (2 * Math.atan(height / 2 / focal) * 180) / Math.PI;
      eye.far = 60_000;
      eye.updateProjectionMatrix();
      eye.setRotationFromEuler(new Euler(turn.tilt, turn.yaw, 0, "YXZ"));
      eye.updateMatrixWorld();
      const { from, turned, sun } = standingOf(pose, sunOver(new Date()));
      uniforms.eye.value.setFromMatrix4(new Matrix4().makeRotationFromQuaternion(eye.quaternion));
      uniforms.turned.value.copy(turned);
      uniforms.from.value.copy(from);
      uniforms.sun.value.copy(sun);
      uniforms.lens.value.set(width / 2 / focal, height / 2 / focal);
      uniforms.pixel.value = 1.3 / focal / sharp.value;
      uniforms.agent.value.set(agent.x, -agent.y, -focal).normalize().applyQuaternion(eye.quaternion);
      uniforms.agentShown.value = agentShown;
      uniforms.shown.value = shown;
      threads.draw(lines);
      renderer.render(space, eye);
      renderer.render(flat, page);
    },
    end: () => {
      threads.end();
      for (const one of [backdrop, stars]) {
        one.geometry.dispose();
        one.material.dispose();
      }
      maps.end();
      renderer.dispose();
    },
  };
}
