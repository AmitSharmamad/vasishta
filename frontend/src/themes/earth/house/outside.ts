// What the house's windows look out on: trees, hedges, the grass and the sky of the hour.
import { BackSide, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial, SphereGeometry, Vector3 } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

/** A number between 0 and 1 that is always the same for the same n. */
const chance = (n: number) => {
  const far = Math.sin(n * 127.1 + 31.7) * 43758.5453;
  return far - Math.floor(far);
};
/** The sun these are painted by, a mild one from the south-east: out there nothing is looked at closely. */
const PAINTED_BY = new Vector3(0.6, 0.6, 0.53);

type Bough = readonly [x: number, y: number, z: number, radius: number];
const TREES: Bough[][] = [
  [[11.4, 3.4, -5.4, 1.5], [12.2, 2.8, -4.9, 1.05], [10.7, 2.9, -5.8, 1.1], [11.7, 2.4, -4.4, 0.8]],
  [[-12.6, 3.7, -3.6, 1.7], [-13.4, 3, -2.7, 1.2], [-11.9, 3, -4.6, 1.2]],
  [[-5.4, 3.2, 11.6, 1.4], [-4.5, 2.7, 11.2, 1], [-6.3, 2.8, 11.9, 1]],
  [[3.4, 3.8, 14, 1.8], [4.6, 3.1, 13.4, 1.2], [2.3, 3.2, 14.6, 1.2]],
];

/** Paints each corner by how it stands to the sun and the open sky, once: nothing out there moves. */
function lit(shape: BufferGeometry, colour: string, deepIn: (at: Vector3) => number = () => 1): BufferGeometry {
  const [position, normal] = [shape.getAttribute("position"), shape.getAttribute("normal")];
  const [own, way, at] = [new Color(colour), new Vector3(), new Vector3()];
  const colours: number[] = [];
  for (let n = 0; n < position.count; n += 1) {
    way.fromBufferAttribute(normal, n);
    const shine = (0.55 + 0.45 * way.y + 1.5 * Math.abs(way.dot(PAINTED_BY))) * deepIn(at.fromBufferAttribute(position, n));
    colours.push(own.r * shine, own.g * shine, own.b * shine);
  }
  shape.setAttribute("color", new Float32BufferAttribute(colours, 3));
  return shape;
}

const LEAF = { long: 0.085, wide: 0.035, many: 3600 };
/** The crown of a tree: thousands of single leaves round a few boughs. */
function crownOf(boughs: Bough[]): BufferGeometry {
  const points: number[] = [];
  const normals: number[] = [];
  let n = 0;
  for (const [x, y, z, radius] of boughs) {
    for (let k = 0; k < LEAF.many * radius * radius; k += 1) {
      n += 1;
      const [turn, up] = [chance(n) * Math.PI * 2, chance(n + 0.3) * 2 - 1];
      const flat = Math.sqrt(1 - up * up);
      const way = new Vector3(Math.cos(turn) * flat, up, Math.sin(turn) * flat);
      const middle = new Vector3(x, y, z).addScaledVector(way, radius * (0.55 + 0.5 * Math.sqrt(chance(n + 0.7))));
      const along = new Vector3(chance(n + 1) - 0.5, chance(n + 2) - 0.7, chance(n + 3) - 0.5).normalize();
      const side = along.clone().cross(way).normalize();
      const facing = side.clone().cross(along).normalize();
      const at = (a: number, b: number) => middle.clone().addScaledVector(along, a * LEAF.long).addScaledVector(side, b * LEAF.wide).toArray();
      points.push(...at(-1, 0), ...at(0, 1), ...at(1, 0), ...at(-1, 0), ...at(1, 0), ...at(0, -1));
      for (let corner = 0; corner < 6; corner += 1) normals.push(...facing.toArray());
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute("position", new Float32BufferAttribute(points, 3));
  shape.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  return shape;
}

const DAY = { air: new Color(1.5, 1.5, 1.4), high: new Color(0.5, 0.95, 1.7), low: new Color(2.4, 2.7, 2.9) };
const NIGHT = { air: new Color(0.0006, 0.0011, 0.002), high: new Color(0.0003, 0.0008, 0.0028), low: new Color(0.0011, 0.002, 0.0044) };

export type Outside = { group: Group; turnTo: (night: number) => void; end: () => void };

export function outsideOf(): Outside {
  const group = new Group();
  const air = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
  const add = (shape: BufferGeometry, x = 0, y = 0, z = 0) => {
    const mesh = new Mesh(shape, air);
    mesh.position.set(x, y, z);
    group.add(mesh);
  };
  for (const boughs of TREES) {
    const [x, y, z, radius] = boughs[0]!;
    const heart = new Vector3(x, y - 0.3, z);
    // Leaves deep in the crown stand in the shade of the others.
    add(lit(crownOf(boughs), "#4d6330", (at) => 0.25 + 0.75 * Math.min(1, at.distanceTo(heart) / (radius * 1.27)) ** 2));
    add(lit(new CylinderGeometry(0.1, 0.15, 2.6, 16), "#4a3524"), x, 1.3, z);
  }
  add(lit(new RoundedBoxGeometry(0.9, 1.05, 11, 3, 0.2), "#38492f"), 12.4, 0.52, 0.6);
  add(lit(new RoundedBoxGeometry(24, 1.05, 0.9, 3, 0.2), "#38492f"), -1, 0.52, 11.7);
  add(lit(new PlaneGeometry(160, 160).rotateX(-Math.PI / 2), "#5c6a44"));
  const sky = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { high: { value: new Color() }, low: { value: new Color() } },
    vertexShader: "varying vec3 way; void main() { way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec3 way; uniform vec3 high, low; void main() { gl_FragColor = vec4(mix(low, high, pow(max(0.0, normalize(way).y), 0.55)), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
  });
  const dome = new Mesh(new SphereGeometry(75, 32, 16), sky);
  dome.renderOrder = -1;
  group.add(dome);
  return {
    group,
    turnTo: (night) => {
      air.color.lerpColors(DAY.air, NIGHT.air, night);
      sky.uniforms.high!.value.lerpColors(DAY.high, NIGHT.high, night);
      sky.uniforms.low!.value.lerpColors(DAY.low, NIGHT.low, night);
    },
    end: () => {
      for (const one of group.children) if (one instanceof Mesh) one.geometry.dispose();
      air.dispose();
      sky.dispose();
    },
  };
}
