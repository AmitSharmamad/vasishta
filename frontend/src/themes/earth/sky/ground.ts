// The maps of the Earth and of the Milky Way, worked out once when the theme opens: the ground's
// colour, the clouds with the lights of towns, and the band of stars. All of it is drawn here; there
// is no photograph.
import { CanvasTexture, HalfFloatType, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, RepeatWrapping, Scene, ShaderMaterial, UnsignedByteType, WebGLRenderTarget, type Texture, type TextureDataType, type WebGLRenderer } from "three";
import { CASPIAN, LANDS } from "./coasts";
import { CITIES } from "./cities";
import { MAP, NOISE } from "./noise";

/** The coasts' own map: fine enough that the shader's edge hides its pixels. */
const COAST = { width: 2048, height: 1024 };
/** The ground's and the clouds' maps. */
const EARTH = { width: 4096, height: 2048 };
const STARS = { width: 2048, height: 1024 };

/** The coasts, softened, so the shader can move the edge in and out. */
function coastMap(): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = COAST.width;
  canvas.height = COAST.height;
  const pen = canvas.getContext("2d")!;
  const x = (longitude: number) => ((longitude + 180) / 360) * COAST.width;
  const y = (latitude: number) => ((90 - latitude) / 180) * COAST.height;
  pen.fillRect(0, 0, COAST.width, COAST.height);
  pen.filter = "blur(3px)";
  pen.fillStyle = "white";
  pen.beginPath();
  for (const ring of Object.values(LANDS)) {
    pen.moveTo(x(ring[0]!), y(ring[1]!));
    for (let n = 2; n < ring.length; n += 2) pen.lineTo(x(ring[n]!), y(ring[n + 1]!));
    pen.closePath();
  }
  pen.fill("nonzero");
  pen.fillStyle = "black";
  pen.beginPath();
  pen.ellipse(x(CASPIAN.longitude), y(CASPIAN.latitude), (CASPIAN.across / 360) * COAST.width, (CASPIAN.along / 180) * COAST.height, 0.2, 0, Math.PI * 2);
  pen.fill();
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  return texture;
}

/** How far a city's own light reaches by its size, in degrees, and how many times farther its towns do. */
const CITY_REACH = { 1: 0.22, 2: 0.32, 3: 0.48, 4: 0.7 };
const TOWNS_REACH = 8;

/** The cities in red, and in green the country round them, where towns stand closer the nearer a city is. */
function cityMap(): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = EARTH.width;
  canvas.height = EARTH.height;
  const pen = canvas.getContext("2d")!;
  const degree = EARTH.height / 180;
  const glow = (reach: number, colour: string) => {
    const light = pen.createRadialGradient(0, 0, 0, 0, 0, reach);
    light.addColorStop(0, `rgb(${colour})`);
    light.addColorStop(1, `rgb(${colour} / 0)`);
    pen.fillStyle = light;
    pen.fillRect(-reach, -reach, reach * 2, reach * 2);
  };
  pen.fillRect(0, 0, EARTH.width, EARTH.height);
  pen.globalCompositeOperation = "lighter";
  for (const [, longitude, latitude, size] of CITIES) {
    const reach = CITY_REACH[size] * degree;
    pen.save();
    pen.translate((longitude + 180) * degree, (90 - latitude) * degree);
    pen.scale(1 / Math.cos((latitude * Math.PI) / 180), 1);
    glow(reach, "255 0 0");
    glow(reach * TOWNS_REACH, "0 110 0");
    pen.restore();
  }
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  return texture;
}

/** The ground's colour as its square root, which keeps the dark sea smooth; how much is land in the last part. */
const GROUND = /* glsl */ `
  uniform sampler2D coasts;
  varying vec2 spot;

  float around(vec2 place, vec2 middle, vec2 reach) {
    vec2 away = (place - middle) / reach;
    return exp(-dot(away, away));
  }

  float deserts(vec2 place) {
    float africa = max(around(place, vec2(8, 23), vec2(30, 8.5)), around(place, vec2(18, -24), vec2(6, 7)));
    float asia = max(max(around(place, vec2(47, 24), vec2(11, 9)), around(place, vec2(95, 41), vec2(20, 6))), around(place, vec2(62, 31), vec2(11, 7)));
    float americas = max(around(place, vec2(-111, 34), vec2(8, 8)), around(place, vec2(-69, -28), vec2(4, 16)));
    float australia = around(place, vec2(133, -25), vec2(15, 7));
    return max(max(africa, asia), max(americas, australia));
  }

  vec3 landColour(vec3 way, vec2 place) {
    float rough = layered(way * 24.0, 6);
    float fine = layered(way * 130.0, 4);
    float cold = abs(place.y) + (layered(way * 7.0, 5) - 0.48) * 22.0;
    vec3 forest = mix(vec3(0.045, 0.085, 0.028), vec3(0.085, 0.115, 0.045), rough);
    vec3 field = mix(vec3(0.13, 0.145, 0.07), vec3(0.20, 0.18, 0.10), fine);
    vec3 sand = mix(vec3(0.44, 0.33, 0.20), vec3(0.30, 0.20, 0.12), smoothstep(0.4, 0.68, rough));
    vec3 tundra = mix(vec3(0.15, 0.145, 0.10), vec3(0.22, 0.20, 0.16), rough);
    vec3 colour = mix(forest, field, smoothstep(12.0, 34.0, cold) * smoothstep(0.35, 0.6, rough + 0.08));
    colour = mix(colour, forest * 1.15, smoothstep(46.0, 54.0, cold) * 0.8);
    colour = mix(colour, tundra, smoothstep(58.0, 67.0, cold));
    colour = mix(colour, sand, smoothstep(0.28, 0.72, deserts(place) + (rough - 0.48) * 0.7));
    float greenland = around(place, vec2(-41, 73), vec2(16, 10)) * 1.9 - 0.3;
    float ice = max(smoothstep(74.0, 79.0, cold), max(greenland, step(place.y, -62.0)));
    return mix(colour * (0.72 + 0.6 * fine), vec3(0.80, 0.83, 0.87) * (0.85 + 0.2 * rough), clamp(ice, 0.0, 1.0));
  }

  void main() {
    vec3 way = directionOf(spot);
    vec2 place = vec2((spot.x - 0.5) * 360.0, (spot.y - 0.5) * 180.0);
    vec2 bays = (vec2(layered(way * 14.0, 5), layered(way * 14.0 + 7.0, 5)) - 0.48) * vec2(0.011, 0.018);
    vec2 inlets = (vec2(layered(way * 60.0, 4), layered(way * 60.0 + 3.0, 4)) - 0.47) * vec2(0.0035, 0.006);
    float coast = texture2D(coasts, spot + bays + inlets).r;
    float land = smoothstep(0.42, 0.56, coast + (layered(way * 110.0, 4) - 0.47) * 0.22);
    vec3 sea = mix(vec3(0.006, 0.020, 0.048), vec3(0.012, 0.055, 0.085), smoothstep(0.02, 0.46, coast));
    sea = mix(sea, vec3(0.55, 0.60, 0.65), smoothstep(77.0, 83.0, abs(place.y)));
    gl_FragColor = vec4(sqrt(mix(sea, landColour(way, place), land)), land);
  }
`;

/** How cloudy, how peopled, and how high. */
const OVER = /* glsl */ `
  uniform sampler2D coasts, cities;
  varying vec2 spot;

  float cloudsAt(vec3 way, float latitude) {
    vec3 wind = vec3(layered(way * 2.6 + 1.0, 5), layered(way * 2.6 + 5.0, 5), layered(way * 2.6 + 9.0, 5)) - 0.48;
    vec3 blown = way * vec3(1.0, 1.7, 1.0) + wind * 1.35;
    float rain = 0.10 * exp(-pow((latitude - 4.0) / 9.0, 2.0)) + 0.13 * exp(-pow((abs(latitude) - 54.0) / 15.0, 2.0));
    float dry = 0.11 * exp(-pow((abs(latitude) - 24.0) / 10.0, 2.0));
    return smoothstep(0.45, 0.76, layered(blown * 3.1, 7) * 0.72 + layered(blown * 9.0 + wind * 4.0, 6) * 0.36 + rain - dry - 0.035);
  }

  /** The cities where they are, and between them towns, more of them by the sea. */
  float townsAt(vec3 way, float coast, float land) {
    vec2 near = texture2D(cities, spot).rg;
    float towns = smoothstep(0.46, 0.76, layered(way * 60.0, 6));
    float shore = land * smoothstep(0.95, 0.55, coast);
    float country = near.g * land * (0.10 + 0.65 * towns + 0.20 * shore);
    return min(max(near.r, country), 1.0);
  }

  void main() {
    vec3 way = directionOf(spot);
    float latitude = (spot.y - 0.5) * 180.0;
    float coast = texture2D(coasts, spot).r;
    float land = smoothstep(0.4, 0.7, coast);
    float ridges = pow(1.0 - abs(layered(way * 19.0, 7) * 2.0 - 0.96), 3.0) * land;
    gl_FragColor = vec4(cloudsAt(way, latitude), townsAt(way, coast, land), ridges, 1.0);
  }
`;

const MILKY_WAY = /* glsl */ `
  varying vec2 spot;

  void main() {
    vec3 way = directionOf(spot);
    vec3 pole = normalize(vec3(0.42, 0.80, -0.43));
    vec3 middle = normalize(vec3(0.25, 0.35, -1.0));
    float height = asin(clamp(dot(way, pole), -1.0, 1.0));
    vec3 along = normalize(way - pole * dot(way, pole));
    float near = 0.5 + 0.5 * dot(along, normalize(middle - pole * dot(middle, pole)));
    float clumps = layered(way * 5.0, 7);
    float band = exp(-pow((height + (clumps - 0.48) * 0.13) / mix(0.10, 0.21, pow(near, 3.0)), 2.0));
    float dust = smoothstep(0.40, 0.66, layered(way * 8.0 + 3.0, 7) + 0.20 * exp(-pow(height / 0.045, 2.0)));
    float light = band * (0.35 + 1.1 * clumps) * (1.0 - 0.86 * dust * exp(-pow(height / 0.13, 2.0))) * (0.3 + 0.9 * near * near);
    vec3 colour = mix(vec3(0.62, 0.70, 0.86), vec3(1.0, 0.88, 0.72), near * near * band);
    gl_FragColor = vec4(colour * light * 0.115 * (0.55 + 0.9 * layered(way * 21.0 + 2.0, 6)), 1.0);
  }
`;

const EVERYWHERE = /* glsl */ `
  varying vec2 spot;
  void main() {
    spot = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

type Size = { width: number; height: number };

/** A picture a shader draws once, kept on the graphics card. */
function drawnOnce(renderer: WebGLRenderer, { width, height }: Size, shader: string, type: TextureDataType, given: Record<string, Texture> = {}): WebGLRenderTarget {
  const target = new WebGLRenderTarget(width, height, { type, depthBuffer: false, wrapS: RepeatWrapping, minFilter: LinearFilter });
  const uniforms = Object.fromEntries(Object.entries(given).map(([name, value]) => [name, { value }]));
  const stone = new ShaderMaterial({ uniforms, vertexShader: EVERYWHERE, fragmentShader: NOISE + MAP + shader, depthTest: false });
  const sheet = new Mesh(new PlaneGeometry(2, 2), stone);
  const scene = new Scene().add(sheet);
  renderer.setRenderTarget(target);
  renderer.render(scene, new OrthographicCamera());
  renderer.setRenderTarget(null);
  sheet.geometry.dispose();
  stone.dispose();
  return target;
}

/** The maps, and what lets them go. */
export type Maps = { ground: Texture; over: Texture; milkyWay: Texture; end: () => void };

export function mapsOf(renderer: WebGLRenderer): Maps {
  const coasts = coastMap();
  const cities = cityMap();
  const ground = drawnOnce(renderer, EARTH, GROUND, UnsignedByteType, { coasts });
  const over = drawnOnce(renderer, EARTH, OVER, UnsignedByteType, { coasts, cities });
  const milkyWay = drawnOnce(renderer, STARS, MILKY_WAY, HalfFloatType);
  coasts.dispose();
  cities.dispose();
  return { ground: ground.texture, over: over.texture, milkyWay: milkyWay.texture, end: () => [ground, over, milkyWay].forEach((one) => one.dispose()) };
}
