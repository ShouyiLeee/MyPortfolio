/** Shared GLSL snippets. Everything here targets WebGL2 (integer hashing). */

export const NOISE = /* glsl */ `
/* Always 0. An opaque loop bound keeps Direct3D from unrolling every octave,
   which would turn a sub-second compile into minutes. */
uniform int uZero;
uvec3 pcg3d(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 hash33(vec3 p) {
  return vec3(pcg3d(uvec3(ivec3(p) + 65536))) * (1.0 / 4294967295.0);
}
float gnoise(vec3 p) {
  vec3 i = floor(p), f = p - i;
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define G(o) dot(hash33(i + o) * 2.0 - 1.0, f - o)
  return mix(
    mix(mix(G(vec3(0,0,0)), G(vec3(1,0,0)), u.x), mix(G(vec3(0,1,0)), G(vec3(1,1,0)), u.x), u.y),
    mix(mix(G(vec3(0,0,1)), G(vec3(1,0,1)), u.x), mix(G(vec3(0,1,1)), G(vec3(1,1,1)), u.x), u.y),
    u.z);
}
float fbm(vec3 p, int octaves) {
  float sum = 0.0, amp = 0.5;
  for (int i = 0; i < octaves + uZero; i++) {
    sum += amp * gnoise(p);
    p = p.zxy * 2.03 + 17.17;
    amp *= 0.5;
  }
  return sum;
}
float ridged(vec3 p, int octaves) {
  float sum = 0.0, amp = 0.5, weight = 1.0;
  for (int i = 0; i < octaves + uZero; i++) {
    float n = 1.0 - abs(gnoise(p)) * 1.6;
    n = clamp(n * n, 0.0, 1.0) * weight;
    weight = clamp(n * 1.6, 0.0, 1.0);
    sum += n * amp;
    p = p.yzx * 2.07 + 9.31;
    amp *= 0.5;
  }
  return sum;
}
vec3 fbm3(vec3 p, int octaves) {
  return vec3(fbm(p + 11.3, octaves), fbm(p + 37.9, octaves), fbm(p + 71.7, octaves));
}
`;

export const SPHERE = /* glsl */ `
vec2 raySphere(vec3 ro, vec3 rd, float r) {
  float b = dot(ro, rd);
  float d = b * b - dot(ro, ro) + r * r;
  if (d < 0.0) return vec2(1e9, -1e9);
  d = sqrt(d);
  return vec2(-b - d, -b + d);
}
`;

/** Optical depth towards the sun (Schüler's Chapman approximation). */
export const CHAPMAN = /* glsl */ `
float chapman(float X, float h, float mu) {
  float c = sqrt(X + h);
  if (mu >= 0.0) return c / (c * mu + 1.0) * exp(-h);
  float x0 = sqrt(max(1.0 - mu * mu, 0.0)) * (X + h);
  return 2.0 * sqrt(x0) * exp(min(X - x0, 12.0)) - c / (1.0 - c * mu) * exp(-h);
}
`;

export const RING = /* glsl */ `
float rhash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float rnoise(float x) { float i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f); return mix(rhash(i), rhash(i + 1.0), f); }
/* t: 0 inner edge .. 1 outer edge */
float ringDensity(float t) {
  if (t <= 0.0 || t >= 1.0) return 0.0;
  float d = 0.55 * rnoise(t * 14.0) + 0.3 * rnoise(t * 47.0 + 3.0) + 0.22 * rnoise(t * 160.0 + 9.0);
  d = smoothstep(0.18, 0.85, d);
  d *= 1.0 - 0.96 * smoothstep(0.012, 0.0, abs(t - 0.63) - 0.022);
  d *= 1.0 - 0.8 * smoothstep(0.004, 0.0, abs(t - 0.87) - 0.004);
  d *= smoothstep(0.0, 0.16, t) * smoothstep(1.0, 0.97, t);
  return d;
}
`;
