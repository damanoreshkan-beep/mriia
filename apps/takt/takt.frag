#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
out vec4 o;
uniform vec2 res; uniform float time; uniform float seed;
uniform vec4 ink; uniform vec4 vary; uniform vec4 env;
uniform vec4 points[8]; uniform float pointCount;
uniform usampler2D buf; uniform vec2 bufSize;
uniform sampler2D cam; uniform vec2 camAspect;
uniform sampler2D tex2; uniform vec2 tex2Aspect;
const float TAU = 6.2831853;
const float PI = 3.14159265;
float ASPECT = 1.0;
float b8(int x, int y){ if (bufSize.x < 1.0) return 0.0; return float(texelFetch(buf, ivec2(clamp(x, 0, 255), y), 0).r)/255.0; }
float row(float u, int y){ float x = clamp(u, 0.0, 1.0)*254.0; float i = floor(x); return mix(b8(int(i), y), b8(int(i) + 1, y), x - i); }
float spec(float u){ return row(u, 0); }
float wave(float u){ return (row(u, 1) - 0.5)*2.0; }
float hexd(vec2 p){ p = abs(p); return max(p.x, 0.5*p.x + 0.8660254*p.y); }
vec2 hexCell(vec2 p, float r){
  vec2 q = vec2((0.5773503*p.x - 0.3333333*p.y)/r, 0.6666667*p.y/r);
  vec3 c = vec3(q.x, q.y, -q.x - q.y); vec3 rc = floor(c + 0.5); vec3 d = abs(rc - c);
  if (d.x > d.y && d.x > d.z) rc.x = -rc.y - rc.z; else if (d.y > d.z) rc.y = -rc.x - rc.z;
  return vec2(r*1.7320508*(rc.x + rc.y*0.5), r*1.5*rc.y);
}
const mat2 R = mat2(0.86, 0.51, -0.51, 0.86);
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
vec2 hash2(vec2 p){ float h = hash(p); return vec2(h, hash(p + h + 7.1)); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*noise(p); p=R*p*2.0+vec2(1.7,9.2); a*=0.5; } return s; }
float fbm3(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<3;i++){ s+=a*noise(p); p=R*p*2.0+vec2(1.7,9.2); a*=0.5; } return s; }
vec3 hsv(float h, float s, float v){ h = points[6].x + fract(h)*points[6].y; vec3 k = abs(fract(h + vec3(0.0, 2.0/3.0, 1.0/3.0))*6.0 - 3.0); return v*mix(vec3(1.0), clamp(k - 1.0, 0.0, 1.0), s); }
vec3 grade(vec3 c){
  vec4 G = points[6], H = points[7];
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(luma), c, G.z);
  c = (c - 0.5)*points[5].w + 0.5;
  c *= G.w*H.yzw;
  return pow(clamp(c, 0.0, 1.0), vec3(1.0/H.x));
}
vec3 pal(float t, vec4 P){ vec3 a = hsv(P.x, P.z, 1.0), b = hsv(P.x + 0.25 + P.y, P.z, 1.0); return mix(a, b, smoothstep(0.3, 0.9, t)); }
float quant(float v, float n){ return floor(v*n + 0.5)/n; }
vec2 fold(vec2 p, float n){ float seg = TAU/n; float a = atan(p.y, p.x); a = mod(a, seg); a = abs(a - seg*0.5); return length(p)*vec2(cos(a), sin(a)); }

float field(int f, vec2 p, vec4 L, float zoom, float spin, float flick, float beat, float bar, float pulse){
  float s = L.x, w = L.y, n = L.z, q = L.w;
  if (f == 0) {
    vec2 d = vec2(zoom*0.35, -zoom*0.2);
    float a = fbm3(p*s + d);
    float b = fbm3(p*s*1.7 + w*2.0*(a-0.5) - d*0.7);
    float v = fbm(p*s + w*3.0*(b-0.5) + d*0.3);
    float vein = 1.0 - abs(2.0*v - 1.0);
    return vein*vein*vein*0.9 + v*0.1;
  }
  if (f == 1) {
    vec2 g = p*(1.5 + s) + vec2(zoom*0.12, 0.0);
    vec2 i = floor(g), fr = fract(g); float d1 = 8.0, d2 = 8.0; vec2 id = i;
    for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++) {
      vec2 c = vec2(float(x), float(y)); vec2 h = hash2(i + c); h = 0.5 + 0.4*sin(zoom*0.6 + TAU*h);
      float d = length(c + h - fr);
      if (d < d1) { d2 = d1; d1 = d; id = i + c; } else if (d < d2) { d2 = d; }
    }
    float on = step(0.55, hash(id + floor(flick*0.5)*0.37 + seed));
    float edge = 1.0 - smoothstep(0.0, 0.06 + 0.04*w, d2 - d1);
    return clamp(on*(0.72 + 0.25*pulse)*(1.0 - 0.3*d1) + edge*0.95, 0.0, 1.0);
  }
  if (f == 2) {
    float cells = 5.0 + s*2.5;
    vec2 g = p*cells;
    float row = floor(g.y);
    float odd = mod(row, 2.0);
    float shift = floor(flick) + smoothstep(0.0, 0.2, beat);
    g.x += (odd*2.0 - 1.0)*shift;
    vec2 c = floor(g);
    float n = mix(noise(c*0.41 + vec2(bar*0.2, zoom*0.02)), hash(c + bar + seed), 0.5);
    float lvl = quant(clamp((n - 0.25)*2.2, 0.0, 1.0), q);
    float blink = step(0.82, hash(c + floor(flick) + seed));
    float v = max(0.35 + 0.6*lvl, blink*(1.0 - 0.6*beat));
    float inner = smoothstep(0.0, 0.12, min(fract(g.x), fract(g.y))) * smoothstep(0.0, 0.12, min(1.0 - fract(g.x), 1.0 - fract(g.y)));
    return v*(0.1 + 0.9*inner)*(0.85 + 0.15*pulse);
  }
  if (f == 3) {
    vec2 k = fold(p, n);
    float ang = spin; k = mat2(cos(ang), sin(ang), -sin(ang), cos(ang))*k;
    float a = fbm3(k*s*1.5 + zoom*0.2);
    float v = clamp((fbm(k*s*2.0 + w*2.5*(a-0.5) - zoom*0.15) - 0.25)*2.2, 0.0, 1.0);
    return quant(v, q + 2.0);
  }
  if (f == 4) {
    float r = length(p) + 1e-3; float a = atan(p.y, p.x);
    vec2 t = vec2(a/TAU*n, 0.5/r + zoom*0.7);
    float ring = quant(fract(t.y*s*0.5), q);
    float spoke = 0.5 + 0.5*cos(t.x*TAU + zoom*0.25);
    float grain = noise(t*vec2(1.0, 3.0));
    float v = ring*(0.55 + 0.3*spoke) + grain*0.25*spoke;
    return v*smoothstep(0.0, 0.22, r);
  }
  if (f == 5) {
    float r = length(p), a = abs(atan(p.x, -p.y));
    float N = 20.0 + n*4.0;
    float k = floor(a/PI*N), ac = (k + 0.5)/N*PI;
    float band = spec(0.04 + 0.8*k/N);
    float len = 0.08 + pow(band, 1.6)*(0.3 + 0.08*s) + 0.05*pulse;
    float t = clamp((r - 0.05)/len, 0.0, 1.0);
    float w = (0.006 + 0.006*hash(vec2(k, 3.0)))*(1.0 - t);
    float d = abs(a - ac)*r;
    float inside = step(0.05, r)*step(r, 0.05 + len);
    float spike = (1.0 - smoothstep(w*0.4, w + 0.002, d))*inside;
    float glow = exp(-max(d - w, 0.0)*70.0)*inside*0.35*(0.3 + band);
    float ring = exp(-abs(r - (0.06 + beat*0.55))*70.0)*pow(1.0 - beat, 2.0)*0.6;
    return clamp(spike + glow + ring, 0.0, 1.0);
  }
  if (f == 6) {
    float lines = 6.0 + q*2.0;
    float u = clamp(p.x/max(ASPECT, 0.5) + 0.5, 0.0, 1.0);
    float win = smoothstep(0.0, 0.3, u)*(1.0 - smoothstep(0.7, 1.0, u));
    float best = 0.0;
    for (int i = 0; i < 20; i++) {
      if (float(i) >= lines) break;
      float fi = float(i);
      float yi = -0.4 + 0.8*fi/(lines - 1.0);
      float sh = fract(fi*0.137 + zoom*0.03);
      float h = win*(pow(spec(0.05 + 0.6*abs(fract(u*0.5 + sh)*2.0 - 1.0)), 1.5)*(0.07 + 0.03*s) + wave(fract(u*0.8 + sh))*0.025*(0.5 + pulse));
      float d = abs(p.y - (yi - h));
      best = max(best, 1.0 - smoothstep(0.0012, 0.0035, d) + exp(-d*90.0)*0.25);
    }
    return clamp(best, 0.0, 1.0);
  }
  if (f == 7) {
    float cols = 8.0 + n*2.0;
    float x = abs(p.x)/max(ASPECT*0.5, 0.1);
    float k = floor(x*cols), fx = fract(x*cols);
    float band = spec(0.03 + 0.85*k/cols);
    float hgt = pow(band, 1.2) + 0.05*pulse;
    float seg = 12.0 + q*2.0;
    float y = abs(p.y)*2.0;
    float sy = floor(y*seg)/seg, fy = fract(y*seg);
    float cell = smoothstep(0.08, 0.18, fx)*(1.0 - smoothstep(0.82, 0.92, fx))*smoothstep(0.1, 0.25, fy)*(1.0 - smoothstep(0.75, 0.9, fy));
    float lit = step(sy, hgt)*step(x, 1.0);
    float top = step(hgt - 1.0/seg, sy)*lit;
    return cell*(lit*(0.45 + 0.4*sy/max(hgt, 0.05)) + top*0.3 + 0.05);
  }
  if (f == 8) {
    float v = 0.0;
    float gate = 0.35 + 0.65*pow(1.0 - beat, 2.0);
    float cnt = n + 1.0;
    for (int o = 0; o < 2; o++) {
      float side = float(o)*2.0 - 1.0;
      vec2 d = p - vec2(side*ASPECT*0.3, 0.45);
      float ang = atan(d.x, -d.y), len = length(d);
      for (int i = 0; i < 9; i++) {
        if (float(i) >= cnt) break;
        float fi = float(i);
        float target = (fi/(cnt - 1.0) - 0.5)*(0.9 + 0.6*w) + sin(zoom*0.5 + fi*1.3 + side*2.0)*0.3*side;
        float perp = abs(ang - target)*len;
        float width = 0.006 + 0.02*len;
        v += (exp(-perp/width)*1.6 + exp(-perp/(width*5.0))*0.35)*gate;
      }
    }
    float smoke = 0.55 + 0.45*fbm3(p*3.0 + vec2(zoom*0.05, -zoom*0.08));
    return clamp(v*smoke, 0.0, 1.0);
  }
  float rad = 0.02 + 0.006*s;
  vec2 c = hexCell(p, rad);
  float hd = hexd(p - c)/(rad*0.8660254);
  float rr = length(c);
  float band = spec(clamp(0.04 + rr*1.2, 0.0, 0.95));
  float h = hash(c*17.0 + floor(flick*0.5));
  float lit = smoothstep(0.25, 0.75, band + 0.35*h - 0.15);
  float hit = exp(-abs(rr - beat*0.7)*25.0)*pow(1.0 - beat, 1.5);
  float inside = 1.0 - smoothstep(0.8, 0.88, hd);
  float edge = smoothstep(0.86, 0.92, hd)*(1.0 - smoothstep(0.94, 1.0, hd));
  return clamp(inside*(0.06 + 0.85*max(lit, hit)) + edge*0.3, 0.0, 1.0);
}

float L8(int o){ return b8(o, 2); }
float L16(int o){ return (L8(o)*255.0 + L8(o + 1)*65280.0)/65535.0; }
const float DIV[4] = float[4](0.5, 1.0, 2.0, 4.0);
float lunge(float x){ return 1.0 - pow(1.0 - clamp(x, 0.0, 1.0), 3.0); }

void main(){
  vec2 uv = gl_FragCoord.xy/res; uv.y = 1.0-uv.y;
  float pulse = vary.x, beatG = vary.y, dis = vary.w;
  float light = env.x, drive = ink.z, flash = ink.w;
  vec4 LA = points[0], PA = points[1], LB = points[2], PB = points[3];
  float spin = points[4].y, phrase = points[4].z, bar = points[4].w, flick = points[5].x;
  int fa = int(ink.x + 0.5), fb = int(ink.y + 0.5);
  vec3 dark = vec3(0.0), paper = vec3(0.95);
  int n = bufSize.y > 2.5 ? int(L8(255)*255.0 + 0.5) : 0;
  for (int i = 0; i < 15; i++) {
    if (i >= n) break;
    int o = i*16;
    int kind = int(L8(o)*255.0 + 0.5);
    vec4 R = vec4(L16(o + 2), L16(o + 4), L16(o + 6), L16(o + 8));
    float op = L8(o + 10);
    float div = DIV[clamp(int(L8(o + 11)*255.0 + 0.5), 0, 3)];
    float react = L8(o + 12), pamt = L8(o + 13);
    float tot = (flick + beatG)/div;
    float fl = floor(tot), ph = fract(tot);
    float hit = pow(1.0 - ph, 3.0);
    vec2 c = (R.xy + R.zw)*0.5, hs = max((R.zw - R.xy)*0.5, vec2(1e-4));
    if (kind == 2) hs *= 1.0 + 0.15*pamt*hit;
    vec2 q = (uv - (c - hs))/(2.0*hs);
    if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) continue;
    float ra = (hs.x*res.x)/(hs.y*res.y);
    if (kind == 3) {
      if (tex2Aspect.y < 0.5) continue;
      vec4 t = textureLod(tex2, uv, 0.0);
      float a = t.a*op;
      dark = mix(dark, t.rgb, a); paper = mix(paper, t.rgb, a);
      continue;
    }
    if (kind == 2) {
      float ia = L16(o + 14)*10.0;
      if (ra > ia) q.y = 0.5 + (q.y - 0.5)*ia/ra; else q.x = 0.5 + (q.x - 0.5)*ra/ia;
      float slot = L8(o + 1)*255.0;
      vec4 t = texture(cam, vec2(q.x, (slot + q.y)/3.0));
      float a = t.a*op;
      dark = mix(dark, t.rgb, a); paper = mix(paper, t.rgb, a);
      continue;
    }
    vec2 ep = min(q, 1.0 - q)*2.0*hs*res;
    float edge = smoothstep(0.0, 2.0, min(ep.x, ep.y));
    ASPECT = ra;
    vec2 p = (q - 0.5)*vec2(ra, 1.0);
    float pl = pulse*react, punch = hit*react;
    float zoom = (fl + lunge(ph))*0.3*div;
    p *= 1.0 - 0.05*pl - 0.07*punch;
    int fam = int(L8(o + 1)*255.0 + 0.5);
    float v; vec4 P = PA;
    if (fam == 255) {
      v = field(fa, p, LA, zoom, spin, fl, ph, bar, pl);
      if (dis > 0.001) {
        float vb = field(fb, p, LB, zoom, spin, fl, ph, bar, pl);
        float block = step(hash(floor(p*vec2(14.0, 14.0)) + seed), dis);
        v = mix(v, vb, block); P = mix(PA, PB, block);
      }
    } else {
      v = field(fam, p, LA, zoom, spin, fl, ph, bar, pl);
    }
    vec3 hue = pal(v + phrase*0.05, P);
    float l = smoothstep(0.2, 0.85, v); l *= l;
    float core = pow(v, 6.0)*0.7;
    float gain = (0.75 + 0.25*drive)*(0.85 + 0.25*pl + 0.3*punch);
    vec3 neon = clamp((hue*l + mix(hue, vec3(1.0), 0.6)*core)*gain, 0.0, 1.0);
    float a = op*edge;
    dark = 1.0 - (1.0 - dark)*(1.0 - neon*a);
    paper = mix(paper, hue*0.45, clamp((l + core*0.5)*gain, 0.0, 1.0)*a);
  }
  dark += flash*0.9;
  vec3 col = grade(mix(dark, paper, light));
  col +=(hash(gl_FragCoord.xy) - 0.5)/255.0;
  o = vec4(clamp(col, 0.0, 1.0), 1.0);
}
