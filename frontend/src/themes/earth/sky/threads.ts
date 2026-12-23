// The threads of light: a thin curve between two points of the picture, for what the agent asks of a
// service and for one chat that rests on another. They are flat, in the picture's own pixels.
import { BufferGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, Mesh, NormalBlending, ShaderMaterial, type Scene } from "three";
import { alongCurve, type Curve } from "../curve";

/** A thread as it is drawn now: its curve, its colour, and how clearly it shows. */
export type Thread = { key: string; curve: Curve; colour: string; shown: number };

const STEPS = 48;
/** Half a thread's width in pixels, with room at its sides for a soft edge. */
const HALF = 1.6;

const VERTEX = /* glsl */ `
  attribute float side;
  varying float across;

  void main() {
    across = side;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 colour;
  uniform float shown;
  varying float across;

  void main() {
    gl_FragColor = vec4(colour, shown * smoothstep(1.0, 0.35, abs(across)));
  }
`;

function ribbon(): Mesh<BufferGeometry, ShaderMaterial> {
  const corners: number[] = [];
  const sides: number[] = [];
  for (let n = 0; n <= STEPS; n += 1) {
    sides.push(-1, 1);
    if (n) corners.push(n * 2 - 2, n * 2 - 1, n * 2, n * 2 - 1, n * 2 + 1, n * 2);
  }
  const places = new Float32BufferAttribute(new Float32Array((STEPS + 1) * 6), 3).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry().setAttribute("position", places);
  geometry.setAttribute("side", new Float32BufferAttribute(sides, 1));
  geometry.setIndex(corners);
  const stone = new ShaderMaterial({ uniforms: { colour: { value: new Color() }, shown: { value: 0 } }, vertexShader: VERTEX, fragmentShader: FRAGMENT, blending: NormalBlending, transparent: true, depthTest: false, depthWrite: false, side: 2 });
  const mesh = new Mesh(geometry, stone);
  mesh.frustumCulled = false;
  return mesh;
}

/** The ribbon laid along a curve. */
function lay(mesh: Mesh<BufferGeometry>, curve: Curve): void {
  const places = mesh.geometry.getAttribute("position");
  for (let n = 0; n <= STEPS; n += 1) {
    const here = alongCurve(curve, n / STEPS);
    const next = alongCurve(curve, (n + 0.5) / STEPS);
    const before = alongCurve(curve, (n - 0.5) / STEPS);
    const long = Math.hypot(next.x - before.x, next.y - before.y) || 1;
    const aside = { x: (-(next.y - before.y) / long) * HALF, y: ((next.x - before.x) / long) * HALF };
    places.setXYZ(n * 2, here.x - aside.x, here.y - aside.y, 0);
    places.setXYZ(n * 2 + 1, here.x + aside.x, here.y + aside.y, 0);
  }
  places.needsUpdate = true;
}

export type Threads = { draw: (threads: Thread[]) => void; end: () => void };

/** The threads in a scene of their own, whose units are the picture's pixels from its middle, down. */
export function threadsIn(scene: Scene): Threads {
  const held = new Map<string, Mesh<BufferGeometry, ShaderMaterial>>();
  // One thread that shows nothing keeps the shader made, so no thread waits for it.
  const ready = ribbon();
  scene.add(ready);
  const drop = (key: string, mesh: Mesh<BufferGeometry, ShaderMaterial>) => {
    scene.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
    held.delete(key);
  };
  return {
    draw: (threads) => {
      const keys = new Set(threads.map(({ key }) => key));
      for (const [key, mesh] of held) if (!keys.has(key)) drop(key, mesh);
      for (const { key, curve, colour, shown } of threads) {
        const mesh = held.get(key) ?? ribbon();
        if (!held.has(key)) scene.add(mesh);
        held.set(key, mesh);
        // The page's own colour, as it is: the shader writes it straight to the screen.
        mesh.material.uniforms.colour!.value.set(colour).convertLinearToSRGB();
        mesh.material.uniforms.shown!.value = shown;
        lay(mesh, curve);
      }
    },
    end: () => {
      held.forEach((mesh, key) => drop(key, mesh));
      drop("ready", ready);
    },
  };
}
