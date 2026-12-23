// The Earth, its air, the sun and the Milky Way, in one pass over the whole picture: for each pixel
// the way it looks, and what lies that way. The Earth is a ball of radius one round its own middle.
import { MAP, NOISE } from "./noise";

/** The sunlight that reaches the ground, redder the lower the sun stands. */
const SUNLIGHT = /* glsl */ `
  vec3 sunlight(float height) {
    return exp(-vec3(0.05, 0.15, 0.34) * 0.36 / (max(height, 0.0) + 0.055)) * vec3(1.0, 0.98, 0.95);
  }
`;

const EARTH = /* glsl */ `
  /** The ground's own slope, from the heights beside it. */
  vec3 slopeOf(vec3 up, vec2 place, float land) {
    vec2 step = vec2(2.0 / 4096.0, 4.0 / 4096.0);
    vec3 east = normalize(cross(turned * vec3(0.0, 1.0, 0.0), up));
    vec3 north = cross(up, east);
    float toEast = texture2D(over, place + vec2(step.x, 0.0)).b - texture2D(over, place - vec2(step.x, 0.0)).b;
    float toNorth = texture2D(over, place + vec2(0.0, step.y)).b - texture2D(over, place - vec2(0.0, step.y)).b;
    return normalize(up - (east * toEast + north * toNorth) * 1.5 * land);
  }

  /** Towns at night: single points of light, closer together and brighter where more people live. */
  vec3 townLights(vec3 way, float peopled) {
    if (peopled < 0.02) return vec3(0.0);
    float houses = smoothstep(0.80 - 0.34 * peopled, 0.98, smoothField(way * 3400.0));
    float streets = smoothstep(0.86 - 0.40 * peopled, 1.0, smoothField(way * 1500.0 + 9.0));
    float glow = peopled * peopled * 0.34;
    return mix(vec3(1.0, 0.58, 0.26), vec3(1.0, 0.86, 0.66), peopled) * (houses * 1.5 + streets * 1.3 + glow) * (0.45 + 1.6 * peopled);
  }

  vec3 earthAt(vec3 up, vec3 looking) {
    vec3 way = up * turned;
    vec2 place = spotOf(way);
    vec4 soil = texture2D(ground, place);
    vec3 above = texture2D(over, place).rgb;
    float height = dot(up, sun);
    vec3 light = sunlight(height);

    float fine = layered(way * 150.0, 4);
    float finest = layered(way * 430.0, 4);
    float puffs = layered(way * vec3(52.0, 70.0, 52.0) + 3.0, 5);
    float wisps = layered(way * vec3(210.0, 260.0, 210.0) + 7.0, 4);
    float cloud = smoothstep(0.17, 0.88, above.r + ((puffs - 0.47) + (wisps - 0.47) * 0.62) * (above.r * 0.8 + 0.10));
    float shade = texture2D(over, spotOf(normalize(up + sun * 0.010) * turned)).r;

    vec3 colour = soil.rgb * soil.rgb * (0.70 + 0.40 * fine) * (0.72 + 0.58 * finest);
    vec3 day = colour * light * max(dot(slopeOf(up, place, soil.a), sun), 0.0) * 3.3 * (1.0 - 0.55 * smoothstep(0.3, 0.8, shade));
    float glint = max(dot(up, normalize(sun - looking)), 0.0);
    day += light * (1.0 - soil.a) * (pow(glint, 700.0) * 0.22 + pow(glint, 90.0) * 0.025) * smoothstep(0.0, 0.15, height);
    vec3 white = vec3(0.93, 0.95, 1.0) * light * (max(height, 0.0) * 1.35 + 0.05 * smoothstep(-0.12, 0.1, height)) * (0.58 + 0.38 * puffs + 0.24 * wisps);
    vec3 seen = mix(day, white, cloud * 0.94);

    float night = 1.0 - smoothstep(-0.13, 0.05, height);
    seen += townLights(way, above.g) * night * (1.0 - cloud * 0.85);
    seen += vec3(0.016, 0.022, 0.038) * (0.35 + cloud * 1.5 + soil.a * 0.35) * night;

    float edge = 1.0 - max(dot(up, -looking), 0.0);
    seen = mix(seen, vec3(0.30, 0.47, 0.74) * smoothstep(-0.10, 0.42, height) * 0.92, pow(edge, 3.4) * 0.78);
    seen += vec3(0.05, 0.09, 0.17) * smoothstep(-0.05, 0.6, height) * 0.26;
    seen += vec3(1.0, 0.36, 0.12) * exp(-pow((height - 0.015) / 0.075, 2.0)) * pow(edge, 2.4) * 0.13;
    return 1.0 - exp(-seen * 1.35);
  }
`;

const AIR = /* glsl */ `
  /** The thin air past the Earth's edge: how much, and its colour. */
  vec4 airAt(vec3 nearest, float height, vec3 looking) {
    float lit = dot(nearest, sun);
    float day = smoothstep(-0.20, 0.22, lit);
    float toward = 1.0 + 1.3 * pow(max(dot(looking, sun), 0.0), 9.0);
    float thick = (exp(-height / 0.0040) * 0.80 + exp(-height / 0.013) * 0.11) * day * toward;
    vec3 colour = mix(vec3(0.95, 0.45, 0.20), vec3(0.36, 0.55, 0.86), smoothstep(-0.10, 0.16, lit + height * 7.0));
    // The air glows faintly by itself, so the Earth has an edge at night too.
    vec3 glow = vec3(0.10, 0.16, 0.20) * exp(-height / 0.010) * 0.30;
    return vec4(1.0 - exp(-colour * thick * 1.05) + glow * (1.0 - day), min(thick, 1.0));
  }
`;

const SUN = /* glsl */ `
  vec3 sunAt(vec3 looking) {
    float away = acos(clamp(dot(looking, agent), -1.0, 1.0));
    vec3 disc = vec3(1.0, 0.985, 0.955) * (exp(-pow(away / 0.0074, 4.0)) * 1.6 + exp(-away / 0.0075) * 1.15);
    return disc + vec3(1.0, 0.91, 0.79) * (exp(-away / 0.026) * 0.30 + exp(-away / 0.105) * 0.075);
  }
`;

const MAIN = /* glsl */ `
  float grain(vec2 pixel) {
    return fract(sin(dot(pixel, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  }

  void main() {
    vec3 looking = normalize(eye * vec3((spot * 2.0 - 1.0) * lens, -1.0));
    float along = dot(from, looking);
    float distance = sqrt(max(dot(from, from) - along * along, 0.0));
    vec3 nearest = normalize(from - looking * along);
    float ahead = step(along, 0.0);
    float onEarth = ahead * (1.0 - smoothstep(1.0 - pixel, 1.0 + pixel, distance));

    vec3 colour = texture2D(milkyWay, spotOf(looking)).rgb;
    if (ahead > 0.5 && distance < 1.16) {
      vec4 air = airAt(nearest, max(distance - 1.0, 0.0), looking);
      colour = colour * (1.0 - air.a) + air.rgb;
    }
    if (onEarth > 0.0) {
      vec3 up = normalize(from + looking * (-along - sqrt(max(1.0 - distance * distance, 0.0))));
      colour = mix(colour, earthAt(up, looking), onEarth);
    }
    colour += sunAt(looking) * agentShown * (1.0 - onEarth);
    gl_FragColor = vec4(colour * shown + grain(gl_FragCoord.xy) / 255.0, 1.0);
  }
`;

const GIVEN = /* glsl */ `
  varying vec2 spot;
  /** The maps (ground.ts). */
  uniform sampler2D ground, over, milkyWay;
  /** The way you look, and the Earth's own turn. */
  uniform mat3 eye, turned;
  /** Half the picture, and one pixel of it, as you see them. */
  uniform vec2 lens;
  uniform float pixel;
  /** Where you are from the Earth's middle, the way to the sun, and the way to the agent, which is a sun of its own. */
  uniform vec3 from, sun, agent;
  uniform float agentShown, shown;
`;

export const BACKDROP = {
  vertex: /* glsl */ `
    varying vec2 spot;
    void main() {
      spot = uv;
      gl_Position = vec4(position.xy, 1.0, 1.0);
    }
  `,
  fragment: GIVEN + NOISE + MAP + SUNLIGHT + EARTH + AIR + SUN + MAIN,
};
