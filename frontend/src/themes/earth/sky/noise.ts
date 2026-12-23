// What every picture of the sky is made with: a smooth random field, and the way from a point of a
// flat map of a ball to a direction from its middle, and back.
export const NOISE = /* glsl */ `
  float scattered(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)) * 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float smoothField(vec3 p) {
    vec3 cell = floor(p);
    vec3 f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec4 near = vec4(scattered(cell), scattered(cell + vec3(1, 0, 0)), scattered(cell + vec3(0, 1, 0)), scattered(cell + vec3(1, 1, 0)));
    vec4 far = vec4(scattered(cell + vec3(0, 0, 1)), scattered(cell + vec3(1, 0, 1)), scattered(cell + vec3(0, 1, 1)), scattered(cell + vec3(1, 1, 1)));
    vec4 deep = mix(near, far, f.z);
    vec2 across = mix(deep.xz, deep.yw, f.x);
    return mix(across.x, across.y, f.y);
  }

  const mat3 TURNED = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);

  /** The field on itself, each layer finer and fainter than the one before. */
  float layered(vec3 p, int layers) {
    float strength = 0.5;
    float sum = 0.0;
    for (int n = 0; n < 8; n++) {
      if (n >= layers) break;
      sum += strength * smoothField(p);
      p = TURNED * p * 2.03;
      strength *= 0.5;
    }
    return sum;
  }
`;

export const MAP = /* glsl */ `
  const float PI = 3.14159265;

  vec3 directionOf(vec2 spot) {
    float east = (spot.x - 0.5) * 2.0 * PI;
    float north = (spot.y - 0.5) * PI;
    return vec3(cos(north) * sin(east), sin(north), cos(north) * cos(east));
  }

  vec2 spotOf(vec3 way) {
    return vec2(atan(way.x, way.z) / (2.0 * PI) + 0.5, asin(clamp(way.y, -1.0, 1.0)) / PI + 0.5);
  }
`;
