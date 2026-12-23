// The stars: small, sharp, most of them faint, and more of them along the Milky Way. They stand
// infinitely far off, so they turn with your head and never pass by.
import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, Points, ShaderMaterial, Vector3, type IUniform } from "three";

const STARS = 9000;
/** The Milky Way's pole, as its own map has it (ground.ts). */
const POLE = new Vector3(0.42, 0.8, -0.43).normalize();
/** How many more stars there are in the band than away from it. */
const AWAY_FROM_BAND = 0.34;
const BAND = 0.26;

/** A number from 0 to 1 that looks picked at random, and is the same each time. */
const scattered = (n: number) => {
  const far = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return far - Math.floor(far);
};

/** The ways the stars stand, each kept as often as its place in the sky has stars. */
function ways(): number[] {
  const all: number[] = [];
  for (let n = 0; all.length < STARS * 3; n += 1) {
    const up = scattered(n) * 2 - 1;
    const turn = scattered(n + 5000.5) * Math.PI * 2;
    const wide = Math.sqrt(1 - up * up);
    const way = new Vector3(wide * Math.cos(turn), up, wide * Math.sin(turn));
    const share = AWAY_FROM_BAND + (1 - AWAY_FROM_BAND) * Math.exp(-((way.dot(POLE) / BAND) ** 2));
    if (scattered(n + 9000.3) < share) all.push(way.x, way.y, way.z);
  }
  return all;
}

const VERTEX = /* glsl */ `
  attribute vec2 kind;
  uniform float sharp, shown;
  uniform vec3 from;
  varying vec4 light;

  void main() {
    gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position * 30000.0, 1.0);
    float bright = pow(kind.x, 9.0);
    float along = dot(from, position);
    float distance = sqrt(max(dot(from, from) - along * along, 0.0));
    float clear = along < 0.0 ? smoothstep(1.004, 1.05, distance) : 1.0;
    gl_PointSize = (1.15 + 2.1 * bright) * sharp;
    vec3 colour = kind.y < 0.55 ? vec3(0.92, 0.95, 1.0) : kind.y < 0.8 ? vec3(0.74, 0.84, 1.0) : vec3(1.0, 0.86, 0.70);
    light = vec4(colour, (0.10 + 0.24 * kind.x + 0.66 * bright) * shown * clear);
  }
`;

const FRAGMENT = /* glsl */ `
  varying vec4 light;

  void main() {
    float away = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(light.rgb * light.a * smoothstep(1.0, 0.15, away), 1.0);
  }
`;

/** What the stars share with the backdrop: how much of the sky shows, and where the Earth hides them. */
type Shared = { shown: IUniform<number>; from: IUniform<Vector3> };

export function starsOf(shared: Shared, sharp: IUniform<number>): Points<BufferGeometry, ShaderMaterial> {
  const kinds = Array.from({ length: STARS * 2 }, (_, n) => scattered(n + 700.7));
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(ways(), 3));
  geometry.setAttribute("kind", new Float32BufferAttribute(kinds, 2));
  const stone = new ShaderMaterial({ uniforms: { ...shared, sharp }, vertexShader: VERTEX, fragmentShader: FRAGMENT, blending: AdditiveBlending, transparent: true, depthTest: false, depthWrite: false });
  const stars = new Points(geometry, stone);
  stars.frustumCulled = false;
  return stars;
}
