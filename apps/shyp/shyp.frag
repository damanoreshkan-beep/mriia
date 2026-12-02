#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
out vec4 o;
uniform vec2 res; uniform float time; uniform float seed;
uniform vec4 ink; uniform vec4 vary; uniform vec4 env;
uniform vec4 points[8]; uniform float pointCount;
uniform usampler2D buf; uniform vec2 bufSize;

const float PI = 3.14159265;
const vec3 WHITE = vec3(0.96, 0.97, 0.98);
const vec3 MINT = vec3(0.55, 1.0, 0.86);
const vec3 PAPER = vec3(0.965, 0.957, 0.933);
const vec2 AX[13] = vec2[13](vec2(0,0), vec2(1,-1), vec2(1,0), vec2(0,1), vec2(-1,1), vec2(-1,0), vec2(0,-1),
                            vec2(1,-2), vec2(2,-1), vec2(1,1), vec2(-1,2), vec2(-2,1), vec2(-1,-1));
const vec3 TINT[4] = vec3[4](vec3(0.97, 0.98, 1.0), vec3(0.6, 1.0, 0.88), vec3(0.82, 0.9, 1.0), vec3(0.84, 0.8, 1.0));

float b8(int x, int y) {
  if (bufSize.x < 1.0) return 0.0;
  return float(texelFetch(buf, ivec2(clamp(x, 0, 255), y), 0).r) / 255.0;
}
float hash(float n) { return fract(sin(n * 127.1 + seed * 311.7) * 43758.5453); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed) * 43758.5453); }
float hexd(vec2 p) { p = abs(p); return max(p.x, 0.5 * p.x + 0.8660254 * p.y); }

vec2 hexCell(vec2 p, float r) {
  vec2 q = vec2((0.5773503 * p.x - 0.3333333 * p.y) / r, 0.6666667 * p.y / r);
  vec3 c = vec3(q.x, q.y, -q.x - q.y);
  vec3 rc = floor(c + 0.5);
  vec3 d = abs(rc - c);
  if (d.x > d.y && d.x > d.z) rc.x = -rc.y - rc.z; else if (d.y > d.z) rc.y = -rc.x - rc.z;
  return vec2(r * 1.7320508 * (rc.x + rc.y * 0.5), r * 1.5 * rc.y);
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y);
  vec2 uv = px / res;
  float H = res.y;
  vec2 C = ink.xy * res;
  float s = max(ink.z * H, 4.0);
  float kick = clamp(vary.w, 0.0, 1.0);
  float low = vary.x, mid = vary.y, high = vary.z;
  vec3 col = vec3(0.0);

  float micro = 7.0 * max(1.0, res.x / 420.0);
  vec2 mc = hexCell(px, micro);
  float md = hexd(px - mc) / (micro * 0.8660254);
  float lattice = smoothstep(0.86, 0.98, md);
  float near = exp(-length(px - C) / (s * 5.0));
  col += vec3(0.5, 1.0, 0.85) * lattice * (0.025 + 0.06 * near * (0.4 + low) + 0.05 * kick * near);

  vec2 p = (px - C) / s;
  float r = length(p);
  float a = abs(atan(p.x, -p.y));
  const float N = 34.0;
  float spikes = 0.0, glow = 0.0;
  for (int j = -1; j <= 1; j++) {
    float k = floor(a / PI * N) + float(j);
    if (k < 0.0 || k >= N) continue;
    float ac = (k + 0.5) / N * PI;
    float band = b8(int(6.0 + k * 6.6), 0);
    float hk = hash(k);
    float len = 0.75 + pow(band, 2.2) * (1.6 + 2.6 * hk) + kick * (0.35 + 0.5 * hash(k + 3.0)) + hk * 0.45;
    float base = 0.07 + 0.07 * hash(k + 9.0);
    float t = clamp((r - 0.35) / len, 0.0, 1.0);
    float w = base * pow(1.0 - t, 1.35) * (r - 0.35 > len ? 0.0 : 1.0);
    float d = abs(a - ac) * r;
    spikes = max(spikes, smoothstep(w, w - 1.6 / s, d) * step(0.35, r));
    glow += exp(-max(d - w, 0.0) * s / 7.0) * step(0.35, r) * step(r, 0.35 + len) * 0.12 * (0.3 + band);
    float k2 = k + 0.5;
    float ac2 = (k2 + 0.5) / N * PI;
    float band2 = b8(int(130.0 + k * 3.5), 0);
    float len2 = 0.55 + pow(band2, 1.8) * (1.2 + 2.2 * hash(k2 * 7.3)) + hash(k2 * 3.1) * 0.5;
    float w2 = 0.03 * pow(1.0 - clamp((r - 0.4) / len2, 0.0, 1.0), 2.0) * (r - 0.4 > len2 ? 0.0 : 1.0);
    spikes = max(spikes, 0.7 * smoothstep(w2, w2 - 1.2 / s, abs(a - ac2) * r) * step(0.4, r));
  }
  col += WHITE * spikes * (0.82 + 0.18 * kick) + MINT * min(glow, 1.0) * 0.5;

  float ring = abs(r - (1.3 + (1.0 - kick) * 6.5));
  col += MINT * exp(-ring * s / 3.0) * kick * kick * 0.55;

  for (int i = 0; i < 13; i++) {
    vec2 c = C + s * vec2(1.7320508 * (AX[i].x + AX[i].y * 0.5), 1.5 * AX[i].y);
    float hd = hexd(px - c) / (s * 0.8660254);
    if (hd > 1.25) continue;
    float on = b8(i * 4, 2), hit = b8(i * 4 + 1, 2), ready = b8(i * 4 + 2, 2);
    int g = int(b8(i * 4 + 3, 2) * 3.0 + 0.5);
    vec3 tint = TINT[clamp(g, 0, 3)];
    float edgeW = 1.4 / (s * 0.8660254);
    float inside = 1.0 - smoothstep(0.9 - edgeW, 0.9, hd);
    float edge = smoothstep(0.9 - edgeW * 2.0, 0.9 - edgeW * 0.5, hd) * (1.0 - smoothstep(0.9 - edgeW * 0.5, 0.9 + edgeW, hd));
    float halo = exp(-max(hd - 0.9, 0.0) * 9.0) * step(0.9, hd);
    float scan = 0.5 + 0.5 * sin((px.y - c.y) * 0.9 - time * 3.0);
    float load = ready > 0.5 ? 1.0 : 0.35 + 0.25 * sin(time * 4.0 + float(i));
    vec3 offc = vec3(0.012) + tint * 0.035 * scan * load;
    vec3 onc = tint * (0.9 + 0.1 * hit) - vec3(0.07) * smoothstep(0.35, 0.9, hd);
    col = mix(col, mix(offc, onc, on), inside * (0.9 + 0.1 * on));
    col += tint * edge * (0.22 * load + 0.7 * on);
    col += tint * halo * on * (0.25 + 0.5 * hit);
  }

  float laneTop = 0.115, laneH = 0.0205, laneGap = 0.004;
  for (int i = 0; i < 8; i++) {
    if (float(i) >= pointCount) break;
    vec4 L = points[i];
    float y0 = (laneTop + (laneH + laneGap) * L.y) * H;
    float h = laneH * H;
    float x0 = 0.07 * res.x, x1 = 0.93 * res.x;
    if (px.y < y0 || px.y > y0 + h || px.x < x0 || px.x > x1) continue;
    float u = (px.x - x0) / (x1 - x0);
    float amp = b8(int(u * 255.0), 3 + int(L.x + 0.5));
    float dy = abs(px.y - (y0 + h * 0.5)) / (h * 0.5);
    float wave = smoothstep(amp + 0.06, amp - 0.02, dy);
    float played = step(u, L.z);
    vec3 wc = mix(MINT * 0.42, WHITE, played);
    float head = exp(-abs(u - L.z) * (x1 - x0) / 1.5);
    float frame = smoothstep(1.2, 0.0, min(min(px.y - y0, y0 + h - px.y), min(px.x - x0, x1 - px.x)));
    col = mix(col, wc, wave * L.w);
    col += WHITE * head * L.w * 0.9 + MINT * frame * 0.18 * L.w;
  }

  float sy = 0.338 * H;
  float fx = uv.x * 255.0;
  float i0 = floor(fx);
  float v0 = (b8(int(i0), 1) - 0.5) * 2.0, v1 = (b8(int(i0) + 1, 1) - 0.5) * 2.0;
  float sv = mix(v0, v1, fx - i0);
  float slope = (v1 - v0) * 0.028 * H / (res.x / 255.0);
  float sdy = abs(px.y - (sy + sv * 0.028 * H)) / sqrt(1.0 + slope * slope);
  col += WHITE * (smoothstep(1.6, 0.4, sdy) * 0.85 + exp(-sdy / 5.0) * 0.12 * (0.4 + mid));

  float grain = hash2(floor(px) + fract(time * 7.0) * 100.0) - 0.5;
  col += grain * 0.035;
  col *= 1.0 - 0.06 * step(0.5, fract(px.y / 3.0));
  vec2 vq = uv - 0.5;
  col *= 1.0 - 0.55 * dot(vq, vq) * 1.6;
  col = clamp(col, 0.0, 1.0);

  float lum = max(col.r, max(col.g, col.b));
  vec3 hue = col / max(lum, 1e-4);
  vec3 inkc = vec3(0.06) + (hue - vec3(min(hue.r, min(hue.g, hue.b)))) * 0.6;
  vec3 light = mix(PAPER, inkc, clamp(lum * 1.1, 0.0, 1.0));
  o = vec4(mix(col, light, clamp(env.x, 0.0, 1.0)), 1.0);
}
