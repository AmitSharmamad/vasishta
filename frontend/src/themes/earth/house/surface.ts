// How a surface of the house is lit. The light was worked out ray by ray beforehand and is saved for
// every surface: the open sky, what the sun throws back from each side, and the lamps. They are kept
// apart, so any hour is some of each. Only the sun itself and Vasishta's light shine live.
import { Color, MeshStandardMaterial, ShaderChunk, Vector2, Vector3, type CubeTexture, type Texture } from "three";
import { WINDOW_HEAD, type RoomName, ROOMS } from "./plan";

/** How much of each light there is now; every surface reads these. */
export const light = {
  sky: { value: new Color(1, 1, 1) },
  /** What the sun throws back from the east, the south and the west. */
  sides: { value: new Vector3() },
  lamps: { value: 0 },
  evening: { value: 0 },
  mirrored: { value: 0 },
  /** The lights of two more chats: where each is, and how strongly it shines. */
  otherAt: { value: [new Vector3(), new Vector3()] },
  otherGlow: { value: [new Vector3(), new Vector3()] },
};

/** A room's saved light: a picture for each, how bright its brightest dot is, and how bright a usual one. */
export type SavedLight = { sky: Texture; east: Texture; south: Texture; west: Texture; lamps: Texture; tops: Record<Kind, number>; usual: { day: number; evening: number } };
export type Kind = "sky" | "east" | "south" | "west" | "lamps";
/** The room as its own brass and floor mirror it, by day and by evening. */
export type Mirrors = { day: { value: CubeTexture | null }; evening: { value: CubeTexture | null } };

/** What the file says of a surface (rooms.ts). */
export type Looks = { colour: string; roughness: number; metalness: number; both: boolean; glow: string | null; map: Texture | null; bumps: Texture | null };

/** Where most of a room's light comes from, by day and by evening, so that a surface's grain shows in saved light too. */
const FROM: Record<RoomName, [Vector3, Vector3]> = {
  study: [new Vector3(8.9, 1.8, -2.6), new Vector3(6.3, 1.2, -4.6)],
  living: [new Vector3(-2, 1.8, 5.5), new Vector3(-2, 2, 2)],
};

/** The mirrors are 512 dots a side, and kept in ever blurrier copies. */
export const MIRROR_SIZE = 512;
const MIRROR_BLURS = Math.log2(MIRROR_SIZE) - 3;

const DECLARED = /* glsl */ `
  varying vec3 vPlace;
  uniform sampler2D eastMap, southMap, westMap, lampMap;
  uniform samplerCube mirrorDay, mirrorEvening;
  uniform vec3 skyNow, sidesNow, sideTops, fromDay, fromEvening, boxLow, boxHigh, boxMiddle;
  uniform vec3 otherAt[2], otherGlow[2];
  uniform float skyTop, lampTop, lampsNow, eveningNow, mirrored, openDay, openEvening;
  float blurOf(float rough) { return ${MIRROR_BLURS.toFixed(1)} * rough * (2.0 - rough); }
`;

/** Saved light is stored in steps of equal share, so dark corners have as many as bright ones; here it is opened again. */
const OPENED = /* glsl */ `
  vec3 savedIn(sampler2D map) { return (exp2(texture2D(map, vLightMapUv).rgb * 12.0) - 1.0) / 4095.0; }
`;

const SAVED = /* glsl */ `
  vec3 saved = savedIn(lightMap) * skyTop * skyNow + savedIn(lampMap) * lampTop * lampsNow;
  if (sidesNow.x > 0.001) saved += savedIn(eastMap) * sideTops.x * sidesNow.x;
  if (sidesNow.y > 0.001) saved += savedIn(southMap) * sideTops.y * sidesNow.y;
  if (sidesNow.z > 0.001) saved += savedIn(westMap) * sideTops.z * sidesNow.z;
  // A bump that leans to the light is a little brighter than one that leans away.
  vec3 toLight = normalize((viewMatrix * vec4(mix(fromDay, fromEvening, eveningNow), 1.0)).xyz + vViewPosition);
  irradiance += PI * saved * clamp(1.0 + 0.9 * dot(normal - nonPerturbedNormal, toLight), 0.35, 1.8);

  vec3 mirrorWay = normalize(mix(reflect(-geometryViewDir, geometryNormal), geometryNormal, pow4(material.roughness)));
  mirrorWay = transformDirectionByInverseViewMatrix(mirrorWay, viewMatrix);
  // The mirrored room is a box: a reflection is looked up where it meets the box's side.
  vec3 toSides = max((boxHigh - vPlace) / mirrorWay, (boxLow - vPlace) / mirrorWay);
  vec3 meets = vPlace + mirrorWay * max(0.0, min(min(toSides.x, toSides.y), toSides.z)) - boxMiddle;
  float blur = blurOf(material.roughness);
  vec3 mirror = mix(textureLod(mirrorDay, meets, blur).rgb * skyNow.g, textureLod(mirrorEvening, meets, blur).rgb, eveningNow);
  // A corner that gets little light mirrors little of it, and paper hardly mirrors at all.
  float open = smoothstep(0.0, 1.0, dot(saved, vec3(0.3, 0.6, 0.1)) / max(1e-4, mix(openDay, openEvening, eveningNow)));
  radiance += mirror * mirrored * mix(0.25, 1.0, open) * mix(1.0, 0.35, smoothstep(0.5, 0.9, material.roughness));

  for (int i = 0; i < 2; i++) {
    if (otherGlow[i].r + otherGlow[i].b < 1e-5) continue;
    vec3 way = otherAt[i] - vPlace;
    float far = dot(way, way);
    vec3 facing = transformDirectionByInverseViewMatrix(geometryNormal, viewMatrix);
    irradiance += otherGlow[i] * max(0.0, dot(facing, way)) / (far * sqrt(far) + 0.004);
  }
`;

/** Live light, only where it can fall: no shadow is worked out for a side that looks away from the lamp,
 *  for a lamp that is out, or for the sun above the windows, where its rays never come. */
const REACHES = "directLight.visible = directLight.visible && dot(directLight.color, vec3(1.0)) > 1e-6 && dot(geometryNormal, directLight.direction) > 0.0;";
const SUN_IS_READ = "getDirectionalLightInfo( directionalLight, directLight );";
const LAMP_IS_READ = "getPointLightInfo( pointLight, geometryPosition, directLight );";
const FALLS = "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";
const LIVE = ShaderChunk.lights_fragment_begin
  .replace(SUN_IS_READ, `${SUN_IS_READ}\ndirectLight.color *= step(vPlace.y, ${WINDOW_HEAD.toFixed(2)});\n${REACHES}`)
  .replace(LAMP_IS_READ, `${LAMP_IS_READ}\n${REACHES}`)
  .replaceAll(FALLS, `if (directLight.visible) { ${FALLS} }`);

/** How much of a room's usual light a corner needs to mirror fully. */
const OPEN = 0.9;
const BUMPS = 0.6;

export function surfaceOf(room: RoomName, { colour, roughness, metalness, both, glow, map, bumps }: Looks, saved: SavedLight, mirrors: Mirrors): MeshStandardMaterial {
  const stone = new MeshStandardMaterial({ color: colour, roughness, metalness, side: both ? 2 : 0, shadowSide: 2, map, normalMap: bumps, normalScale: new Vector2(BUMPS, BUMPS), lightMap: saved.sky });
  // A lamp's shade shines by itself, as much as the lamps do (house.ts).
  if (glow) stone.emissive.set(glow);
  const { low, high, middle } = ROOMS[room];
  const [fromDay, fromEvening] = FROM[room];
  stone.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      eastMap: { value: saved.east }, southMap: { value: saved.south }, westMap: { value: saved.west }, lampMap: { value: saved.lamps },
      skyTop: { value: saved.tops.sky }, sideTops: { value: new Vector3(saved.tops.east, saved.tops.south, saved.tops.west) }, lampTop: { value: saved.tops.lamps },
      skyNow: light.sky, sidesNow: light.sides, lampsNow: light.lamps, eveningNow: light.evening, mirrored: light.mirrored,
      otherAt: light.otherAt, otherGlow: light.otherGlow,
      mirrorDay: mirrors.day, mirrorEvening: mirrors.evening,
      fromDay: { value: fromDay }, fromEvening: { value: fromEvening },
      boxLow: { value: new Vector3(low.x, low.y, low.z) }, boxHigh: { value: new Vector3(high.x, high.y, high.z) }, boxMiddle: { value: new Vector3(middle.x, middle.y, middle.z) },
      openDay: { value: saved.usual.day * OPEN }, openEvening: { value: saved.usual.evening * OPEN },
    });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPlace;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${DECLARED}`)
      .replace("#include <lightmap_pars_fragment>", `#include <lightmap_pars_fragment>\n${OPENED}`)
      .replace("#include <lights_fragment_begin>", LIVE)
      .replace("#include <lights_fragment_maps>", SAVED);
  };
  return stone;
}
