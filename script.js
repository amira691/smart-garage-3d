'use strict';
/* ==========================================================================================
   محاكاة جراج السيارات الذكي — Smart Garage 3D
   مشروع Computer Graphics — WebGL2 خام (بدون Three.js ولا أي مكتبة 3D)

   مفاهيم الجرافيكس المطبّقة وفين تلاقيها في الكود:
   1)  Transformations (Translate / Rotate / Scale) ............ M4.translate / M4.rotX/Y/Z / M4.scale / M4.trs
   2)  View + Perspective Projection (LookAt) ................... M4.lookAt / M4.perspective / render()
   3)  Orthographic Projection (للظلال) ......................... M4.ortho / renderShadowPass()
   4)  Scene Graph هرمي (عربية ← جسم ← عجلة ← جنط) ............. class Node / class Car.build()
   5)  إضاءة Blinn-Phong: Ambient + Diffuse + Specular ........... MAIN_FS → shade()
   6)  Directional + Point (attenuation) + Spot (cone) lights .... MAIN_FS / collectLights()
   7)  Shadow Mapping + PCF (حواف ناعمة) .......................... SHADOW_VS / shadowFactor() في MAIN_FS
   8)  Procedural Textures + Bump Mapping ......................... MAIN_FS → brick / concrete / asphalt + perturbNormal()
   9)  Planar Reflection (رسم المشهد معكوس على الأرض) ............. renderReflectionPass()
   10) Alpha Blending + ترتيب الشفاف من البعيد للقريب .............. renderScenePass() → transparent sort
   11) Fog (Exponential Squared) ................................... MAIN_FS → fog
   12) Post-processing: Bloom + ACES Tone Mapping + Vignette + FXAA  BRIGHT_FS / BLUR_FS / COMPOSITE_FS / FXAA_FS
   13) Framebuffers / Render-to-Texture (HDR) ...................... createTarget() / createShadowTarget()
   14) منحنيات Catmull-Rom للمسارات ................................ catmull() / class Path
   15) Ray Casting / Picking بالماوس ................................ pickCar()
   16) Collision Detection: OBB + SAT ............................... obbOverlap()
   17) Particle System (دخان / شرار / غبار / مطر) ................... class Particles / updateRain()
   18) Instancing (شكل واحد مرسوم مرات كتير في draw call واحد) ...... uploadMesh(geo, instances)
   19) Static Batching (دمج الأشكال الثابتة) ........................ class StaticBuilder
   20) Frustum Culling .............................................. frustumPlanes() / sphereVisible()
   21) سما إجرائية (Gradient + شمس + قمر + نجوم + سحاب) ............. SKY_FS
   22) Bicycle Model لفيزياء العربية ................................ Car.updateManual() / Car.integrate()
   23) Animation Loop + deltaTime .................................. frame()
   24) Canvas → Texture (شاشات ديناميكية جوه المشهد) .................. makeCanvasTex()
   ========================================================================================== */

// ==========================================================================================
// 0) أدوات عامة
// ==========================================================================================
const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
const wrapAngle = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const dampAngle = (a, b, l, dt) => a + wrapAngle(b - a) * (1 - Math.exp(-l * dt));
const rand = (a, b) => a + Math.random() * (b - a);
const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mul3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
function hexToRgb(hex) { const n = parseInt(hex.replace('#', ''), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
function hexLin(hex) { return hexToRgb(hex).map((c) => Math.pow(c, 2.2)); } // sRGB → Linear (عشان الإضاءة تبقى صح)
function fmtTime(h, withSec = false) {
  h = ((h % 24) + 24) % 24;
  const H = Math.floor(h), mF = (h - H) * 60, M = Math.floor(mF), Sx = Math.floor((mF - M) * 60);
  const p = (n) => String(n).padStart(2, '0');
  return withSec ? `${p(H)}:${p(M)}:${p(Sx)}` : `${p(H)}:${p(M)}`;
}
function mulberry32(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Vec3 ----------
const V3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]; },
};

// ---------- Mat4 (column-major زي OpenGL) ----------
const M4 = {
  ident() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
  // ضرب مصفوفتين: out = a × b
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  },
  translate(x, y, z) { const m = M4.ident(); m[12] = x; m[13] = y; m[14] = z; return m; },
  scale(x, y, z) { const m = M4.ident(); m[0] = x; m[5] = y; m[10] = z; return m; },
  rotX(a) { const c = Math.cos(a), s = Math.sin(a), m = M4.ident(); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
  rotY(a) { const c = Math.cos(a), s = Math.sin(a), m = M4.ident(); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; },
  rotZ(a) { const c = Math.cos(a), s = Math.sin(a), m = M4.ident(); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; },
  // Local Matrix = T × Ry × Rx × Rz × S
  trs(p, r, s) {
    let m = M4.mul(M4.translate(p[0], p[1], p[2]), M4.rotY(r ? r[1] : 0));
    if (r && r[0]) m = M4.mul(m, M4.rotX(r[0]));
    if (r && r[2]) m = M4.mul(m, M4.rotZ(r[2]));
    if (s && (s[0] !== 1 || s[1] !== 1 || s[2] !== 1)) m = M4.mul(m, M4.scale(s[0], s[1], s[2]));
    return m;
  },
  // Perspective Projection (fov رأسي بالراديان)
  perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far), m = new Float32Array(16);
    m[0] = f / aspect; m[5] = f; m[10] = (far + near) * nf; m[11] = -1; m[14] = 2 * far * near * nf;
    return m;
  },
  // Orthographic Projection (للضوء الاتجاهي في الـ Shadow Map)
  ortho(l, r, b, t, n, f) {
    const m = new Float32Array(16);
    m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = -2 / (f - n);
    m[12] = -(r + l) / (r - l); m[13] = -(t + b) / (t - b); m[14] = -(f + n) / (f - n); m[15] = 1;
    return m;
  },
  // View Matrix: الكاميرا في eye بتبص على target
  lookAt(eye, target, up) {
    const z = V3.norm(V3.sub(eye, target)), x = V3.norm(V3.cross(up, z)), y = V3.cross(z, x), m = new Float32Array(16);
    m[0] = x[0]; m[4] = x[1]; m[8] = x[2];
    m[1] = y[0]; m[5] = y[1]; m[9] = y[2];
    m[2] = z[0]; m[6] = z[1]; m[10] = z[2];
    m[12] = -V3.dot(x, eye); m[13] = -V3.dot(y, eye); m[14] = -V3.dot(z, eye); m[15] = 1;
    return m;
  },
  invert(a) {
    const o = new Float32Array(16);
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3], a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11], a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
    const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
    const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!det) return M4.ident();
    det = 1 / det;
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return o;
  },
  point(m, p) {
    const x = p[0], y = p[1], z = p[2];
    const w = m[3] * x + m[7] * y + m[11] * z + m[15] || 1;
    return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w];
  },
  dir(m, v) { return [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]]; },
  maxScale(m) { return Math.sqrt(Math.max(m[0] * m[0] + m[1] * m[1] + m[2] * m[2], m[4] * m[4] + m[5] * m[5] + m[6] * m[6], m[8] * m[8] + m[9] * m[9] + m[10] * m[10])); },
  // Normal Matrix = (M^-1)^T للجزء 3×3 (عشان الـ normals تفضل عمودية بعد الـ scale)
  normal3(m) {
    const a00 = m[0], a01 = m[1], a02 = m[2], a10 = m[4], a11 = m[5], a12 = m[6], a20 = m[8], a21 = m[9], a22 = m[10];
    const b01 = a22 * a11 - a12 * a21, b11 = -a22 * a10 + a12 * a20, b21 = a21 * a10 - a11 * a20;
    let det = a00 * b01 + a01 * b11 + a02 * b21; det = det ? 1 / det : 0;
    const inv = [b01 * det, (-a22 * a01 + a02 * a21) * det, (a12 * a01 - a02 * a11) * det,
      b11 * det, (a22 * a00 - a02 * a20) * det, (-a12 * a00 + a02 * a10) * det,
      b21 * det, (-a21 * a00 + a01 * a20) * det, (a11 * a00 - a01 * a10) * det];
    return [inv[0], inv[3], inv[6], inv[1], inv[4], inv[7], inv[2], inv[5], inv[8]];
  },
};

// ---------- Frustum Culling: نطلع 6 مستويات من مصفوفة ViewProj ----------
function frustumPlanes(m) {
  const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const r0 = row(0), r1 = row(1), r2 = row(2), r3 = row(3);
  const planes = [];
  const add = (a, b, s) => { const p = [a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2], a[3] + s * b[3]]; const l = Math.hypot(p[0], p[1], p[2]) || 1; planes.push(p.map((v) => v / l)); };
  add(r3, r0, 1); add(r3, r0, -1); add(r3, r1, 1); add(r3, r1, -1); add(r3, r2, 1); add(r3, r2, -1);
  return planes;
}
function sphereVisible(planes, c, r) {
  for (const p of planes) if (p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] < -r) return false;
  return true;
}

// ==========================================================================================
// 1) تهيئة WebGL2
// ==========================================================================================
const canvas = $('#gl');
const stageEl = $('#stage');
let gl = null;
let HDR = false;
const stats = { calls: 0, tris: 0 };

function initGL() {
  gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) throw new Error('NO_WEBGL2');
  HDR = !!gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('OES_texture_float_linear');
  // قيم افتراضية للـ attributes بتاعة الـ Instancing لما الشكل مش instanced (Identity matrix + لون أبيض)
  gl.vertexAttrib4f(4, 1, 0, 0, 0);
  gl.vertexAttrib4f(5, 0, 1, 0, 0);
  gl.vertexAttrib4f(6, 0, 0, 1, 0);
  gl.vertexAttrib4f(7, 0, 0, 0, 1);
  gl.vertexAttrib3f(8, 1, 1, 1);
  gl.disable(gl.CULL_FACE);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
}

// ==========================================================================================
// 2) الـ Shaders (GLSL ES 3.00)
// ==========================================================================================
const MAIN_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUV;
layout(location=3) in vec3 aColor;
layout(location=4) in vec4 aI0;   // مصفوفة الـ Instance (4 أعمدة)
layout(location=5) in vec4 aI1;
layout(location=6) in vec4 aI2;
layout(location=7) in vec4 aI3;
layout(location=8) in vec3 aIColor;
uniform mat4 uModel, uViewProj, uLightVP;
out vec3 vWorld; out vec3 vNormal; out vec2 vUV; out vec3 vColor; out vec4 vLightPos; out vec3 vObj;
void main(){
  mat4 M = uModel * mat4(aI0, aI1, aI2, aI3);
  vec4 wp = M * vec4(aPos, 1.0);
  mat3 nm = transpose(inverse(mat3(M)));        // Normal Matrix
  vNormal = normalize(nm * aNormal);
  vWorld = wp.xyz; vUV = aUV; vColor = aColor * aIColor; vObj = aPos;
  vLightPos = uLightVP * vec4(wp.xyz + vNormal * 0.05, 1.0);  // normal-offset لتقليل Shadow Acne
  gl_Position = uViewProj * wp;
}`;

const MAIN_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
#define MAX_POINT 16
#define MAX_SPOT 8
in vec3 vWorld; in vec3 vNormal; in vec2 vUV; in vec3 vColor; in vec4 vLightPos; in vec3 vObj;
uniform vec3 uCamPos;
// الخامة
uniform vec3 uColor; uniform float uAlpha; uniform int uMat; uniform float uSpec; uniform float uShin;
uniform float uRefl; uniform vec3 uEmissive; uniform int uDouble;
// الإضاءة
uniform vec3 uLightDir; uniform vec3 uLightCol; uniform vec3 uSkyAmb; uniform vec3 uGroundAmb;
uniform vec3 uZenith; uniform vec3 uHorizon;
uniform sampler2DShadow uShadowMap; uniform int uShadowOn; uniform float uShadowTexel; uniform int uPCF;
uniform int uNumPoint; uniform vec4 uPointPos[MAX_POINT]; uniform vec3 uPointCol[MAX_POINT];
uniform int uNumSpot; uniform vec4 uSpotPos[MAX_SPOT]; uniform vec4 uSpotDir[MAX_SPOT]; uniform vec4 uSpotCol[MAX_SPOT];
uniform vec3 uFogCol; uniform float uFogDen;
uniform sampler2D uReflTex; uniform int uReflOn; uniform vec2 uViewport;
uniform sampler2D uTex;
uniform float uTime; uniform float uWet; uniform float uNight; uniform int uDebug;
out vec4 fragColor;

// ---------- Noise إجرائي ----------
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), u.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for(int i=0;i<4;i++){ v += a*noise(p); p *= 2.03; a *= 0.5; } return v; }

// ---------- Bump Mapping (Surface Gradient) ----------
vec3 perturbNormal(vec3 N, float h, float k){
  vec3 dpdx = dFdx(vWorld), dpdy = dFdy(vWorld);
  float dhdx = dFdx(h)*k, dhdy = dFdy(h)*k;
  vec3 r1 = cross(dpdy, N), r2 = cross(N, dpdx);
  float det = dot(dpdx, r1);
  vec3 grad = sign(det) * (dhdx*r1 + dhdy*r2);
  return normalize(abs(det)*N - grad);
}

// ---------- لون السما للانعكاس ----------
vec3 envColor(vec3 d){
  vec3 sky = mix(uHorizon, uZenith, pow(clamp(d.y,0.0,1.0), 0.6));
  vec3 c = d.y > 0.0 ? sky : mix(uHorizon*0.5, uGroundAmb*0.6, clamp(-d.y*4.0,0.0,1.0));
  c += uLightCol * 0.3 * pow(max(dot(d, uLightDir), 0.0), 220.0);
  return c;
}

// ---------- Shadow Mapping + PCF ----------
float shadowFactor(vec3 N, vec3 L){
  if(uShadowOn == 0) return 1.0;
  vec3 p = vLightPos.xyz / vLightPos.w * 0.5 + 0.5;
  if(p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  float bias = 0.0006 + 0.0012*(1.0 - clamp(dot(N,L),0.0,1.0));
  float s = 0.0, cnt = 0.0;
  for(int x=-2; x<=2; x++) for(int y=-2; y<=2; y++){
    if(abs(x) > uPCF || abs(y) > uPCF) continue;
    s += textureLod(uShadowMap, vec3(p.xy + vec2(x,y)*uShadowTexel, p.z - bias), 0.0);
    cnt += 1.0;
  }
  return s / cnt;
}

// ---------- Blinn-Phong ----------
vec3 shade(vec3 N, vec3 V, vec3 albedo, float spec, float shin){
  // Ambient (Hemisphere): سما من فوق وأرض من تحت
  vec3 col = albedo * mix(uGroundAmb, uSkyAmb, N.y*0.5 + 0.5);
  float norm = (shin + 8.0) / 25.0;
  // الشمس / القمر (Directional) + الظل
  vec3 L = uLightDir;
  float ndl = max(dot(N, L), 0.0);
  if(ndl > 0.0){
    float sh = shadowFactor(N, L);
    vec3 H = normalize(L + V);
    float sp = spec * pow(max(dot(N, H), 0.0), shin) * norm;
    col += (albedo + sp) * ndl * uLightCol * sh;
  }
  // Point Lights مع Attenuation
  for(int i=0; i<MAX_POINT; i++){
    if(i >= uNumPoint) break;
    vec3 d = uPointPos[i].xyz - vWorld; float r = uPointPos[i].w;
    float d2 = dot(d,d);
    if(d2 > r*r) continue;
    float dist = sqrt(d2); vec3 l = d / dist;
    float nl = max(dot(N, l), 0.0);
    if(nl <= 0.0) continue;
    float win = pow(clamp(1.0 - pow(dist/r, 4.0), 0.0, 1.0), 2.0);
    float att = win / (d2 + 1.0);
    vec3 h = normalize(l + V);
    float sp = spec * pow(max(dot(N, h), 0.0), shin) * norm;
    col += (albedo + sp) * nl * uPointCol[i] * att;
  }
  // Spot Lights (فوانيس العربيات) مع cone ناعم
  for(int i=0; i<MAX_SPOT; i++){
    if(i >= uNumSpot) break;
    vec3 d = uSpotPos[i].xyz - vWorld; float r = uSpotPos[i].w;
    float d2 = dot(d,d);
    if(d2 > r*r) continue;
    float dist = sqrt(d2); vec3 l = d / dist;
    float cosA = dot(-l, uSpotDir[i].xyz);
    float cone = smoothstep(uSpotDir[i].w, uSpotCol[i].w, cosA);
    if(cone <= 0.0) continue;
    float nl = max(dot(N, l), 0.0);
    float win = pow(clamp(1.0 - pow(dist/r, 4.0), 0.0, 1.0), 2.0);
    float att = win / (d2 + 1.0) * cone;
    vec3 h = normalize(l + V);
    float sp = spec * pow(max(dot(N, h), 0.0), shin) * norm;
    col += (albedo + sp) * nl * uSpotCol[i].rgb * att;
  }
  return col;
}

void main(){
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  if(uDouble == 1 && dot(N, V) < 0.0) N = -N;
  float dist = length(uCamPos - vWorld);
  float fogF = 1.0 - exp(-pow(dist * uFogDen, 2.0));

  // ===== خامات بتنور لوحدها (Emissive) =====
  if(uMat == 5){
    vec3 c = uEmissive * vColor;
    fragColor = vec4(mix(c, uFogCol, fogF*0.6), uAlpha); return;
  }
  if(uMat == 15){ // شاشة (Canvas texture)
    vec3 c = pow(textureLod(uTex, vUV, 0.0).rgb, vec3(2.2)) * uEmissive.x;
    fragColor = vec4(mix(c, uFogCol, fogF*0.6), 1.0); return;
  }
  if(uMat == 17){ // شعاع ضوء حجمي مزيف (Additive)
    float along = clamp(vUV.y, 0.0, 1.0);
    float facing = abs(dot(N, V));
    float k = pow(along, 1.6) * pow(facing, 2.5);
    fragColor = vec4(uEmissive * k * (1.0 - fogF), 1.0); return;
  }

  vec3 albedo = uColor * vColor;
  float spec = uSpec, shin = uShin, refl = uRefl, alpha = uAlpha;
  vec3 emis = vec3(0.0);
  vec2 pxz = vWorld.xz;
  bool planar = false;

  if(uMat == 1){ // أرضية Epoxy لامعة ببلاطات
    vec2 g = abs(fract(pxz / 2.5) - 0.5);
    float tile = smoothstep(0.497, 0.488, max(g.x, g.y));
    float n = fbm(pxz * 0.8);
    albedo *= (0.82 + 0.3*n) * mix(0.55, 1.0, tile);
    spec = 0.8; shin = 140.0; refl = 0.42*tile + 0.08; planar = true;
  } else if(uMat == 2){ // طوب إجرائي + Bump
    vec2 q = abs(N.x) > 0.5 ? vWorld.zy : vWorld.xy;
    q /= vec2(0.5, 0.22);
    float row = floor(q.y);
    q.x += mod(row, 2.0) * 0.5;
    vec2 id = floor(q), f = fract(q);
    float m = smoothstep(0.0,0.05,f.x) * smoothstep(1.0,0.95,f.x) * smoothstep(0.0,0.11,f.y) * smoothstep(1.0,0.89,f.y);
    float r = hash12(id);
    vec3 brick = albedo * (0.72 + 0.5*r) * (0.88 + 0.24*noise(q*vec2(6.0,3.0)));
    albedo = mix(vec3(0.16,0.15,0.14), brick, m);
    N = perturbNormal(N, m, 0.025);
    spec = 0.07; shin = 10.0;
  } else if(uMat == 3){ // أسفلت + بلل + بِرَك
    float n = fbm(pxz * 1.7); float g = hash12(floor(pxz * 40.0));
    albedo *= (0.7 + 0.45*n) * (0.9 + 0.2*g);
    float puddle = smoothstep(0.42, 0.62, fbm(pxz*0.22 + 3.0));
    float wet = uWet * (0.5 + 0.5*puddle);
    albedo *= mix(1.0, 0.45, wet);
    spec = mix(0.15, 1.6, wet); shin = mix(25.0, 220.0, wet);
    refl = wet * 0.8; planar = true;
    N = perturbNormal(N, g*(1.0 - wet), 0.008);
  } else if(uMat == 4){ // دهان عربية Metallic + Clearcoat
    float fl = hash12(floor(vWorld.xz*140.0 + vWorld.y*91.0));
    spec = 1.1 + step(0.93, fl) * 3.0;
    shin = 160.0; refl = 0.55;
  } else if(uMat == 6){ // زجاج
    float fr = pow(1.0 - max(dot(N, V), 0.0), 4.0);
    alpha = mix(uAlpha, 0.95, fr);
    spec = 2.2; shin = 220.0; refl = 0.9;
  } else if(uMat == 7){ // خرسانة
    vec2 q = vWorld.xz*0.7 + vWorld.y*vec2(0.9, -0.6);
    float n = fbm(q * 2.0);
    albedo *= 0.78 + 0.4*n;
    N = perturbNormal(N, fbm(q*9.0), 0.012);
  } else if(uMat == 8){ // خطوط تحذير صفرا وسودا
    float s = fract((vWorld.x + vWorld.y + vWorld.z) * 1.6);
    albedo = s < 0.5 ? vec3(0.85, 0.55, 0.02) : vec3(0.025);
  } else if(uMat == 9){ // رصيف ببلاط
    vec2 g = abs(fract(pxz / 0.6) - 0.5);
    float grout = smoothstep(0.47, 0.45, max(g.x, g.y));
    albedo *= mix(0.6, 1.0, grout) * (0.85 + 0.25*hash12(floor(pxz/0.6)));
    refl = uWet * 0.45 * grout; spec = mix(0.15, 1.2, uWet); shin = mix(20.0, 160.0, uWet); planar = true;
  } else if(uMat == 10){ // نجيلة
    albedo *= 0.6 + 0.7*fbm(pxz*0.35) + 0.15*noise(pxz*8.0);
  } else if(uMat == 11){ // معدن مصقول
    albedo *= 0.9 + 0.1*noise(vObj.xy*vec2(2.0, 80.0));
    refl = max(refl, 0.25);
  } else if(uMat == 14){ // ذراع البوابة: أحمر وأبيض
    float s = step(0.5, fract(vUV.x * 7.0));
    albedo = mix(vec3(0.75, 0.03, 0.03), vec3(0.9), s);
    spec = 0.6; shin = 60.0;
  } else if(uMat == 16){ // مباني المدينة: شبابيك بتنور بالليل
    if(abs(N.y) < 0.5){
      vec2 q = abs(N.x) > 0.5 ? vWorld.zy : vWorld.xy;
      vec2 cell = q / vec2(2.4, 3.3); vec2 f = fract(cell);
      vec2 id = floor(cell) + floor(vWorld.x*0.05)*17.0 + floor(vWorld.z*0.05)*31.0;
      float win = step(0.18,f.x)*step(f.x,0.82)*step(0.22,f.y)*step(f.y,0.78);
      float lit = step(0.58, hash12(id));
      albedo = mix(albedo, vec3(0.04,0.06,0.09), win);
      spec = mix(spec, 1.5, win); shin = mix(shin, 120.0, win);
      emis += win * lit * uNight * vec3(1.0, 0.72, 0.4) * (1.2 + hash12(id + 3.1));
      refl = win * 0.35;
    }
  }

  vec3 col = shade(N, V, albedo, spec, shin);

  // ===== الانعكاسات =====
  if(refl > 0.0){
    float fres = pow(1.0 - max(dot(N, V), 0.0), 5.0);
    vec3 rc; float k;
    if(planar && uReflOn == 1){
      vec2 suv = gl_FragCoord.xy / uViewport + (N.xz) * 0.03;
      rc = textureLod(uReflTex, suv, 0.0).rgb;
      k = refl * (0.35 + 0.65*fres);
    } else {
      rc = envColor(reflect(-V, N));
      k = refl * mix(0.06, 1.0, fres) * (planar ? 0.6 : 1.0);
    }
    col = mix(col, rc, clamp(k, 0.0, 1.0));
  }
  col += emis;
  col = mix(col, uFogCol, fogF);
  if(uDebug == 1) col = N * 0.5 + 0.5;
  fragColor = vec4(col, alpha);
}`;

const SHADOW_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=4) in vec4 aI0; layout(location=5) in vec4 aI1; layout(location=6) in vec4 aI2; layout(location=7) in vec4 aI3;
uniform mat4 uModel, uLightVP;
void main(){ gl_Position = uLightVP * uModel * mat4(aI0,aI1,aI2,aI3) * vec4(aPos, 1.0); }`;
const SHADOW_FS = `#version 300 es
precision mediump float;
void main(){}`;

const POST_VS = `#version 300 es
out vec2 vUV;
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUV = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o;
uniform mat4 uInvVP; uniform vec3 uCamPos;
uniform vec3 uZenith, uHorizon, uGround, uSunDir, uSunCol, uMoonDir;
uniform float uNight, uTime, uRain, uSunVis;
float hash13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), u.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.02; a*=0.5; } return v; }
void main(){
  vec2 ndc = vUV * 2.0 - 1.0;
  vec4 w = uInvVP * vec4(ndc, 1.0, 1.0);
  vec3 d = normalize(w.xyz / w.w - uCamPos);
  float y = d.y;
  vec3 c = mix(uHorizon, uZenith, pow(clamp(y, 0.0, 1.0), 0.5));
  if(y < 0.0) c = mix(uHorizon, uGround, clamp(-y * 6.0, 0.0, 1.0));
  // الشمس
  float sd = max(dot(d, uSunDir), 0.0);
  c += uSunCol * (pow(sd, 900.0) * 25.0 + pow(sd, 10.0) * 0.22) * uSunVis;
  // القمر
  float md = max(dot(d, uMoonDir), 0.0);
  c += vec3(0.85, 0.9, 1.0) * smoothstep(0.9993, 0.9996, md) * 2.5 * uNight;
  c += vec3(0.25, 0.3, 0.5) * pow(md, 40.0) * 0.35 * uNight;
  if(y > 0.0){
    // النجوم
    vec3 sp = d * 220.0; vec3 id = floor(sp);
    float h = hash13(id);
    float star = step(0.9972, h) * smoothstep(0.5, 0.0, length(fract(sp) - 0.5));
    c += vec3(star) * uNight * (0.55 + 0.45*sin(uTime*3.0 + h*100.0)) * 1.6 * (1.0 - uRain);
    // السحاب
    vec2 cp = d.xz / (y + 0.08) * 0.9 + vec2(uTime * 0.012, 0.0);
    float cl = smoothstep(0.48 - uRain*0.3, 0.85, fbm(cp));
    vec3 cloudCol = mix(uHorizon * 1.2, vec3(1.0), 0.45) * (0.25 + 0.75*uSunVis) + uSunCol*0.08*uSunVis;
    cloudCol = mix(cloudCol, vec3(0.03, 0.04, 0.06), uNight * 0.85);
    c = mix(c, cloudCol, cl * smoothstep(0.0, 0.15, y) * (0.65 + 0.3*uRain));
  }
  c = mix(c, vec3(dot(c, vec3(0.33))) * 0.75, uRain * 0.55);
  o = vec4(c, 1.0);
}`;

const LINE_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=9) in vec4 aCol;
uniform mat4 uVP, uModel;
out vec4 vCol;
void main(){ vCol = aCol; gl_Position = uVP * uModel * vec4(aPos, 1.0); }`;
const LINE_FS = `#version 300 es
precision mediump float;
in vec4 vCol; out vec4 o;
void main(){ o = vCol; }`;

const PART_VS = `#version 300 es
layout(location=0) in vec4 aPS;   // xyz + size
layout(location=1) in vec4 aCol;
uniform mat4 uVP; uniform float uScale;
out vec4 vCol;
void main(){
  vCol = aCol;
  gl_Position = uVP * vec4(aPS.xyz, 1.0);
  gl_PointSize = clamp(aPS.w * uScale / gl_Position.w, 1.0, 256.0);
}`;
const PART_FS = `#version 300 es
precision mediump float;
in vec4 vCol; out vec4 o;
void main(){
  vec2 d = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.05, length(d));
  if(a <= 0.0) discard;
  o = vec4(vCol.rgb, vCol.a * a);
}`;

const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o;
uniform sampler2D uTex; uniform float uThreshold;
void main(){
  vec3 c = texture(uTex, vUV).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float k = smoothstep(uThreshold, uThreshold * 1.8 + 0.2, l);
  o = vec4(min(c * k, vec3(40.0)), 1.0);
}`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o;
uniform sampler2D uTex; uniform vec2 uDir;
void main(){   // Gaussian 9-tap (Separable)
  vec3 c = texture(uTex, vUV).rgb * 0.2270270;
  c += texture(uTex, vUV + uDir * 1.3846154).rgb * 0.3162162;
  c += texture(uTex, vUV - uDir * 1.3846154).rgb * 0.3162162;
  c += texture(uTex, vUV + uDir * 3.2307692).rgb * 0.0702703;
  c += texture(uTex, vUV - uDir * 3.2307692).rgb * 0.0702703;
  o = vec4(c, 1.0);
}`;

const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o;
uniform sampler2D uScene, uBloom;
uniform float uBloomStr, uExposure, uTime, uCCTV, uHDR;
uniform vec2 uRes;
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 aces(vec3 x){ const float a=2.51, b=0.03, c=2.43, d=0.59, e=0.14; return clamp((x*(a*x+b))/(x*(c*x+d)+e), 0.0, 1.0); }
void main(){
  vec3 c = texture(uScene, vUV).rgb + texture(uBloom, vUV).rgb * uBloomStr;
  c *= uExposure;
  c = uHDR > 0.5 ? aces(c) : clamp(c, 0.0, 1.0);     // Tone Mapping
  float vig = smoothstep(1.05, 0.3, length(vUV - 0.5));
  c *= mix(1.0, vig, 0.38);                          // Vignette
  if(uCCTV > 0.5){                                    // فلتر كاميرا المراقبة
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    l += (hash12(vUV * uRes + fract(uTime) * 100.0) - 0.5) * 0.14;
    l *= 0.86 + 0.14 * sin(vUV.y * uRes.y * 1.4 + uTime * 12.0);
    l *= smoothstep(1.0, 0.25, length(vUV - 0.5));
    c = vec3(l) * vec3(0.82, 1.0, 0.86);
  }
  c = pow(c, vec3(1.0 / 2.2));                        // Gamma
  o = vec4(c, 1.0);
}`;

const FXAA_FS = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o;
uniform sampler2D uTex; uniform vec2 uRcp;
void main(){   // FXAA (Fast Approximate Anti-Aliasing)
  vec3 rgbNW = texture(uTex, vUV + vec2(-1.0,-1.0)*uRcp).rgb;
  vec3 rgbNE = texture(uTex, vUV + vec2( 1.0,-1.0)*uRcp).rgb;
  vec3 rgbSW = texture(uTex, vUV + vec2(-1.0, 1.0)*uRcp).rgb;
  vec3 rgbSE = texture(uTex, vUV + vec2( 1.0, 1.0)*uRcp).rgb;
  vec3 rgbM  = texture(uTex, vUV).rgb;
  vec3 luma = vec3(0.299, 0.587, 0.114);
  float lNW = dot(rgbNW, luma), lNE = dot(rgbNE, luma), lSW = dot(rgbSW, luma), lSE = dot(rgbSE, luma), lM = dot(rgbM, luma);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));
  float dirReduce = max((lNW + lNE + lSW + lSE) * (0.25 * (1.0/8.0)), 1.0/128.0);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = min(vec2(8.0), max(vec2(-8.0), dir * rcpDirMin)) * uRcp;
  vec3 rgbA = 0.5 * (texture(uTex, vUV + dir*(1.0/3.0 - 0.5)).rgb + texture(uTex, vUV + dir*(2.0/3.0 - 0.5)).rgb);
  vec3 rgbB = rgbA * 0.5 + 0.25 * (texture(uTex, vUV + dir*-0.5).rgb + texture(uTex, vUV + dir*0.5).rgb);
  float lB = dot(rgbB, luma);
  o = vec4((lB < lMin || lB > lMax) ? rgbA : rgbB, 1.0);
}`;

function compileShader(type, src, name) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    console.error(`[${name}]\n${log}\n` + src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n'));
    throw new Error(`Shader "${name}": ${log}`);
  }
  return s;
}
function makeProgram(vs, fs, name, samplers = {}) {
  const p = gl.createProgram();
  gl.attachShader(p, compileShader(gl.VERTEX_SHADER, vs, name + '.vs'));
  gl.attachShader(p, compileShader(gl.FRAGMENT_SHADER, fs, name + '.fs'));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Link "${name}": ${gl.getProgramInfoLog(p)}`);
  const map = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    map[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
  }
  const u = new Proxy(map, { get: (t, k) => (k in t ? t[k] : null) });
  gl.useProgram(p);
  for (const [k, unit] of Object.entries(samplers)) if (u[k]) gl.uniform1i(u[k], unit);
  return { prog: p, u };
}
const P = {};
function compilePrograms() {
  P.main = makeProgram(MAIN_VS, MAIN_FS, 'main', { uShadowMap: 0, uReflTex: 1, uTex: 2 });
  P.shadow = makeProgram(SHADOW_VS, SHADOW_FS, 'shadow');
  P.sky = makeProgram(POST_VS, SKY_FS, 'sky');
  P.line = makeProgram(LINE_VS, LINE_FS, 'line');
  P.part = makeProgram(PART_VS, PART_FS, 'particles');
  P.bright = makeProgram(POST_VS, BRIGHT_FS, 'bright', { uTex: 0 });
  P.blur = makeProgram(POST_VS, BLUR_FS, 'blur', { uTex: 0 });
  P.comp = makeProgram(POST_VS, COMPOSITE_FS, 'composite', { uScene: 0, uBloom: 1 });
  P.fxaa = makeProgram(POST_VS, FXAA_FS, 'fxaa', { uTex: 0 });
}

// ==========================================================================================
// 3) الهندسة (Geometry) — كل الأشكال بتتولد بالكود
// ==========================================================================================
class Geo {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.idx = []; }
  get vc() { return this.p.length / 3; }
  v(p, n, uv, c) {
    this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.uv.push(uv[0], uv[1]);
    const cc = c || [1, 1, 1]; this.c.push(cc[0], cc[1], cc[2]);
    return this.vc - 1;
  }
  // وش رباعي؛ لو اديناه center بنضمن إن الـ normal طالع لبرّه
  quad(a, b, c, d, center, uvs) {
    uvs = uvs || [[0, 0], [1, 0], [1, 1], [0, 1]];
    let cr = V3.cross(V3.sub(b, a), V3.sub(c, a));
    if (V3.len(cr) < 1e-9) cr = V3.cross(V3.sub(c, a), V3.sub(d, a));
    let n = V3.norm(cr);
    if (center) {
      const fc = [(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4, (a[2] + b[2] + c[2] + d[2]) / 4];
      if (V3.dot(n, V3.sub(fc, center)) < 0) n = V3.mul(n, -1);
    }
    const i = this.vc;
    this.v(a, n, uvs[0]); this.v(b, n, uvs[1]); this.v(c, n, uvs[2]); this.v(d, n, uvs[3]);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    return this;
  }
  transform(m) {
    const N = M4.normal3(m);
    for (let i = 0; i < this.p.length; i += 3) {
      const x = this.p[i], y = this.p[i + 1], z = this.p[i + 2];
      this.p[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
      this.p[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      this.p[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      const a = this.n[i], b = this.n[i + 1], c = this.n[i + 2];
      const nx = N[0] * a + N[3] * b + N[6] * c, ny = N[1] * a + N[4] * b + N[7] * c, nz = N[2] * a + N[5] * b + N[8] * c;
      const l = Math.hypot(nx, ny, nz) || 1;
      this.n[i] = nx / l; this.n[i + 1] = ny / l; this.n[i + 2] = nz / l;
    }
    return this;
  }
  color(c) { for (let i = 0; i < this.c.length; i += 3) { this.c[i] = c[0]; this.c[i + 1] = c[1]; this.c[i + 2] = c[2]; } return this; }
  merge(g) {
    const o = this.vc;
    for (const x of g.p) this.p.push(x);
    for (const x of g.n) this.n.push(x);
    for (const x of g.uv) this.uv.push(x);
    for (const x of g.c) this.c.push(x);
    for (const x of g.idx) this.idx.push(x + o);
    return this;
  }
  clone() { const g = new Geo(); g.p = this.p.slice(); g.n = this.n.slice(); g.uv = this.uv.slice(); g.c = this.c.slice(); g.idx = this.idx.slice(); return g; }
}

function boxGeo(w, h, d) {
  const x = w / 2, y = h / 2, z = d / 2, g = new Geo(), C = [0, 0, 0];
  g.quad([x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z], C);
  g.quad([-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z], C);
  g.quad([-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z], C);
  g.quad([-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z], C);
  g.quad([-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z], C);
  g.quad([x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z], C);
  return g;
}
// صندوق مسلوب (القاعدة أعرض من السقف) — لكابينة العربية
function taperGeo(wB, lB, wT, lT, h, shiftZ = 0) {
  const g = new Geo(), yb = -h / 2, yt = h / 2;
  const B = [[-wB / 2, yb, -lB / 2], [wB / 2, yb, -lB / 2], [wB / 2, yb, lB / 2], [-wB / 2, yb, lB / 2]];
  const T = [[-wT / 2, yt, -lT / 2 + shiftZ], [wT / 2, yt, -lT / 2 + shiftZ], [wT / 2, yt, lT / 2 + shiftZ], [-wT / 2, yt, lT / 2 + shiftZ]];
  const C = [0, 0, shiftZ / 2];
  g.quad(T[0], T[1], T[2], T[3], C);
  g.quad(B[0], B[1], B[2], B[3], C);
  for (let i = 0; i < 4; i++) g.quad(B[i], B[(i + 1) % 4], T[(i + 1) % 4], T[i], C);
  return g;
}
function cylGeo(rt, rb, h, seg = 20, caps = true) {
  const g = new Geo();
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * TAU, c = Math.cos(a), s = Math.sin(a);
    const n = V3.norm([c * h, rb - rt, s * h]);
    g.v([rt * c, h / 2, rt * s], n, [i / seg, 1]);
    g.v([rb * c, -h / 2, rb * s], n, [i / seg, 0]);
  }
  for (let i = 0; i < seg; i++) { const a = i * 2; g.idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  if (caps) {
    for (const [r, y, ny] of [[rt, h / 2, 1], [rb, -h / 2, -1]]) {
      if (r <= 0) continue;
      const c0 = g.v([0, y, 0], [0, ny, 0], [0.5, 0.5]);
      for (let i = 0; i <= seg; i++) { const a = (i / seg) * TAU; g.v([r * Math.cos(a), y, r * Math.sin(a)], [0, ny, 0], [0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a)]); }
      for (let i = 0; i < seg; i++) g.idx.push(c0, c0 + 1 + i, c0 + 2 + i);
    }
  }
  return g;
}
function sphereGeo(r, ws = 18, hs = 12) {
  const g = new Geo();
  for (let y = 0; y <= hs; y++) {
    const v = y / hs, phi = v * Math.PI;
    for (let x = 0; x <= ws; x++) {
      const u = x / ws, th = u * TAU;
      const n = [Math.cos(th) * Math.sin(phi), Math.cos(phi), Math.sin(th) * Math.sin(phi)];
      g.v(V3.mul(n, r), n, [u, 1 - v]);
    }
  }
  for (let y = 0; y < hs; y++) for (let x = 0; x < ws; x++) {
    const a = y * (ws + 1) + x, b = a + ws + 1;
    g.idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  return g;
}
function ringGeo(ri, ro, seg = 48) {
  const g = new Geo();
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * TAU, c = Math.cos(a), s = Math.sin(a);
    g.v([ri * c, 0, ri * s], [0, 1, 0], [i / seg, 0]);
    g.v([ro * c, 0, ro * s], [0, 1, 0], [i / seg, 1]);
  }
  for (let i = 0; i < seg; i++) { const a = i * 2; g.idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  return g;
}
function quadGeo(w, h) {
  const g = new Geo();
  g.v([-w / 2, -h / 2, 0], [0, 0, 1], [0, 0]); g.v([w / 2, -h / 2, 0], [0, 0, 1], [1, 0]);
  g.v([w / 2, h / 2, 0], [0, 0, 1], [1, 1]); g.v([-w / 2, h / 2, 0], [0, 0, 1], [0, 1]);
  g.idx.push(0, 1, 2, 0, 2, 3);
  return g;
}

// ---------- رفع الشكل للـ GPU (VAO + VBOs) + Instancing اختياري ----------
function uploadMesh(geo, instances = null) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const mk = (loc, data, size) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    return b;
  };
  const pb = mk(0, geo.p, 3); mk(1, geo.n, 3); mk(2, geo.uv, 2); mk(3, geo.c, 3);
  const big = geo.vc > 65535;
  const ib = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, big ? new Uint32Array(geo.idx) : new Uint16Array(geo.idx), gl.STATIC_DRAW);
  const mesh = { vao, count: geo.idx.length, type: big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, tris: geo.idx.length / 3, instCount: 0 };

  // Bounding sphere (للـ Frustum Culling)
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < geo.p.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], geo.p[i + k]); mx[k] = Math.max(mx[k], geo.p[i + k]); }
  mesh.center = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2];
  mesh.radius = V3.len(V3.sub(mx, mesh.center));
  mesh.bmin = mn; mesh.bmax = mx;

  if (instances && instances.length) {
    // Instancing: مصفوفة لكل نسخة (4 attributes) + لون لكل نسخة، divisor = 1
    const n = instances.length, mats = new Float32Array(n * 16), cols = new Float32Array(n * 3);
    let wmn = [1e9, 1e9, 1e9], wmx = [-1e9, -1e9, -1e9];
    instances.forEach((ins, i) => {
      mats.set(ins.m, i * 16); cols.set(ins.color || [1, 1, 1], i * 3);
      const c = M4.point(ins.m, mesh.center);
      for (let k = 0; k < 3; k++) { wmn[k] = Math.min(wmn[k], c[k]); wmx[k] = Math.max(wmx[k], c[k]); }
    });
    const mb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, mb);
    gl.bufferData(gl.ARRAY_BUFFER, mats, gl.STATIC_DRAW);
    for (let k = 0; k < 4; k++) {
      gl.enableVertexAttribArray(4 + k);
      gl.vertexAttribPointer(4 + k, 4, gl.FLOAT, false, 64, k * 16);
      gl.vertexAttribDivisor(4 + k, 1);
    }
    const cb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cb);
    gl.bufferData(gl.ARRAY_BUFFER, cols, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(8);
    gl.vertexAttribPointer(8, 3, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(8, 1);
    mesh.instCount = n;
    mesh.instMats = instances.map((x) => x.m);
    const wc = [(wmn[0] + wmx[0]) / 2, (wmn[1] + wmx[1]) / 2, (wmn[2] + wmx[2]) / 2];
    mesh.instCenter = wc;
    mesh.instRadius = V3.len(V3.sub(wmx, wc)) + mesh.radius * 1.5;
  }
  gl.bindVertexArray(null);

  // VAO للـ Wireframe (خطوط الحواف)
  const lvao = gl.createVertexArray();
  gl.bindVertexArray(lvao);
  gl.bindBuffer(gl.ARRAY_BUFFER, pb);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const e = [];
  for (let i = 0; i < geo.idx.length; i += 3) { const a = geo.idx[i], b = geo.idx[i + 1], c = geo.idx[i + 2]; e.push(a, b, b, c, c, a); }
  const lb = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lb);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, big ? new Uint32Array(e) : new Uint16Array(e), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  mesh.lvao = lvao; mesh.lcount = e.length;
  return mesh;
}

// ==========================================================================================
// 4) الخامات + Scene Graph
// ==========================================================================================
//  mat: 0 عادي | 1 أرضية | 2 طوب | 3 أسفلت | 4 دهان | 5 Emissive | 6 زجاج | 7 خرسانة | 8 تحذير
//       9 رصيف | 10 نجيلة | 11 معدن | 14 ذراع البوابة | 15 شاشة | 16 مباني | 17 شعاع ضوء
const MATS = {
  floor: { mat: 1, spec: 0.8, shin: 140, refl: 0.45, ground: true, castShadow: false },
  asphalt: { mat: 3, spec: 0.2, shin: 30, ground: true, castShadow: false },
  sidewalk: { mat: 9, spec: 0.15, shin: 20, ground: true, castShadow: false },
  grass: { mat: 10, spec: 0.04, shin: 8, ground: true, castShadow: false },
  groundPaint: { mat: 0, spec: 0.3, shin: 30, ground: true, castShadow: false },
  hazardFloor: { mat: 8, spec: 0.3, shin: 30, ground: true, castShadow: false },
  brick: { mat: 2, spec: 0.08, shin: 10 },
  concrete: { mat: 7, spec: 0.12, shin: 16 },
  hazard: { mat: 8, spec: 0.3, shin: 30 },
  plain: { mat: 0, spec: 0.25, shin: 24 },
  metal: { mat: 11, spec: 1.0, shin: 90, refl: 0.2 },
  doorMetal: { mat: 11, color: hexLin('#c9ced6'), spec: 1.0, shin: 70, refl: 0.2 },
  rubber: { mat: 0, color: [0.02, 0.02, 0.022], spec: 0.1, shin: 8 },
  rim: { mat: 11, color: hexLin('#c4c9d1'), spec: 1.6, shin: 120, refl: 0.4 },
  glass: { mat: 6, color: [0.25, 0.32, 0.38], alpha: 0.16, transparent: true, double: true, castShadow: false },
  building: { mat: 16, spec: 0.3, shin: 40 },
  foliage: { mat: 0, spec: 0.05, shin: 6 },
  stripes: { mat: 14, spec: 0.6, shin: 60 },
  // Emissive (قيمها بتتحدث كل فريم)
  ceilPanel: { mat: 5, emissive: [6, 5.6, 5] },
  lampHead: { mat: 5, emissive: [0, 0, 0] },
  neonPink: { mat: 5, emissive: [8, 0.8, 3.5] },
  neonCyan: { mat: 5, emissive: [0.5, 4, 6] },
  monitorGlow: { mat: 5, emissive: [0.6, 1.4, 2.6] },
  beaconMat: { mat: 5, emissive: [0.4, 0.15, 0.02] },
  cctvLed: { mat: 5, emissive: [4, 0.1, 0.1] },
  ringMat: { mat: 5, emissive: [0.6, 1.4, 4] },
  beamCeil: { mat: 17, emissive: [0.06, 0.055, 0.045], blend: 'add' },
};
const castsShadow = (m) => m.castShadow !== undefined ? m.castShadow : !(m.transparent || m.blend || m.mat === 5 || m.mat === 15 || m.mat === 17);

// ---------- Scene Graph Node ----------
class Node {
  constructor(name = '', mesh = null, mat = null) {
    this.name = name; this.mesh = mesh; this.mat = mat;
    this.children = []; this.parent = null;
    this.pos = [0, 0, 0]; this.rot = [0, 0, 0]; this.scl = [1, 1, 1];
    this.world = M4.ident(); this.visible = true;
    this.bc = [0, 0, 0]; this.br = 0;
  }
  add(n) { n.parent = this; this.children.push(n); return n; }
  // World = Parent.World × Local  (أساس الـ Scene Graph)
  update(pw) {
    if (!this.visible) return;
    const local = M4.trs(this.pos, this.rot, this.scl);
    this.world = pw ? M4.mul(pw, local) : local;
    if (this.mesh) {
      if (this.mesh.instCount) { this.bc = this.mesh.instCenter; this.br = this.mesh.instRadius; }
      else { this.bc = M4.point(this.world, this.mesh.center); this.br = this.mesh.radius * M4.maxScale(this.world); }
    }
    for (const c of this.children) c.update(this.world);
  }
  collect(list) { if (!this.visible) return; if (this.mesh) list.push(this); for (const c of this.children) c.collect(list); }
}
const sceneRoot = new Node('root');
const meshCache = new Map();
function cachedMesh(key, fn) { if (!meshCache.has(key)) meshCache.set(key, uploadMesh(fn())); return meshCache.get(key); }

// ---------- Static Batching: كل الأشكال الثابتة اللي ليها نفس الخامة بتتدمج في Mesh واحد ----------
class StaticBuilder {
  constructor() { this.groups = new Map(); }
  add(matKey, geo, m, color) {
    if (!this.groups.has(matKey)) this.groups.set(matKey, new Geo());
    const g = geo.clone().transform(m);
    if (color) g.color(color);
    this.groups.get(matKey).merge(g);
  }
  box(matKey, pos, size, color, rotY = 0) { this.add(matKey, boxGeo(size[0], size[1], size[2]), M4.trs(pos, [0, rotY, 0]), color); }
  build(parent) {
    for (const [key, geo] of this.groups) parent.add(new Node('static:' + key, uploadMesh(geo), MATS[key]));
  }
}
function addInstanced(parent, name, geo, mat, list) {
  return parent.add(new Node(name, uploadMesh(geo, list), mat));
}

// ==========================================================================================
// 5) Framebuffers (Render to Texture)
// ==========================================================================================
function createTarget(w, h, hdr, depth) {
  w = Math.max(1, w | 0); h = Math.max(1, h | 0);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  if (hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  let rb = null;
  if (depth) {
    rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
  }
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, tex, rb, w, h, ok };
}
function deleteTarget(t) { if (!t) return; gl.deleteFramebuffer(t.fbo); gl.deleteTexture(t.tex); if (t.rb) gl.deleteRenderbuffer(t.rb); }
function createShadowTarget(size) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); // Hardware PCF
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, tex, size };
}
let dummyTex = null, emptyVAO = null;
const RT = { scene: null, refl: null, bloomA: null, bloomB: null, ldr: null, shadow: null };

// ==========================================================================================
// 6) الإعدادات والجودة
// ==========================================================================================
const IS_TOUCH = window.matchMedia('(pointer: coarse)').matches;
const S = {
  quality: IS_TOUCH ? 'low' : 'medium',
  showFps: true, muted: false, volume: 0.7,
  wire: false, normals: false, bbox: false, paths: false, shadows: true, reflections: true,
  time: 17.6, autoTime: false, timeSpeed: 1.5, rain: false, fog: 0.35, bloom: 0.8, exposure: 1.0,
  ceiling: true, dimmer: 1, neon: true, autoClose: true, autoRotate: false, fov: 50,
};
const QUALITY = {
  low: { dpr: 0.75, shadow: 1024, pcf: 1, bloomIt: 1, refl: 0 },
  medium: { dpr: 1.25, shadow: 2048, pcf: 1, bloomIt: 2, refl: 0.5 },
  high: { dpr: 2.0, shadow: 4096, pcf: 2, bloomIt: 3, refl: 1.0 },
};
try {
  const saved = JSON.parse(localStorage.getItem('smartGarage.settings') || '{}');
  for (const k of ['quality', 'muted', 'volume', 'showFps']) if (k in saved) S[k] = saved[k];
} catch (e) { /* localStorage مش متاح — عادي */ }
if (!QUALITY[S.quality]) S.quality = 'medium';
function saveSettings() { try { localStorage.setItem('smartGarage.settings', JSON.stringify({ quality: S.quality, muted: S.muted, volume: S.volume, showFps: S.showFps })); } catch (e) { /* ignore */ } }
const Q = () => QUALITY[S.quality];

// ==========================================================================================
// 7) أبعاد العالم
// ==========================================================================================
const X_IN = 15.85, Z_BACK = -13.85, Z_FRONT = 3.85, WALL_H = 6.5, DOOR_Z = 4.0;
const SPOTS = [-11.25, -6.75, -2.25, 2.25, 6.75, 11.25].map((x, i) => ({ i, x, z: -11.2, occ: null, reserved: null }));
const SLOTS = [-12, -6, 6, 12].map((x, i) => ({ i, x, z: 13.5, reserved: null }));
const CEIL_LAMPS = [];
for (const z of [-9.5, -3]) for (const x of [-10.5, -3.5, 3.5, 10.5]) CEIL_LAMPS.push([x, z]);
const STREET_LAMPS = [-30, -18, 18, 30];
const STATIC_COLLIDERS = [];
const rectCollider = (x0, x1, z0, z1) => STATIC_COLLIDERS.push(rectOBB(x0, x1, z0, z1));
function rectOBB(x0, x1, z0, z1) { return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, f: [0, 1], r: [1, 0], hl: Math.abs(z1 - z0) / 2, hw: Math.abs(x1 - x0) / 2 }; }

// خط Pixel صغير (5×7) لحروف اللافتة وأرقام الأماكن
const FONT = {
  G: [' ### ', '#   #', '#    ', '# ###', '#   #', '#   #', ' ### '],
  A: [' ### ', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  R: ['#### ', '#   #', '#   #', '#### ', '# #  ', '#  # ', '#   #'],
  E: ['#####', '#    ', '#    ', '#### ', '#    ', '#    ', '#####'],
  P: ['#### ', '#   #', '#   #', '#### ', '#    ', '#    ', '#    '],
  1: ['  #  ', ' ##  ', '  #  ', '  #  ', '  #  ', '  #  ', ' ### '],
  2: [' ### ', '#   #', '    #', '   # ', '  #  ', ' #   ', '#####'],
  3: ['#####', '   # ', '  #  ', '   # ', '    #', '#   #', ' ### '],
  4: ['   # ', '  ## ', ' # # ', '#  # ', '#####', '   # ', '   # '],
  5: ['#####', '#    ', '#### ', '    #', '    #', '#   #', ' ### '],
  6: ['  ## ', ' #   ', '#    ', '#### ', '#   #', '#   #', ' ### '],
};
function glyph(ch) { const out = []; (FONT[ch] || []).forEach((row, r) => { for (let c = 0; c < 5; c++) if (row[c] === '#') out.push([c, r]); }); return out; }

// ==========================================================================================
// 8) بناء المشهد الثابت
// ==========================================================================================
const dyn = {}; // أي حاجة بتتحرك أو بتتغير
function buildWorld() {
  const sb = new StaticBuilder();
  const c = hexLin;
  const rng = mulberry32(1337);
  const H = WALL_H;

  // ---------- الأرض ----------
  sb.box('grass', [0, -0.06, 0], [300, 0.1, 300], c('#4a6b2f'));
  sb.box('floor', [0, -0.05, (Z_BACK + Z_FRONT) / 2], [X_IN * 2, 0.1, Z_FRONT - Z_BACK], c('#7d8794'));
  sb.box('asphalt', [0, -0.05, 9.975], [44, 0.1, 12.25], c('#3a3d42'));
  sb.box('sidewalk', [0, -0.02, 16.85], [300, 0.1, 1.5], c('#9a9a98'));
  sb.box('asphalt', [0, -0.05, 22.3], [300, 0.1, 9.4], c('#34373c'));
  sb.box('sidewalk', [0, -0.02, 27.8], [300, 0.1, 1.6], c('#9a9a98'));
  // علامات الطريق
  const white = c('#e6e6e6'), yellow = c('#e8b923');
  for (let x = -147; x <= 147; x += 6) if (Math.abs(x) > 4.5) sb.box('groundPaint', [x, 0.004, 22.3], [3, 0.02, 0.16], yellow);
  sb.box('groundPaint', [0, 0.004, 17.85], [300, 0.02, 0.12], white);
  sb.box('groundPaint', [0, 0.004, 26.75], [300, 0.02, 0.12], white);
  for (let x = -3; x <= 3; x += 1) sb.box('groundPaint', [x, 0.006, 22.3], [0.55, 0.02, 8.3], white); // Zebra
  // أماكن الركن برا
  for (const s of SLOTS) for (const dx of [-1.5, 1.5]) sb.box('groundPaint', [s.x + dx, 0.004, 13.55], [0.1, 0.02, 4.5], white);
  sb.box('groundPaint', [0, 0.004, 9.4], [7, 0.02, 0.25], white); // Stop line
  sb.box('hazardFloor', [0, 0.006, 3.35], [7.2, 0.02, 0.8]);
  // خطوط أماكن الركن جوه
  for (const xb of [-13.5, -9, -4.5, 0, 4.5, 9, 13.5]) sb.box('groundPaint', [xb, 0.006, -11.05], [0.12, 0.02, 5.6], c('#e8e8e8'));
  sb.box('groundPaint', [0, 0.006, -8.2], [27.1, 0.02, 0.12], yellow);
  // أرقام الأماكن على الأرض
  SPOTS.forEach((s, i) => {
    const px = 0.1;
    for (const [cx, r] of glyph(String(i + 1))) sb.box('groundPaint', [s.x + (cx - 2) * px, 0.008, -9.25 + (r - 3) * px], [px * 0.85, 0.02, px * 0.85], white);
  });

  // ---------- الحيطان ----------
  const brick = c('#8f4f3a'), plinth = c('#5d6168'), cap = c('#9a9ea6');
  sb.box('brick', [0, H / 2, Z_BACK - 0.15], [X_IN * 2 + 0.6, H, 0.3], brick);
  sb.box('brick', [-X_IN - 0.15, H / 2, (Z_BACK + Z_FRONT) / 2], [0.3, H, Z_FRONT - Z_BACK + 0.6], brick);
  sb.box('brick', [X_IN + 0.15, H / 2, (Z_BACK + Z_FRONT) / 2], [0.3, H, Z_FRONT - Z_BACK + 0.6], brick);
  const zf = Z_FRONT + 0.15;
  const wallX = (x0, x1, y0, y1) => sb.box('brick', [(x0 + x1) / 2, (y0 + y1) / 2, zf], [x1 - x0, y1 - y0, 0.3], brick);
  wallX(-16.15, -13, 0, H); wallX(-7, -3.6, 0, H); wallX(3.6, 7, 0, H); wallX(13, 16.15, 0, H);
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -13 : 7, x1 = s < 0 ? -7 : 13;
    wallX(x0, x1, 0, 1.2); wallX(x0, x1, 3.6, H);
    sb.box('glass', [(x0 + x1) / 2, 2.4, zf], [6, 2.4, 0.04]);
    for (const xm of [x0 + 0.04, (x0 + x1) / 2, x1 - 0.04]) sb.box('metal', [xm, 2.4, zf], [0.08, 2.4, 0.14], c('#2b3038'));
    sb.box('metal', [(x0 + x1) / 2, 1.22, zf], [6, 0.08, 0.36], c('#2b3038'));
    sb.box('metal', [(x0 + x1) / 2, 3.58, zf], [6, 0.08, 0.2], c('#2b3038'));
  }
  wallX(-3.6, 3.6, 4.2, H);
  // كاب الحيطان من فوق
  sb.box('concrete', [0, H + 0.1, Z_BACK - 0.15], [X_IN * 2 + 0.9, 0.2, 0.5], cap);
  sb.box('concrete', [0, H + 0.1, zf], [X_IN * 2 + 0.9, 0.2, 0.5], cap);
  for (const s of [-1, 1]) sb.box('concrete', [s * (X_IN + 0.15), H + 0.1, (Z_BACK + Z_FRONT) / 2], [0.5, 0.2, Z_FRONT - Z_BACK + 0.9], cap);
  // وزرة خرسانية جوه
  sb.box('concrete', [0, 0.4, Z_BACK + 0.03], [X_IN * 2, 0.8, 0.06], plinth);
  for (const s of [-1, 1]) sb.box('concrete', [s * (X_IN - 0.03), 0.4, (Z_BACK + Z_FRONT) / 2], [0.06, 0.8, Z_FRONT - Z_BACK], plinth);
  // إطار الباب من برا
  for (const s of [-1, 1]) sb.box('metal', [s * 3.72, 2.15, 4.2], [0.2, 4.3, 0.12], c('#3a4049'));
  sb.box('metal', [0, 4.3, 4.2], [7.64, 0.2, 0.12], c('#3a4049'));
  // مسارات الباب من جوه + صندوق الأسطوانة
  for (const s of [-1, 1]) sb.box('metal', [s * 3.66, 2.1, DOOR_Z], [0.1, 4.2, 0.14], c('#5a616b'));
  sb.box('metal', [0, 4.2 + 0.425, DOOR_Z - 0.38], [7.6, 0.85, 0.95], c('#6b737e'));

  // أعمدة على الحيطة الخلفية
  for (const x of [-9, -4.5, 0, 4.5, 9]) {
    sb.box('concrete', [x, H / 2, Z_BACK + 0.225], [0.5, H, 0.45], c('#9a9ea6'));
    sb.box('hazard', [x, 0.5, Z_BACK + 0.245], [0.54, 1.0, 0.49]);
    rectCollider(x - 0.27, x + 0.27, Z_BACK, Z_BACK + 0.5);
  }
  // مصدات العجل
  for (const s of SPOTS) sb.box('plain', [s.x, 0.06, -13.15], [1.6, 0.12, 0.2], c('#e2b007'));
  // بيت الـ LED فوق كل مكان
  for (const s of SPOTS) sb.box('plain', [s.x, 3.3, Z_BACK + 0.025], [0.75, 0.26, 0.05], c('#1a1e25'));

  // ---------- السقف الزجاجي والكمرات ----------
  sb.box('glass', [0, H + 0.02, (Z_BACK + Z_FRONT) / 2], [X_IN * 2, 0.04, Z_FRONT - Z_BACK]);
  const beam = c('#2b3038');
  for (const z of [-13, -9.5, -6, -3, 0.5, 3.4]) sb.box('metal', [0, H - 0.25, z], [X_IN * 2, 0.42, 0.22], beam);
  for (const x of [-7.5, 0, 7.5]) sb.box('metal', [x, H - 0.2, (Z_BACK + Z_FRONT) / 2], [0.22, 0.3, Z_FRONT - Z_BACK], beam);
  // كشافات السقف: جسم (Instanced) + لوحة منورة (Batched) + قضبان تعليق
  const lampList = [];
  for (const [x, z] of CEIL_LAMPS) {
    lampList.push({ m: M4.translate(x, 5.62, z), color: c('#20242b') });
    sb.box('ceilPanel', [x, 5.54, z], [1.35, 0.03, 0.32], [1, 1, 1]);
    for (const dx of [-0.6, 0.6]) sb.box('metal', [x + dx, 5.86, z], [0.03, 0.4, 0.03], c('#444a53'));
  }
  addInstanced(sceneRoot, 'lampHousings', boxGeo(1.5, 0.14, 0.45), MATS.plain, lampList);
  dyn.ceilBeams = CEIL_LAMPS.map(([x, z]) => {
    const n = sceneRoot.add(new Node('beam', cachedMesh('ceilBeam', () => cylGeo(0.55, 2.4, 5.0, 24, false)), MATS.beamCeil));
    n.pos = [x, 3.0, z];
    return n;
  });

  // ---------- لوحة المعلومات + LEDs ----------
  sb.box('metal', [0, 4.95, Z_BACK + 0.53], [6.6, 1.7, 0.12], c('#1b2029'));
  dyn.boardTex = makeCanvasTex(1024, 236);
  dyn.boardMat = { mat: 15, tex: dyn.boardTex.tex, emissive: [2.2, 0, 0] };
  const board = sceneRoot.add(new Node('board', uploadMesh(quadGeo(6.3, 1.45)), dyn.boardMat));
  board.pos = [0, 4.95, Z_BACK + 0.6];
  dyn.leds = SPOTS.map((s) => {
    const m = { mat: 5, emissive: [0.2, 4, 0.6] };
    const n = sceneRoot.add(new Node('led', cachedMesh('led', () => boxGeo(0.6, 0.16, 0.06)), m));
    n.pos = [s.x, 3.3, Z_BACK + 0.07];
    return m;
  });

  // ---------- لافتات جوه ----------
  const blue = c('#1e5bd8');
  for (const side of [-1, 1]) {
    const xw = side * (X_IN - 0.03), zc = -6;
    sb.box('plain', [xw, 3.4, zc], [0.04, 1.2, 1.2], blue);
    const px = 0.13;
    for (const [cx, r] of glyph('P')) {
      const zz = side > 0 ? zc + (cx - 2) * px : zc - (cx - 2) * px;
      sb.box('plain', [side * (X_IN - 0.06), 3.4 + (3 - r) * px, zz], [0.03, px * 0.9, px * 0.9], c('#ffffff'));
    }
  }
  // طفاية حريق + صندوق خرطوم
  sb.add('plain', cylGeo(0.12, 0.12, 0.55, 16), M4.translate(-4.4, 0.45, 3.6), c('#c81e1e'));
  sb.add('plain', cylGeo(0.05, 0.07, 0.12, 10), M4.translate(-4.4, 0.78, 3.6), c('#111111'));
  sb.box('plain', [-4.4, 1.35, 3.83], [0.35, 0.45, 0.02], c('#c81e1e'));
  sb.box('plain', [-5.6, 1.4, 3.72], [0.8, 0.8, 0.22], c('#b31b1b'));

  // ---------- المكتب الزجاجي ----------
  sb.box('glass', [-10.5, 1.4, 1.425], [0.04, 2.8, 4.85]);
  sb.box('glass', [-13.175, 1.4, -1.0], [5.35, 2.8, 0.04]);
  const frame = c('#2b3038');
  for (const [x, z] of [[-10.5, -1], [-10.5, 3.8], [-15.8, -1]]) sb.box('metal', [x, 1.4, z], [0.08, 2.8, 0.08], frame);
  for (const y of [0.04, 2.8]) { sb.box('metal', [-10.5, y, 1.425], [0.08, 0.08, 4.85], frame); sb.box('metal', [-13.175, y, -1], [5.35, 0.08, 0.08], frame); }
  const wood = c('#7a5230');
  sb.box('plain', [-13.3, 0.76, 1.6], [2.2, 0.06, 0.9], wood);
  for (const [dx, dz] of [[-1, -0.38], [1, -0.38], [-1, 0.38], [1, 0.38]]) sb.box('plain', [-13.3 + dx, 0.37, 1.6 + dz], [0.06, 0.73, 0.06], c('#333333'));
  sb.box('plain', [-13.3, 1.1, 1.45], [0.8, 0.48, 0.04], c('#111318'));
  sb.box('plain', [-13.3, 0.85, 1.45], [0.06, 0.18, 0.06], c('#222222'));
  sb.box('monitorGlow', [-13.3, 1.1, 1.475], [0.72, 0.4, 0.01], [1, 1, 1]);
  sb.box('plain', [-13.3, 0.5, 2.3], [0.5, 0.08, 0.5], c('#1d2430'));
  sb.box('plain', [-13.3, 0.85, 2.55], [0.5, 0.6, 0.06], c('#1d2430'));
  sb.box('plain', [-13.3, 0.25, 2.3], [0.06, 0.5, 0.06], c('#222222'));
  sb.box('plain', [-15.5, 0.6, 2.8], [0.5, 1.2, 0.6], c('#6b7280'));
  sb.add('plain', cylGeo(0.22, 0.17, 0.45, 14), M4.translate(-15.2, 0.225, -0.4), c('#7a4a2a'));
  sb.add('foliage', sphereGeo(0.45, 12, 8), M4.translate(-15.2, 0.85, -0.4), c('#2f7a2f'));
  rectCollider(-15.85, -10.42, -1.08, 3.85);

  // ---------- الورشة (رفوف + كاوتش + براميل) ----------
  for (const z of [-0.8, 1.2, 3.2]) for (const x of [15.05, 15.75]) sb.box('metal', [x, 1.2, z], [0.05, 2.4, 0.05], c('#4b5563'));
  for (const y of [0.1, 0.8, 1.5, 2.2]) {
    sb.box('metal', [15.4, y, 1.2], [0.75, 0.04, 4.1], c('#6b7280'));
    if (y < 2.2) for (let k = 0; k < 5; k++) {
      const w = 0.2 + rng() * 0.3, h = 0.15 + rng() * 0.35;
      const col = [c('#c0392b'), c('#2e86de'), c('#f1c40f'), c('#7f8c8d'), c('#27ae60')][Math.floor(rng() * 5)];
      sb.box('plain', [15.4, y + 0.02 + h / 2, -0.5 + k * 0.85 + rng() * 0.2], [0.5, h, w], col);
    }
  }
  const tires = [];
  for (const [x, z] of [[12.4, 2.9], [13.4, 2.9], [12.9, 1.9]]) for (let k = 0; k < 4; k++) tires.push({ m: M4.trs([x, 0.12 + k * 0.25, z], [0, rng() * 3, 0]), color: [1, 1, 1] });
  addInstanced(sceneRoot, 'tires', cylGeo(0.36, 0.36, 0.24, 22), MATS.rubber, tires);
  const drums = [[12.2, -0.3, '#1f5fbf'], [13.0, -0.5, '#c0392b'], [13.8, -0.2, '#e1b12c'], [14.5, 0.6, '#1f5fbf']].map(([x, z, col]) => ({ m: M4.translate(x, 0.45, z), color: c(col) }));
  addInstanced(sceneRoot, 'drums', cylGeo(0.3, 0.3, 0.9, 20), { mat: 11, spec: 0.8, shin: 60, refl: 0.1 }, drums);
  sb.box('plain', [12.6, 0.5, 3.55], [1.0, 1.0, 0.5], c('#b91c1c'));
  for (let k = 0; k < 4; k++) sb.box('metal', [12.6, 0.25 + k * 0.22, 3.29], [0.9, 0.02, 0.02], c('#d1d5db'));
  rectCollider(11.6, 15.85, -0.9, 3.85);

  // ---------- جدران التصادم ----------
  rectCollider(-16.15, -15.85, -14.15, 4.15);
  rectCollider(15.85, 16.15, -14.15, 4.15);
  rectCollider(-16.15, 16.15, -14.15, -13.85);
  rectCollider(-16.15, -3.6, 3.85, 4.15);
  rectCollider(3.6, 16.15, 3.85, 4.15);
  rectCollider(-90, 90, -62, -60); rectCollider(-90, 90, 60, 62); rectCollider(-92, -90, -62, 62); rectCollider(90, 92, -62, 62);

  // ---------- لافتة النيون GARAGE ----------
  sb.box('plain', [0, 5.45, 4.2], [6.8, 1.55, 0.1], c('#0b0e14'));
  const px = 0.16, word = 'GARAGE', tw = (word.length * 5 + (word.length - 1) * 1.5) * px;
  [...word].forEach((ch, i) => {
    const x0 = -tw / 2 + i * 6.5 * px;
    for (const [cx, r] of glyph(ch)) sb.box('neonPink', [x0 + cx * px + px / 2, 5.45 + 0.56 - r * px - px / 2, 4.28], [0.13, 0.13, 0.06], [1, 1, 1]);
  });
  for (const y of [5.45 - 0.78, 5.45 + 0.78]) sb.box('neonCyan', [0, y, 4.28], [6.9, 0.05, 0.05], [1, 1, 1]);
  for (const x of [-3.45, 3.45]) sb.box('neonCyan', [x, 5.45, 4.28], [0.05, 1.6, 0.05], [1, 1, 1]);

  // ---------- البوابة + الكشك ----------
  sb.box('hazard', [4.25, 0.575, 8.0], [0.34, 1.15, 0.34]);
  sb.box('plain', [4.25, 1.15, 8.0], [0.5, 0.35, 0.45], c('#e5e7eb'));
  rectCollider(4.08, 4.42, 7.83, 8.17);
  sb.box('plain', [5.4, 0.725, 8.7], [0.7, 1.45, 0.55], c('#9ca3af'));
  sb.box('plain', [5.4, 1.49, 8.7], [0.85, 0.08, 0.7], c('#374151'));
  sb.box('plain', [5.4, 0.85, 8.985], [0.2, 0.04, 0.02], c('#111111'));
  rectCollider(5.05, 5.75, 8.42, 8.98);
  dyn.kioskTex = makeCanvasTex(512, 310);
  dyn.kioskMat = { mat: 15, tex: dyn.kioskTex.tex, emissive: [1.8, 0, 0] };
  const ks = sceneRoot.add(new Node('kioskScreen', uploadMesh(quadGeo(0.56, 0.34)), dyn.kioskMat));
  ks.pos = [5.4, 1.15, 8.98];

  // أعمدة صفرا (Bollards)
  for (const x of [-4.6, 4.6]) { sb.add('plain', cylGeo(0.09, 0.09, 0.9, 12), M4.translate(x, 0.45, 15.7), c('#e2b007')); rectCollider(x - 0.1, x + 0.1, 15.6, 15.8); }

  // ---------- أعمدة نور الشارع ----------
  for (const x of STREET_LAMPS) {
    sb.add('metal', cylGeo(0.09, 0.12, 6.4, 12), M4.translate(x, 3.2, 16.5), c('#2b3038'));
    sb.box('metal', [x, 6.35, 17.3], [0.1, 0.1, 1.6], c('#2b3038'));
    sb.box('metal', [x, 6.3, 18.0], [0.5, 0.14, 0.8], c('#2b3038'));
    sb.box('lampHead', [x, 6.22, 18.0], [0.42, 0.03, 0.7], [1, 1, 1]);
    rectCollider(x - 0.15, x + 0.15, 16.35, 16.65);
  }

  // ---------- شجر (Instancing) ----------
  const treePos = [[-21, -12], [-21, -5], [-21, 2], [21, -12], [21, -5], [21, 2], [-10, -19], [0, -20], [10, -19], [-36, 31.5], [-24, 32], [-10, 31.5], [10, 32], [24, 31.5], [36, 32], [-34, 10], [34, 10], [-27, -9], [27, -9]];
  const trunks = [], crowns = [];
  for (const [x, z] of treePos) {
    const s = 0.8 + rng() * 0.5;
    trunks.push({ m: M4.trs([x, 1.2 * s, z], [0, 0, 0], [s, s, s]), color: c('#5b3a24') });
    crowns.push({ m: M4.trs([x, 3.2 * s, z], [0, rng() * 3, 0], [s * 1.0, s * 1.15, s * 1.0]), color: c(['#2f6b2a', '#3c7d2e', '#2a5e2e'][Math.floor(rng() * 3)]) });
    rectCollider(x - 0.3, x + 0.3, z - 0.3, z + 0.3);
  }
  addInstanced(sceneRoot, 'trunks', cylGeo(0.18, 0.26, 2.4, 10), MATS.plain, trunks);
  addInstanced(sceneRoot, 'crowns', sphereGeo(1.6, 10, 8), MATS.foliage, crowns);

  // ---------- مباني المدينة ----------
  for (let x = -110; x <= 110; x += 15 + rng() * 6) {
    const w = 9 + rng() * 7, d = 9 + rng() * 6, h = 10 + rng() * 32;
    sb.box('building', [x, h / 2, 42 + rng() * 10 + d / 2], [w, h, d], c(['#5b6270', '#6d6a66', '#4b5563', '#7a7f87'][Math.floor(rng() * 4)]));
  }
  for (let x = -100; x <= 100; x += 20 + rng() * 8) {
    const w = 10 + rng() * 8, d = 10 + rng() * 6, h = 12 + rng() * 26;
    sb.box('building', [x, h / 2, -42 - rng() * 12 - d / 2], [w, h, d], c(['#5b6270', '#6d6a66', '#4b5563'][Math.floor(rng() * 3)]));
  }

  sb.build(sceneRoot);

  // ---------- الأجزاء الديناميكية ----------
  dyn.door = new GarageDoor(sceneRoot);
  dyn.barrier = new Barrier(sceneRoot);
  // Beacon (لمبة تحذير برتقالي بتلف)
  const bBase = sceneRoot.add(new Node('beaconBase', cachedMesh('bb', () => boxGeo(0.24, 0.12, 0.22)), MATS.metal));
  bBase.pos = [-4.4, 4.62, 4.3];
  const dome = sceneRoot.add(new Node('beaconDome', cachedMesh('bd', () => sphereGeo(0.13, 14, 10)), MATS.beaconMat));
  dome.pos = [-4.4, 4.75, 4.3];
  dyn.beaconSpin = dome.add(new Node('beaconRefl', cachedMesh('br', () => boxGeo(0.22, 0.06, 0.03)), MATS.metal));
  // كاميرا المراقبة
  const cctvBracket = sceneRoot.add(new Node('cctvBracket', cachedMesh('cb', () => boxGeo(0.08, 0.08, 0.4)), MATS.metal));
  cctvBracket.pos = [-15.62, 5.45, 3.35];
  dyn.cctv = sceneRoot.add(new Node('cctv'));
  dyn.cctv.pos = [-15.4, 5.4, 3.3];
  const cBody = dyn.cctv.add(new Node('cctvBody', cachedMesh('cbo', () => boxGeo(0.22, 0.2, 0.5)), { mat: 0, color: hexLin('#e5e7eb'), spec: 0.6, shin: 50 }));
  cBody.pos = [0, 0, 0.1];
  const cLens = dyn.cctv.add(new Node('cctvLens', cachedMesh('cl', () => cylGeo(0.07, 0.07, 0.06, 14).transform(M4.rotX(Math.PI / 2))), MATS.rubber));
  cLens.pos = [0, 0, 0.37];
  const cLed = dyn.cctv.add(new Node('cctvLed', cachedMesh('cled', () => sphereGeo(0.025, 8, 6)), MATS.cctvLed));
  cLed.pos = [0.07, 0.07, 0.36];
  dyn.cctvLedNode = cLed;
  dyn.cctvYaw0 = 2.16;

  // حلقة الاختيار + السهم فوق العربية المختارة
  dyn.ring = sceneRoot.add(new Node('selRing', uploadMesh(ringGeo(2.75, 2.95, 64)), MATS.ringMat));
  dyn.marker = sceneRoot.add(new Node('selMarker', uploadMesh(cylGeo(0.28, 0.0, 0.45, 4)), MATS.ringMat));
}

// ==========================================================================================
// 9) باب الجراج (شرايح بتتلف على أسطوانة) + البوابة
// ==========================================================================================
class GarageDoor {
  constructor(parent) {
    this.open = 0; this.target = 0; this.auto = false; this.idleT = 0; this.prev = 0;
    this.H = 4.2; this.N = 14; this.h = this.H / this.N; this.R = 0.3; this.Ht = this.H + 0.35;
    this.node = parent.add(new Node('door'));
    this.node.pos = [0, 0, DOOR_Z];
    const slatMesh = uploadMesh(boxGeo(7.2, this.h - 0.014, 0.06));
    this.slats = [];
    for (let i = 0; i < this.N; i++) this.slats.push(this.node.add(new Node('slat' + i, slatMesh, MATS.doorMetal)));
    const seal = this.slats[0].add(new Node('seal', uploadMesh(boxGeo(7.2, 0.06, 0.09)), MATS.rubber));
    seal.pos = [0, -this.h / 2 + 0.01, 0];
    const handle = this.slats[1].add(new Node('handle', uploadMesh(boxGeo(0.5, 0.06, 0.06)), MATS.metal));
    handle.pos = [0, 0, 0.05];
    this.layout();
  }
  get moving() { return Math.abs(this.target - this.open) > 0.0005; }
  get bottom() { return this.open * this.H; }
  openAuto() { if (this.target !== 1) { this.target = 1; this.auto = true; } this.idleT = 0; }
  openManual() { this.target = 1; this.auto = false; }
  close() { this.target = 0; }
  toggle() { if (this.target > 0.5) this.close(); else this.openManual(); }
  update(dt) {
    this.prev = this.open;
    if (this.moving) {
      const sp = 0.24 * (0.35 + 0.65 * Math.sin(Math.PI * clamp(this.open, 0.04, 0.96)));
      this.open = this.target > this.open ? Math.min(this.target, this.open + sp * dt) : Math.max(this.target, this.open - sp * dt);
      this.layout();
    }
    if (this.open === 0 && this.target === 0) this.auto = false;
  }
  // كل شريحة ماشية على "مسار": طالع لفوق، وبعدين بيلف على أسطوانة (حركة دائرية)
  layout() {
    for (let i = 0; i < this.N; i++) {
      const n = this.slats[i];
      const u = i * this.h + this.h / 2 + this.open * this.H;
      if (u <= this.Ht) { n.pos = [0, u, 0]; n.rot = [0, 0, 0]; }
      else {
        const th = (u - this.Ht) / this.R;
        n.pos = [0, this.Ht + this.R * Math.sin(th), -this.R + this.R * Math.cos(th)];
        n.rot = [-th, 0, 0];
      }
    }
  }
}
class Barrier {
  constructor(parent) {
    this.open = 0; this.target = 0; this.auto = false; this.idleT = 0;
    this.pivot = parent.add(new Node('barrierPivot'));
    this.pivot.pos = [4.1, 1.0, 8.0];
    const arm = this.pivot.add(new Node('arm', uploadMesh(boxGeo(8.0, 0.1, 0.09)), MATS.stripes));
    arm.pos = [-4.0, 0, 0];
    const tip = this.pivot.add(new Node('tip', uploadMesh(boxGeo(0.1, 0.14, 0.12)), { mat: 5, emissive: [3, 0.2, 0.1] }));
    tip.pos = [-7.95, 0, 0];
  }
  get moving() { return Math.abs(this.target - this.open) > 0.0005; }
  raiseAuto() { if (this.target !== 1) { this.target = 1; this.auto = true; } this.idleT = 0; }
  toggle() { if (this.target > 0.5) this.target = 0; else { this.target = 1; this.auto = false; } }
  update(dt) {
    if (this.moving) {
      const sp = 0.85 * (0.4 + 0.6 * Math.sin(Math.PI * clamp(this.open, 0.05, 0.95)));
      this.open = this.target > this.open ? Math.min(this.target, this.open + sp * dt) : Math.max(this.target, this.open - sp * dt);
    }
    if (this.open === 0 && this.target === 0) this.auto = false;
    this.pivot.rot = [0, 0, -this.open * 1.45];
  }
}

// ==========================================================================================
// 10) العربيات (Scene Graph هرمي + Bicycle Model)
// ==========================================================================================
const CAR_TYPES = {
  sedan: { name: 'سيدان', L: 4.5, W: 1.84, clear: 0.3, bodyH: 0.62, cab: { wB: 1.7, lB: 2.45, wT: 1.36, lT: 1.45, h: 0.56, z: -0.15, shift: -0.12 }, wheelR: 0.34, wheelBase: 2.7 },
  suv: { name: 'SUV', L: 4.7, W: 1.94, clear: 0.42, bodyH: 0.78, cab: { wB: 1.84, lB: 3.05, wT: 1.62, lT: 2.55, h: 0.7, z: -0.3, shift: -0.1 }, wheelR: 0.4, wheelBase: 2.85, rails: true },
  sport: { name: 'رياضية', L: 4.4, W: 1.92, clear: 0.22, bodyH: 0.52, cab: { wB: 1.66, lB: 2.0, wT: 1.24, lT: 0.95, h: 0.44, z: -0.3, shift: -0.25 }, wheelR: 0.33, wheelBase: 2.6, spoiler: true },
  pickup: { name: 'بيك أب', L: 5.1, W: 1.96, clear: 0.46, bodyH: 0.74, cab: { wB: 1.86, lB: 1.95, wT: 1.62, lT: 1.45, h: 0.7, z: 0.6, shift: -0.05 }, wheelR: 0.42, wheelBase: 3.1, bed: true },
};
const CAR_DEFS = [
  { type: 'sedan', color: '#d72638', x: -6, z: 13.5, h: Math.PI },
  { type: 'suv', color: '#1f6feb', x: 6, z: 13.5, h: Math.PI },
  { type: 'sport', color: '#f2b705', x: SPOTS[1].x, z: -11.2, h: Math.PI },
  { type: 'pickup', color: '#e9edf2', x: SPOTS[4].x, z: -11.2, h: Math.PI },
];
const cars = [];
let selected = 0;

class Car {
  constructor(id, def) {
    this.id = id; this.def = def; this.type = def.type; this.T = CAR_TYPES[def.type];
    this.colorHex = def.color;
    const T = this.T;
    this.hw = T.W / 2 + 0.12; this.hl = T.L / 2 + 0.08;
    this.height = T.clear + T.bodyH + T.cab.h + 0.07;
    this.paint = { mat: 4, color: hexLin(def.color), spec: 1.1, shin: 160, refl: 0.55 };
    this.glassM = { mat: 6, color: [0.05, 0.07, 0.09], alpha: 0.6, transparent: true, double: true, castShadow: true };
    this.headM = { mat: 5, emissive: [0.6, 0.6, 0.55] };
    this.tailM = { mat: 5, emissive: [0.3, 0.01, 0.01] };
    this.revM = { mat: 5, emissive: [0.15, 0.15, 0.15] };
    this.beamM = { mat: 17, emissive: [0, 0, 0], blend: 'add' };
    this.root = sceneRoot.add(new Node('car' + id));
    this.build();
    this.reset();
  }
  reset() {
    const d = this.def;
    this.x = d.x; this.z = d.z; this.heading = d.h;
    this.speed = 0; this.steer = 0; this.accel = 0; this.braking = false; this.lights = false;
    this.spin = 0; this.pitch = 0; this.roll = 0; this.ap = null; this.thr = 0; this.smokeAcc = 0;
    this.lastHit = 0;
    this.syncNode();
  }
  build() {
    const T = this.T, cb = T.cab, cl = T.clear, bh = T.bodyH, L = T.L, W = T.W;
    const body = this.body = this.root.add(new Node('body'));
    const paint = new Geo(), trim = new Geo(), heads = new Geo(), tails = new Geo(), revs = new Geo(), plates = new Geo();
    const put = (g, geo, pos, rot = [0, 0, 0]) => g.merge(geo.transform(M4.trs(pos, rot)));
    put(paint, taperGeo(W, L, W - 0.1, L - 0.25, bh), [0, cl + bh / 2, 0]);
    const cabGeo = taperGeo(cb.wB, cb.lB, cb.wT, cb.lT, cb.h, cb.shift);
    put(paint, boxGeo(cb.wT + 0.04, 0.07, cb.lT + 0.04), [0, cl + bh + cb.h + 0.03, cb.z + cb.shift]);
    for (const s of [-1, 1]) put(paint, boxGeo(0.2, 0.12, 0.1), [s * (W / 2 + 0.07), cl + bh + 0.12, cb.z + cb.lB / 2 - 0.25]);
    // صدامات + شبكة + تحت العربية
    for (const s of [-1, 1]) put(trim, boxGeo(W + 0.02, 0.24, 0.22), [0, cl + 0.12, s * (L / 2)]);
    put(trim, boxGeo(W * 0.5, 0.16, 0.04), [0, cl + bh * 0.55, L / 2 + 0.005]);
    put(trim, boxGeo(W - 0.2, 0.12, L - 0.6), [0, cl - 0.02, 0]);
    put(trim, cylGeo(0.05, 0.05, 0.22, 10).transform(M4.rotX(Math.PI / 2)), [W / 2 - 0.4, cl + 0.06, -L / 2 - 0.06]);
    // الأنوار
    for (const s of [-1, 1]) {
      put(heads, boxGeo(0.36, 0.11, 0.05), [s * (W / 2 - 0.27), cl + bh - 0.16, L / 2 + 0.01]);
      if (!T.spoiler) put(tails, boxGeo(0.34, 0.12, 0.05), [s * (W / 2 - 0.25), cl + bh - 0.15, -L / 2 - 0.01]);
      put(revs, boxGeo(0.12, 0.08, 0.05), [s * (W / 2 - 0.55), cl + bh - 0.15, -L / 2 - 0.01]);
    }
    if (T.spoiler) put(tails, boxGeo(W - 0.3, 0.07, 0.05), [0, cl + bh - 0.1, -L / 2 - 0.01]);
    put(plates, boxGeo(0.52, 0.12, 0.02), [0, cl + 0.22, L / 2 + 0.12]);
    put(plates, boxGeo(0.52, 0.12, 0.02), [0, cl + 0.32, -L / 2 - 0.03]);
    if (T.spoiler) {
      put(paint, boxGeo(W - 0.2, 0.05, 0.3), [0, cl + bh + 0.32, -L / 2 + 0.2]);
      for (const s of [-1, 1]) put(trim, boxGeo(0.06, 0.28, 0.1), [s * 0.55, cl + bh + 0.15, -L / 2 + 0.25]);
    }
    if (T.rails) for (const s of [-1, 1]) put(trim, boxGeo(0.05, 0.05, cb.lT), [s * (cb.wT / 2 - 0.1), cl + bh + cb.h + 0.1, cb.z + cb.shift]);
    if (T.bed) {
      const bedBack = -L / 2, bedFront = cb.z - cb.lB / 2, bedLen = bedFront - bedBack, bedZ = (bedFront + bedBack) / 2;
      for (const s of [-1, 1]) put(paint, boxGeo(0.08, 0.32, bedLen), [s * (W / 2 - 0.04), cl + bh + 0.16, bedZ]);
      put(paint, boxGeo(W, 0.32, 0.08), [0, cl + bh + 0.16, bedBack + 0.04]);
      put(trim, boxGeo(W - 0.16, 0.02, bedLen - 0.1), [0, cl + bh + 0.01, bedZ]);
    }
    const mk = (g, mat, name) => body.add(new Node(name, uploadMesh(g), mat));
    mk(paint, this.paint, 'paint');
    mk(trim, { mat: 0, color: hexLin('#16181c'), spec: 0.4, shin: 40 }, 'trim');
    mk(heads, this.headM, 'heads');
    mk(tails, this.tailM, 'tails');
    mk(revs, this.revM, 'revs');
    mk(plates, { mat: 0, color: hexLin('#f4f1e1'), spec: 0.4, shin: 30 }, 'plates');
    const cab = body.add(new Node('cabin', uploadMesh(cabGeo), this.glassM));
    cab.pos = [0, cl + bh + cb.h / 2, cb.z];

    // العجل: steerPivot → spin → (كاوتش + جنط)
    const r = T.wheelR;
    const tireMesh = cachedMesh('tire' + r, () => cylGeo(r, r, 0.26, 24).transform(M4.rotZ(Math.PI / 2)));
    const rimMesh = (side) => cachedMesh('rim' + r + side, () => {
      const g = cylGeo(r * 0.6, r * 0.6, 0.27, 16).transform(M4.rotZ(Math.PI / 2));
      for (let k = 0; k < 5; k++) g.merge(boxGeo(0.04, r * 1.1, 0.08).transform(M4.mul(M4.translate(side * 0.1, 0, 0), M4.rotX((k * TAU) / 5))));
      g.merge(cylGeo(r * 0.18, r * 0.18, 0.3, 10).transform(M4.rotZ(Math.PI / 2)));
      return g;
    });
    this.wheels = [];
    const tx = W / 2 - 0.02;
    for (const [sx, sz, front] of [[1, 1, true], [-1, 1, true], [1, -1, false], [-1, -1, false]]) {
      const pivot = this.root.add(new Node('wheelPivot'));
      pivot.pos = [sx * tx, r, sz * T.wheelBase / 2];
      const spin = pivot.add(new Node('spin'));
      spin.add(new Node('tire', tireMesh, MATS.rubber));
      spin.add(new Node('rim', rimMesh(sx), MATS.rim));
      this.wheels.push({ pivot, spin, front });
    }
    // شعاع الفوانيس (Additive cone)
    const beamGeo = new Geo();
    for (const s of [-1, 1]) {
      const g = cylGeo(0.06, 1.6, 7, 20, false).transform(M4.rotX(-Math.PI / 2));
      beamGeo.merge(g.transform(M4.mul(M4.translate(s * (W / 2 - 0.27), cl + bh - 0.16, L / 2 + 3.5), M4.rotX(0.06))));
    }
    this.beamNode = body.add(new Node('beams', uploadMesh(beamGeo), this.beamM));
  }
  get fwd() { return [Math.sin(this.heading), Math.cos(this.heading)]; }
  get right() { return [-Math.cos(this.heading), Math.sin(this.heading)]; }
  obb(x = this.x, z = this.z, h = this.heading, inflate = 0) {
    return { cx: x, cz: z, f: [Math.sin(h), Math.cos(h)], r: [Math.cos(h), -Math.sin(h)], hl: this.hl + inflate, hw: this.hw + inflate };
  }
  // ---------- القيادة اليدوية ----------
  updateManual(dt, inp) {
    const v = this.speed;
    let a = 0;
    const hasInput = Math.abs(inp.thr) > 0.05;
    if (inp.brake) { a = -Math.sign(v) * Math.min(14, Math.abs(v) / dt); }
    else if (inp.thr > 0.05) a = v < -0.2 ? 10 * inp.thr : 4.2 * inp.thr;
    else if (inp.thr < -0.05) a = v > 0.2 ? 10 * inp.thr : 3.0 * inp.thr;
    else a = -Math.sign(v) * Math.min(2.4, Math.abs(v) / dt);
    this.braking = inp.brake || (inp.thr > 0.05 && v < -0.2) || (inp.thr < -0.05 && v > 0.2);
    this.speed = clamp(v + a * dt, -5, 13);
    if (!hasInput && Math.abs(this.speed) < 0.03) this.speed = 0;
    this.accel = a; this.thr = inp.thr;
    const target = inp.steer * 0.6 * (1 - 0.45 * Math.min(Math.abs(this.speed) / 13, 1));
    this.steer = damp(this.steer, target, 6, dt);
  }
  // ---------- Bicycle Model: الدوران = السرعة ÷ المسافة بين العجل × tan(زاوية الدريكسيون) ----------
  integrate(dt) {
    const h = this.heading + (this.speed / this.T.wheelBase) * Math.tan(this.steer) * dt;
    return { x: this.x + Math.sin(h) * this.speed * dt, z: this.z + Math.cos(h) * this.speed * dt, h };
  }
  syncNode(dt = 0) {
    this.root.pos = [this.x, 0, this.z];
    this.root.rot = [0, this.heading, 0];
    if (dt) {
      this.spin += (this.speed / this.T.wheelR) * dt;
      this.pitch = damp(this.pitch, clamp(-this.accel * 0.006, -0.045, 0.045), 8, dt);
      this.roll = damp(this.roll, clamp(this.steer * this.speed * 0.012, -0.05, 0.05), 6, dt);
    }
    this.body.rot = [this.pitch, 0, this.roll];
    for (const w of this.wheels) {
      w.pivot.rot = [0, w.front ? this.steer : 0, 0];
      w.spin.rot = [this.spin, 0, 0];
    }
  }
  updateLights(night) {
    const L = this.lights;
    this.headM.emissive = L ? [9, 8.6, 7.6] : [0.55, 0.55, 0.5];
    const tailBase = L ? 1.8 : 0.22;
    this.tailM.emissive = this.braking ? [7, 0.25, 0.12] : [tailBase, tailBase * 0.04, tailBase * 0.03];
    this.revM.emissive = this.speed < -0.05 ? [5, 5, 4.6] : [0.12, 0.12, 0.12];
    this.beamNode.visible = L;
    const k = 0.05 + 0.13 * night;
    this.beamM.emissive = [k, k * 0.95, k * 0.82];
  }
  headlightSpots() {
    const T = this.T, out = [];
    const m = this.root.world;
    const dir = V3.norm(M4.dir(m, [0, -0.1, 1]));
    for (const s of [-1, 1]) out.push({ pos: M4.point(m, [s * (T.W / 2 - 0.27), T.clear + T.bodyH - 0.16, T.L / 2 + 0.15]), dir });
    return out;
  }
  exhaustPos() { return M4.point(this.root.world, [this.T.W / 2 - 0.4, this.T.clear + 0.06, -this.T.L / 2 - 0.2]); }
}

function isInside(car) { return car.z < 3.9 && Math.abs(car.x) < 15.9; }
function inSpot(car) { for (const s of SPOTS) if (Math.abs(car.x - s.x) < 1.6 && car.z < -8.4 && car.z > -13.6) return s.i; return -1; }
function inSlot(car) { for (const s of SLOTS) if (Math.abs(car.x - s.x) < 1.4 && Math.abs(car.z - s.z) < 1.8) return s.i; return -1; }

// ==========================================================================================
// 11) التصادم: OBB + Separating Axis Theorem
// ==========================================================================================
function obbOverlap(a, b) {
  const axes = [a.f, a.r, b.f, b.r];
  for (const ax of axes) {
    const ca = a.cx * ax[0] + a.cz * ax[1], cb = b.cx * ax[0] + b.cz * ax[1];
    const ra = a.hl * Math.abs(a.f[0] * ax[0] + a.f[1] * ax[1]) + a.hw * Math.abs(a.r[0] * ax[0] + a.r[1] * ax[1]);
    const rb = b.hl * Math.abs(b.f[0] * ax[0] + b.f[1] * ax[1]) + b.hw * Math.abs(b.r[0] * ax[0] + b.r[1] * ax[1]);
    if (Math.abs(ca - cb) > ra + rb) return false;   // لقينا محور فاصل → مفيش تصادم
  }
  return true;
}
function pointOBBDist(px, pz, o) {
  const dx = px - o.cx, dz = pz - o.cz;
  const lf = dx * o.f[0] + dz * o.f[1], lr = dx * o.r[0] + dz * o.r[1];
  return Math.hypot(Math.max(Math.abs(lf) - o.hl, 0), Math.max(Math.abs(lr) - o.hw, 0));
}
const DOOR_RECT = rectOBB(-3.6, 3.6, 3.75, 4.1);
const ARM_RECT = rectOBB(-3.9, 4.1, 7.92, 8.08);
function dynamicColliders(car) {
  const list = [];
  if (dyn.door.bottom < car.height + 0.1) list.push(DOOR_RECT);
  if (dyn.barrier.open < 0.85) list.push(ARM_RECT);
  return list;
}
function collides(car, o) {
  for (const s of STATIC_COLLIDERS) if (obbOverlap(o, s)) return { type: 'wall' };
  for (const s of dynamicColliders(car)) if (obbOverlap(o, s)) return { type: s === DOOR_RECT ? 'door' : 'barrier' };
  for (const other of cars) if (other !== car && obbOverlap(o, other.obb())) return { type: 'car', car: other };
  return null;
}
function zoneHasCar(rect) { return cars.some((c) => obbOverlap(c.obb(), rect)); }
const DOOR_ZONE = rectOBB(-3.8, 3.8, 2.0, 6.0);
const BARRIER_ZONE = rectOBB(-4.0, 4.2, 6.6, 9.4);

// ==========================================================================================
// 12) المسارات: Catmull-Rom Spline + القيادة الذاتية
// ==========================================================================================
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
class Path {
  constructor(pts, reverse = false) {
    this.reverse = reverse;
    const poly = [], n = pts.length;
    for (let i = 0; i < n - 1; i++) {
      const p0 = pts[Math.max(i - 1, 0)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(i + 2, n - 1)];
      const steps = Math.max(4, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * 5));
      for (let s = 0; s < steps; s++) { const t = s / steps; poly.push([catmull(p0[0], p1[0], p2[0], p3[0], t), catmull(p0[1], p1[1], p2[1], p3[1], t)]); }
    }
    poly.push(pts[n - 1].slice());
    // نشيل النقط المكررة عشان الـ tangent ميبقاش صفر
    for (let i = poly.length - 1; i > 0; i--) if (Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]) < 1e-3) poly.splice(i, 1);
    if (poly.length < 2) poly.push([poly[0][0] + 1e-3, poly[0][1] + 1e-3]);
    this.poly = poly; this.cum = [0];
    for (let i = 1; i < poly.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]));
    this.len = this.cum[this.cum.length - 1];
  }
  sample(s) {
    s = clamp(s, 0, this.len);
    let lo = 0, hi = this.cum.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (this.cum[mid] < s) lo = mid; else hi = mid; }
    const seg = this.cum[hi] - this.cum[lo] || 1e-6, t = (s - this.cum[lo]) / seg;
    const a = this.poly[lo], b = this.poly[hi];
    const tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { x: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), tx: (b[0] - a[0]) / tl, tz: (b[1] - a[1]) / tl };
  }
  angle(s) { const q = this.sample(s); return Math.atan2(q.tx, q.tz); }
  firstS(pred) { for (let i = 0; i < this.poly.length; i++) if (pred(this.poly[i])) return this.cum[i]; return -1; }
}
class Autopilot {
  constructor(car, segs, kind) {
    this.car = car; this.segs = segs; this.kind = kind;
    this.i = 0; this.s = 0; this.v = 0; this.gates = []; this.waitReason = ''; this.blockedT = 0; this.done = false;
    this.spot = -1; this.slot = -1; this.logged = false;
  }
  addGate(type, pred, cond, request, label) {
    for (let si = 0; si < this.segs.length; si++) {
      if (this.segs[si].reverse) continue;
      const s = this.segs[si].firstS(pred);
      if (s >= 0) { this.gates.push({ type, seg: si, s, cond, request, label, passed: false }); return; }
    }
  }
  update(dt) {
    const car = this.car, seg = this.segs[this.i];
    let stopAt = seg.len;
    this.waitReason = '';
    for (const g of this.gates) {
      if (g.passed) continue;
      if (g.seg > this.i || g.s - this.s < 16) g.request();   // نطلب فتح الباب/البوابة بدري
      if (g.seg !== this.i) continue;
      if (g.cond()) { if (this.s >= g.s) { g.passed = true; this.onGatePassed(g); } }
      else { stopAt = Math.min(stopAt, g.s); if (g.s - this.s < 2.5) this.waitReason = g.label; }
    }
    const vmax = seg.reverse ? 1.7 : 3.6;
    const remain = Math.max(0, stopAt - this.s);
    let vt = Math.min(vmax, Math.sqrt(2 * 1.5 * remain) + (remain > 0.03 ? 0.12 : 0));
    // استشعار العربيات قدامي
    const look = Math.min(this.s + Math.max(this.v, 0.8) * 0.6 + 0.3, seg.len);
    const q = seg.sample(look);
    let ang = Math.atan2(q.tx, q.tz) + (seg.reverse ? Math.PI : 0);
    const probe = car.obb(q.x, q.z, ang, 0.05);
    const blocker = cars.find((o) => o !== car && obbOverlap(probe, o.obb()));
    if (blocker) { vt = 0; this.waitReason = 'مستنية الطريق يفضى'; this.blockedT += dt; } else this.blockedT = 0;
    this.v = this.v < vt ? Math.min(vt, this.v + 2.2 * dt) : Math.max(vt, this.v - 5 * dt);
    const prevV = this.v;
    this.s = Math.min(this.s + this.v * dt, stopAt);
    const p = seg.sample(this.s);
    car.x = p.x; car.z = p.z;
    ang = Math.atan2(p.tx, p.tz) + (seg.reverse ? Math.PI : 0);
    car.heading = dampAngle(car.heading, ang, 12, dt);
    car.speed = seg.reverse ? -this.v : this.v;
    car.accel = (seg.reverse ? -1 : 1) * (this.v - prevV) / Math.max(dt, 1e-3);
    let k = wrapAngle(seg.angle(this.s + 0.6) - seg.angle(this.s)) / 0.6;
    if (seg.reverse) k = -k;
    car.steer = damp(car.steer, clamp(Math.atan(car.T.wheelBase * k), -0.6, 0.6), 8, dt);
    car.braking = this.v > vt + 0.05 || (vt === 0 && this.v < 0.05);
    if (this.s >= seg.len - 0.02 && stopAt >= seg.len) {
      if (this.i < this.segs.length - 1) { this.i++; this.s = 0; this.v = 0; }
      else this.done = true;
    }
  }
  onGatePassed(g) {
    if (g.type === 'barrier') logKiosk(this.kind === 'enter' ? 'in' : 'out', this.car);
  }
}
function makeSegments(car, way) {
  const p = [car.x, car.z], f = car.fwd, segs = [];
  let start = p, h = f;
  const target = way[0] || [0, 0];
  const to = [target[0] - p[0], target[1] - p[1]], tl = Math.hypot(to[0], to[1]) || 1;
  if ((f[0] * to[0] + f[1] * to[1]) / tl < -0.25) {
    // K-turn: رجوع بزاوية عشان العربية تلف ناحية الهدف
    const r = car.right, side = (to[0] * r[0] + to[1] * r[1]) > 0 ? 1 : -1;
    const d = [-r[0] * side, -r[1] * side];
    const r1 = [p[0] - f[0] * 1.4 + d[0] * 0.25, p[1] - f[1] * 1.4 + d[1] * 0.25];
    const r2 = [p[0] - f[0] * 2.6 + d[0] * 1.2, p[1] - f[1] * 2.6 + d[1] * 1.2];
    const r3 = [p[0] - f[0] * 3.0 + d[0] * 2.6, p[1] - f[1] * 3.0 + d[1] * 2.6];
    segs.push(new Path([p, r1, r2, r3], true));
    const td = [r3[0] - r2[0], r3[1] - r2[1]], tdl = Math.hypot(td[0], td[1]) || 1;
    h = [-td[0] / tdl, -td[1] / tdl]; start = r3;
  }
  segs.push(new Path([start, [start[0] + h[0] * 1.8, start[1] + h[1] * 1.8], ...way], false));
  return segs;
}
function cancelAP(car, msg) {
  if (!car.ap) return;
  if (car.ap.spot >= 0 && SPOTS[car.ap.spot].reserved === car.id) SPOTS[car.ap.spot].reserved = null;
  if (car.ap.slot >= 0 && SLOTS[car.ap.slot].reserved === car.id) SLOTS[car.ap.slot].reserved = null;
  car.ap = null; car.braking = false;
  if (msg) toast(msg, 'warn');
}
function chooseSpot(car) {
  let best = -1, bd = 1e9;
  for (const s of SPOTS) {
    if (s.occ !== null || (s.reserved !== null && s.reserved !== car.id)) continue;
    const d = Math.abs(s.x - car.x); if (d < bd) { bd = d; best = s.i; }
  }
  return best;
}
function chooseSlot(car) {
  let best = -1, bd = 1e9;
  for (const s of SLOTS) {
    if (s.reserved !== null && s.reserved !== car.id) continue;
    if (cars.some((o) => o !== car && inSlot(o) === s.i)) continue;
    const d = Math.abs(s.x - car.x); if (d < bd) { bd = d; best = s.i; }
  }
  return best;
}
const gateDoor = () => dyn.door.open > 0.88;
const gateBarrier = () => dyn.barrier.open > 0.96;
function planEnter(car) {
  if (car.ap) cancelAP(car);
  if (inSpot(car) >= 0 && isInside(car)) { toast(`العربية ${car.id + 1} مركونة جوه بالفعل 👌`, 'info'); return; }
  const k = chooseSpot(car);
  if (k < 0) { toast('الجراج مليان! مفيش أماكن فاضية 🚫', 'bad'); audio.beep(300, 0.25, 0.2); return; }
  const sx = SPOTS[k].x;
  const approach = [[sx * 0.35, -2.8], [sx * 0.8, -5.6], [sx, -7.9], [sx, -9.6], [sx, -11.2]];
  let way;
  const inside = isInside(car);
  if (!inside) {
    const outside = [[car.x * 0.55, 10.0], [car.x * 0.12, 9.4], [0, 8.0], [0, 5.5], [0, 2.8], [0, 0.3]];
    way = outside.filter((p) => p[1] < car.z - 1.0).concat(approach);
  } else {
    way = approach.filter((p) => p[1] < car.z - 0.8);
    if (!way.length) way = [[sx, -11.2]];
  }
  const ap = new Autopilot(car, makeSegments(car, way), 'enter');
  ap.spot = k; SPOTS[k].reserved = car.id;
  if (car.z > 8.3) ap.addGate('barrier', (p) => p[1] < 10.6 && Math.abs(p[0]) < 3, gateBarrier, () => dyn.barrier.raiseAuto(), 'مستنية البوابة تتفتح');
  if (car.z > 4.3) ap.addGate('door', (p) => p[1] < 6.8 && Math.abs(p[0]) < 3.5, gateDoor, () => dyn.door.openAuto(), 'مستنية الباب يتفتح');
  car.ap = ap;
  toast(`🚗 العربية ${car.id + 1} رايحة تركن في المكان ${k + 1}`, 'info');
}
function planExit(car) {
  if (car.ap) cancelAP(car);
  if (!isInside(car)) { toast('العربية دي برا الجراج أصلاً 🙂', 'info'); return; }
  const j = chooseSlot(car);
  if (j < 0) { toast('مفيش مكان فاضي برا!', 'bad'); return; }
  const x1 = SLOTS[j].x, s1 = Math.sign(x1);
  const outWay = [[0, 4.0], [0, 6.8], [0, 9.4], [0, 12.0], [x1 * 0.22, 15.6], [x1 * 0.5, 18.2], [x1 + s1 * 0.5, 20.6], [x1 + s1 * 2.6, 19.4], [x1 + s1 * 1.2, 16.8], [x1, 15.0], [x1, 13.5]];
  let segs;
  const k = inSpot(car);
  if (k >= 0 && Math.abs(wrapAngle(car.heading - Math.PI)) < 0.6) {
    // مناورة الخروج: رجوع لورا مع لف، وبعدين قدام ناحية الباب
    const sx = SPOTS[k].x, s = Math.sign(sx) || 1;
    const E = [sx + s * 2.4, -5.0], Ep = [sx + s * 1.0, -6.0];
    const rev = new Path([[car.x, car.z], [sx, -9.6], [sx, -8.0], Ep, E], true);
    const td = [E[0] - Ep[0], E[1] - Ep[1]], tdl = Math.hypot(td[0], td[1]);
    const h = [-td[0] / tdl, -td[1] / tdl];
    const W1 = [E[0] + h[0] * 1.6, E[1] + h[1] * 1.6], W2 = [W1[0] - s * 3.0, -4.8], W3 = [W2[0] * 0.3, -1.6];
    segs = [rev, new Path([E, W1, W2, W3, [0, 1.2], ...outWay], false)];
  } else {
    const way = [[lerp(car.x, 0, 0.6), -1.3], [0, 1.2], ...outWay].filter((p) => p[1] > car.z + 0.8);
    segs = makeSegments(car, way);
  }
  const ap = new Autopilot(car, segs, 'exit');
  ap.slot = j; SLOTS[j].reserved = car.id;
  if (car.z < 3.5) ap.addGate('door', (p) => p[1] > 0.8 && Math.abs(p[0]) < 3.5, gateDoor, () => dyn.door.openAuto(), 'مستنية الباب يتفتح');
  if (car.z < 7.9) ap.addGate('barrier', (p) => p[1] > 5.4 && Math.abs(p[0]) < 3, gateBarrier, () => dyn.barrier.raiseAuto(), 'مستنية البوابة تتفتح');
  car.ap = ap;
  toast(`🚙 العربية ${car.id + 1} خارجة من الجراج`, 'info');
}
function autoPark(car) {
  if (isInside(car) && inSpot(car) >= 0) { toast(`العربية ${car.id + 1} مركونة بالفعل في المكان ${inSpot(car) + 1}`, 'info'); return; }
  planEnter(car);
}

// ==========================================================================================
// 13) نظام الجزيئات (Particle System)
// ==========================================================================================
class Particles {
  constructor(max) {
    this.max = max; this.list = []; this.buf = new Float32Array(max * 8); this.count = 0;
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    this.vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.buf.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    gl.bindVertexArray(null);
  }
  emit(o) { if (this.list.length < this.max) this.list.push(Object.assign({ life: 1, max: 1, s0: 0.2, s1: 0.5, a0: 1, a1: 0, g: 0, drag: 0, c: [1, 1, 1] }, o, { max: o.life })); }
  update(dt) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.life -= dt;
      if (p.life <= 0) { L[i] = L[L.length - 1]; L.pop(); continue; }
      p.v[1] -= p.g * dt;
      const d = Math.max(0, 1 - p.drag * dt);
      p.v[0] *= d; p.v[1] *= d; p.v[2] *= d;
      p.p[0] += p.v[0] * dt; p.p[1] += p.v[1] * dt; p.p[2] += p.v[2] * dt;
    }
  }
  upload(tint = [1, 1, 1]) {
    let n = 0;
    for (const p of this.list) {
      const t = 1 - p.life / p.max, o = n * 8;
      const fadeIn = Math.min(1, t * 8);
      this.buf[o] = p.p[0]; this.buf[o + 1] = p.p[1]; this.buf[o + 2] = p.p[2]; this.buf[o + 3] = lerp(p.s0, p.s1, t);
      this.buf[o + 4] = p.c[0] * tint[0]; this.buf[o + 5] = p.c[1] * tint[1]; this.buf[o + 6] = p.c[2] * tint[2]; this.buf[o + 7] = lerp(p.a0, p.a1, t) * fadeIn;
      n++;
    }
    this.count = n;
    if (n) { gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.buf, 0, n * 8); }
  }
}
let smoke = null, glow = null;
const rain = { drops: [], N: 1500 };
function initRain() {
  rain.drops = [];
  for (let i = 0; i < rain.N; i++) rain.drops.push([rand(-30, 30), rand(0, 22), rand(-30, 30), rand(0.8, 1.2)]);
}
function updateRain(dt) {
  if (env.rain < 0.01) return;
  const cx = cam.target[0], cz = cam.target[2];
  for (const d of rain.drops) {
    d[1] -= 19 * d[3] * dt; d[0] += 1.5 * dt;
    if (d[1] < 0 || Math.abs(d[0] - cx) > 30 || Math.abs(d[2] - cz) > 30) { d[0] = cx + rand(-30, 30); d[2] = cz + rand(-30, 30); d[1] = rand(12, 24); }
  }
}

// ==========================================================================================
// 14) الكاميرا
// ==========================================================================================
const ORBIT_DEFAULT = { yaw: 0.62, pitch: 0.42, dist: 36, target: [0, 1.2, -4] };
const cam = {
  mode: 'intro', eye: [0, 20, 60], target: [0, 1, -4], fov: 50, near: 0.1,
  orbit: { yaw: ORBIT_DEFAULT.yaw, pitch: ORBIT_DEFAULT.pitch, dist: ORBIT_DEFAULT.dist, target: ORBIT_DEFAULT.target.slice(), vy: 0, vp: 0 },
  trans: null, chaseEye: null, shake: 0, introT: 0, dragging: false,
};
const CAM_MODES = ['orbit', 'chase', 'fps', 'top', 'cctv'];
const CAM_NAMES = { orbit: 'حرة', chase: 'تتبع', fps: 'جوه العربية', top: 'من فوق', cctv: 'كاميرا المراقبة' };
function orbitEye(o) { const cp = Math.cos(o.pitch); return [o.target[0] + o.dist * cp * Math.sin(o.yaw), o.target[1] + o.dist * Math.sin(o.pitch), o.target[2] + o.dist * cp * Math.cos(o.yaw)]; }
function setCamMode(m, instant = false) {
  if (cam.mode === 'intro') endIntro(true);
  if (m === cam.mode && !instant) return;
  cam.trans = instant ? null : { t: 0, eye: cam.eye.slice(), target: cam.target.slice(), fov: cam.fov };
  if (m === 'chase') cam.chaseEye = null;
  cam.mode = m;
  $$('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === m));
  $('#cctv-overlay').hidden = m !== 'cctv';
}
function orbitFromCurrent() {
  const o = cam.orbit, d = V3.sub(cam.eye, cam.target), dist = V3.len(d);
  o.target = cam.target.slice(); o.dist = clamp(dist, 6, 90);
  o.yaw = Math.atan2(d[0], d[2]); o.pitch = clamp(Math.asin(clamp(d[1] / dist, -1, 1)), 0.05, 1.5);
  o.vy = o.vp = 0;
  cam.trans = null; cam.mode = 'orbit';
  $$('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === 'orbit'));
  $('#cctv-overlay').hidden = true;
}
function applyPreset(p) {
  const o = cam.orbit;
  setCamMode('orbit');
  if (!cam.trans) cam.trans = { t: 0, eye: cam.eye.slice(), target: cam.target.slice(), fov: cam.fov };
  cam.trans.t = 0; cam.trans.eye = cam.eye.slice(); cam.trans.target = cam.target.slice(); cam.trans.fov = cam.fov;
  o.vy = o.vp = 0;
  o.target = ORBIT_DEFAULT.target.slice();
  if (p === 'front') { o.yaw = 0; o.pitch = 0.26; o.dist = 33; }
  else if (p === 'side') { o.yaw = Math.PI / 2; o.pitch = 0.3; o.dist = 36; }
  else if (p === 'top') { o.yaw = 0.0001; o.pitch = 1.45; o.dist = 40; }
  else { o.yaw = ORBIT_DEFAULT.yaw; o.pitch = ORBIT_DEFAULT.pitch; o.dist = ORBIT_DEFAULT.dist; }
}
function desiredCam(dt) {
  const car = cars[selected];
  switch (cam.mode) {
    case 'intro': {
      const k = easeInOut(clamp(cam.introT / 7.5, 0, 1));
      const o = { yaw: lerp(-2.6, ORBIT_DEFAULT.yaw, k), pitch: lerp(0.08, ORBIT_DEFAULT.pitch, k) + Math.sin(k * Math.PI) * 0.12, dist: lerp(68, ORBIT_DEFAULT.dist, k), target: lerp3([0, 4, -2], ORBIT_DEFAULT.target, k) };
      return { eye: orbitEye(o), target: o.target, fov: S.fov, near: 0.1 };
    }
    case 'chase': {
      const f = car.fwd, back = car.speed < -0.3 ? -1 : 1;
      const want = [car.x - f[0] * 7.5 * back, 3.2, car.z - f[1] * 7.5 * back];
      if (isInside(car)) { want[0] = clamp(want[0], -15.2, 15.2); want[2] = clamp(want[2], -13.3, 3.4); want[1] = Math.min(want[1], 5.2); }
      cam.chaseEye = cam.chaseEye ? lerp3(cam.chaseEye, want, 1 - Math.exp(-3.5 * dt)) : want;
      return { eye: cam.chaseEye, target: [car.x + f[0] * 2, 0.9, car.z + f[1] * 2], fov: S.fov + 6, near: 0.1 };
    }
    case 'fps': {
      const m = car.root.world, T = car.T;
      const eye = M4.point(m, [0.36, T.clear + T.bodyH + 0.42, T.cab.z + 0.05]);
      const t = M4.point(m, [0.36, T.clear + T.bodyH + 0.1, T.cab.z + 10]);
      return { eye, target: t, fov: 72, near: 0.05 };
    }
    case 'top': return { eye: [car.x, 24, car.z + 4.5], target: [car.x, 0, car.z], fov: 50, near: 0.1 };
    case 'cctv': {
      const m = dyn.cctv.world;
      const eye = M4.point(m, [0, 0, 0.45]);
      return { eye, target: M4.point(m, [0, 0, 1.45]), fov: 68, near: 0.1 };
    }
    default: {
      const o = cam.orbit;
      return { eye: orbitEye(o), target: o.target, fov: S.fov, near: 0.1 };
    }
  }
}
function updateCamera(dt) {
  if (cam.mode === 'intro') { cam.introT += dt; if (cam.introT >= 7.5) endIntro(false); }
  if (cam.mode === 'orbit') {
    const o = cam.orbit;
    if (!cam.dragging) { o.yaw += o.vy * dt; o.pitch += o.vp * dt; o.vy *= Math.exp(-4 * dt); o.vp *= Math.exp(-4 * dt); }
    if (S.autoRotate) o.yaw += 0.12 * dt;
    o.pitch = clamp(o.pitch, 0.04, 1.5); o.dist = clamp(o.dist, 6, 90);
  }
  // CCTV pan
  const t = performance.now() / 1000;
  dyn.cctv.rot = [0.3, dyn.cctvYaw0 + Math.sin(t * 0.25) * 0.45, 0];
  const d = desiredCam(dt);
  if (cam.trans) {
    cam.trans.t += dt / 1.1;
    const k = easeInOut(clamp(cam.trans.t, 0, 1));
    cam.eye = lerp3(cam.trans.eye, d.eye, k); cam.target = lerp3(cam.trans.target, d.target, k); cam.fov = lerp(cam.trans.fov, d.fov, k);
    if (cam.trans.t >= 1) cam.trans = null;
  } else { cam.eye = d.eye; cam.target = d.target; cam.fov = d.fov; }
  cam.near = d.near;
  if (cam.shake > 0.001) {
    cam.eye = V3.add(cam.eye, [rand(-1, 1) * cam.shake, rand(-1, 1) * cam.shake, rand(-1, 1) * cam.shake]);
    cam.shake *= Math.exp(-7 * dt);
  }
}
function startIntro() {
  cam.mode = 'intro'; cam.introT = 0; cam.trans = null;
  $('#skip-intro').hidden = false;
}
function endIntro(skipped) {
  if (cam.mode !== 'intro') return;
  $('#skip-intro').hidden = true;
  const o = cam.orbit;
  o.yaw = ORBIT_DEFAULT.yaw; o.pitch = ORBIT_DEFAULT.pitch; o.dist = ORBIT_DEFAULT.dist; o.target = ORBIT_DEFAULT.target.slice(); o.vy = o.vp = 0;
  cam.trans = skipped ? { t: 0, eye: cam.eye.slice(), target: cam.target.slice(), fov: cam.fov } : null;
  cam.mode = 'orbit';
  $$('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === 'orbit'));
  qualityProbe.start = performance.now();
  if (!welcomed) { welcomed = true; setTimeout(() => toast('👋 أهلاً! اختار عربية واضغط "دخول الجراج"، أو سوق بنفسك بـ WASD', 'info', 5200), 400); }
}
let welcomed = false;

// ==========================================================================================
// 15) البيئة: الوقت والشمس والسما والمطر
// ==========================================================================================
const env = { rain: 0, wet: 0, night: 0, lamps: 0 };
function computeEnv(dt) {
  if (S.autoTime && !paused) { S.time = (S.time + dt * S.timeSpeed * 0.1) % 24; }
  env.rain = damp(env.rain, S.rain ? 1 : 0, 1.2, dt);
  env.wet = S.rain ? Math.min(1, env.wet + dt * 0.15) : Math.max(0, env.wet - dt * 0.05);
  const a = ((S.time - 6) / 12) * Math.PI;
  const sun = V3.norm([Math.cos(a) * 0.8, Math.sin(a), 0.42]);
  const elev = sun[1];
  const day = smoothstep(-0.08, 0.25, elev);
  const sunset = Math.exp(-Math.pow((elev - 0.04) / 0.14, 2));
  const night = 1 - smoothstep(-0.12, 0.06, elev);
  let zenith = lerp3([0.004, 0.007, 0.02], [0.1, 0.28, 0.75], day);
  zenith = lerp3(zenith, [0.18, 0.16, 0.38], sunset * 0.55);
  let horizon = lerp3([0.02, 0.035, 0.07], [0.55, 0.72, 0.92], day);
  horizon = lerp3(horizon, [1.0, 0.42, 0.16], sunset * 0.85);
  const r = env.rain;
  if (r > 0) { const g = (c) => { const l = (c[0] + c[1] + c[2]) / 3; return lerp3(c, [l * 0.7, l * 0.72, l * 0.78], r * 0.75); }; zenith = g(zenith); horizon = g(horizon); }
  const moon = V3.norm([-Math.cos(a) * 0.6, Math.max(0.35, -Math.sin(a)), 0.35]);
  let lightDir, lightCol;
  if (elev > -0.02) {
    lightDir = sun;
    const warm = lerp3([1, 0.45, 0.2], [1, 0.95, 0.88], smoothstep(0.02, 0.45, elev));
    lightCol = mul3(warm, 3.2 * smoothstep(-0.02, 0.12, elev) * (1 - r * 0.65));
  } else {
    lightDir = moon;
    lightCol = mul3([0.42, 0.52, 0.85], 0.35 * night * (1 - r * 0.5));
  }
  Object.assign(env, {
    sun, moon, elev, day, sunset, night, zenith, horizon, lightDir, lightCol,
    sunVis: smoothstep(-0.05, 0.05, elev) * (1 - r * 0.9),
    skyAmb: V3.add(mul3(zenith, 0.85), [0.012, 0.016, 0.03]),
    groundAmb: V3.add(lerp3([0.01, 0.01, 0.015], [0.2, 0.18, 0.15], day), [0.006, 0.006, 0.01]),
    groundSky: lerp3([0.01, 0.012, 0.02], [0.18, 0.2, 0.18], day),
    fogCol: lerp3(horizon, mul3(horizon, 0.9), 0.5),
    fogDen: 0.0009 + S.fog * 0.009 + r * 0.008,
    lamps: smoothstep(0.15, -0.02, elev),
    exposure: S.exposure * (1 + night * 0.7) * (1 + r * 0.25),
  });
}

// ==========================================================================================
// 16) الصوت (Web Audio — كله متولد بالكود)
// ==========================================================================================
const audio = {
  ctx: null, master: null,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = S.muted ? 0 : S.volume; this.master.connect(ctx.destination);
    // ضوضاء بيضا
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    // الموتور
    this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
    this.engFilter = ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 400;
    this.eo1 = ctx.createOscillator(); this.eo1.type = 'sawtooth'; this.eo1.frequency.value = 45;
    this.eo2 = ctx.createOscillator(); this.eo2.type = 'square'; this.eo2.frequency.value = 22.5;
    const g2 = ctx.createGain(); g2.gain.value = 0.5;
    this.eo1.connect(this.engFilter); this.eo2.connect(g2); g2.connect(this.engFilter);
    this.engFilter.connect(this.engGain); this.engGain.connect(this.master);
    this.eo1.start(); this.eo2.start();
    // موتور الباب
    this.motGain = ctx.createGain(); this.motGain.gain.value = 0;
    const mo = ctx.createOscillator(); mo.type = 'sawtooth'; mo.frequency.value = 52;
    const mf = ctx.createBiquadFilter(); mf.type = 'lowpass'; mf.frequency.value = 260;
    mo.connect(mf); mf.connect(this.motGain);
    const mn = ctx.createBufferSource(); mn.buffer = nb; mn.loop = true;
    const mbf = ctx.createBiquadFilter(); mbf.type = 'bandpass'; mbf.frequency.value = 1100; mbf.Q.value = 2;
    const mng = ctx.createGain(); mng.gain.value = 0.25;
    mn.connect(mbf); mbf.connect(mng); mng.connect(this.motGain);
    this.motGain.connect(this.master); mo.start(); mn.start();
    // المطر
    this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
    const rn = ctx.createBufferSource(); rn.buffer = nb; rn.loop = true;
    const rl = ctx.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 2600;
    const rh = ctx.createBiquadFilter(); rh.type = 'highpass'; rh.frequency.value = 350;
    rn.connect(rl); rl.connect(rh); rh.connect(this.rainGain); this.rainGain.connect(this.master); rn.start();
  },
  setMaster() { if (this.master) this.master.gain.setTargetAtTime(S.muted ? 0 : S.volume, this.ctx.currentTime, 0.05); },
  tone(freq, dur, vol = 0.2, type = 'sine', delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  },
  beep(f = 1250, d = 0.07, v = 0.15) { this.tone(f, d, v, 'sine'); },
  chime() { this.tone(880, 0.25, 0.12); this.tone(1320, 0.35, 0.12, 'sine', 0.12); },
  click() { this.tone(1800, 0.03, 0.05, 'triangle'); },
  horn() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    f.type = 'lowpass'; f.frequency.value = 1800;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.02); g.gain.setValueAtTime(0.16, t + 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    for (const fr of [392, 466]) { const o = this.ctx.createOscillator(); o.type = 'square'; o.frequency.value = fr; o.connect(f); o.start(t); o.stop(t + 0.6); }
    f.connect(g); g.connect(this.master);
  },
  crash(strength = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noiseBuf; f.type = 'lowpass'; f.frequency.value = 900;
    g.gain.setValueAtTime(0.4 * strength, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + 0.5);
    this.tone(70, 0.3, 0.3 * strength, 'sine');
  },
  update(car, motorOn, rainAmt) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, v = Math.abs(car.speed);
    const f = 42 + v * 9 + Math.abs(car.thr) * 12;
    this.eo1.frequency.setTargetAtTime(f, t, 0.08); this.eo2.frequency.setTargetAtTime(f / 2, t, 0.08);
    this.engFilter.frequency.setTargetAtTime(300 + v * 80 + Math.abs(car.thr) * 300, t, 0.1);
    this.engGain.gain.setTargetAtTime(0.035 + Math.min(v / 13, 1) * 0.06 + Math.abs(car.thr) * 0.02, t, 0.15);
    this.motGain.gain.setTargetAtTime(motorOn ? 0.05 : 0, t, 0.1);
    this.rainGain.gain.setTargetAtTime(rainAmt * 0.12, t, 0.3);
  },
};

// ==========================================================================================
// 17) Canvas → Texture (لوحة المعلومات + شاشة الكشك)
// ==========================================================================================
function makeCanvasTex(w, h) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return {
    cv, ctx, tex, key: '',
    upload() {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    },
  };
}
const kioskLog = [];
function logKiosk(dir, car) {
  kioskLog.unshift(`${dir === 'in' ? '⬇ دخول' : '⬆ خروج'} — سيارة ${car.id + 1} — ${fmtTime(S.time)}`);
  kioskLog.length = Math.min(kioskLog.length, 3);
  audio.beep(1600, 0.08, 0.08);
}
const FONT_AR = '"Cairo", "Segoe UI", Tahoma, sans-serif';
function drawBoards(force = false) {
  const free = SPOTS.filter((s) => s.occ === null && s.reserved === null).length;
  const timeStr = fmtTime(S.time);
  // ---- لوحة المعلومات ----
  const B = dyn.boardTex, bkey = `${free}|${timeStr}|${SPOTS.map((s) => (s.occ !== null ? 1 : s.reserved !== null ? 2 : 0)).join('')}`;
  if (force || B.key !== bkey) {
    B.key = bkey;
    const c = B.ctx, w = B.cv.width, h = B.cv.height;
    const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#050a14'); g.addColorStop(1, '#0b1a33');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(79,140,255,0.8)'; c.lineWidth = 4; c.strokeRect(6, 6, w - 12, h - 12);
    c.direction = 'ltr'; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillStyle = '#7fb0ff'; c.font = `800 56px ${FONT_AR}`; c.fillText('SMART GARAGE', 34, 72);
    c.fillStyle = '#9fb3d9'; c.font = `600 40px ${FONT_AR}`; c.fillText('🕒 ' + timeStr, 34, 160);
    // مربعات الأماكن
    SPOTS.forEach((s, i) => {
      const x = 390 + i * 46, st = s.occ !== null ? 1 : s.reserved !== null ? 2 : 0;
      c.fillStyle = st === 1 ? '#ff4d5e' : st === 2 ? '#ffb545' : '#2ad6a8';
      c.fillRect(x, 140, 36, 40);
      c.fillStyle = '#06101f'; c.font = `800 24px ${FONT_AR}`; c.textAlign = 'center'; c.fillText(String(i + 1), x + 18, 161);
      c.textAlign = 'left';
    });
    c.direction = 'rtl'; c.textAlign = 'right';
    c.fillStyle = '#cfe0ff'; c.font = `700 40px ${FONT_AR}`; c.fillText('الأماكن المتاحة', w - 34, 66);
    c.fillStyle = free === 0 ? '#ff4d5e' : free <= 2 ? '#ffb545' : '#2ad6a8';
    c.font = `800 96px ${FONT_AR}`; c.direction = 'ltr'; c.textAlign = 'right'; c.fillText(`${free} / 6`, w - 34, 158);
    B.upload();
  }
  // ---- شاشة الكشك ----
  const K = dyn.kioskTex, bOpen = dyn.barrier.open > 0.5;
  const kkey = `${bOpen}|${kioskLog.join('|')}|${timeStr}`;
  if (force || K.key !== kkey) {
    K.key = kkey;
    const c = K.ctx, w = K.cv.width, h = K.cv.height;
    c.fillStyle = '#071226'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#4f8cff'; c.fillRect(0, 0, w, 64);
    c.direction = 'rtl'; c.textAlign = 'right'; c.textBaseline = 'middle';
    c.fillStyle = '#ffffff'; c.font = `800 36px ${FONT_AR}`; c.fillText('بوابة الجراج', w - 20, 34);
    c.direction = 'ltr'; c.textAlign = 'left'; c.font = `700 28px ${FONT_AR}`; c.fillText(timeStr, 20, 34);
    c.direction = 'rtl'; c.textAlign = 'right';
    c.fillStyle = bOpen ? '#2ad6a8' : '#ff6b6b'; c.font = `800 38px ${FONT_AR}`;
    c.fillText(bOpen ? 'البوابة مفتوحة ✓' : 'البوابة مقفولة ✋', w - 20, 112);
    c.fillStyle = '#9fb3d9'; c.font = `600 26px ${FONT_AR}`;
    if (!kioskLog.length) c.fillText('أهلاً بيك في Smart Garage', w - 20, 178);
    kioskLog.forEach((line, i) => { c.fillStyle = i === 0 ? '#e9eefb' : '#7d8db0'; c.fillText(line, w - 20, 178 + i * 44); });
    K.upload();
  }
}

// ==========================================================================================
// 18) الرسم (Rendering)
// ==========================================================================================
const drawList = [];
const frameU = { vp: null, lightVP: M4.ident(), pointPos: new Float32Array(16 * 4), pointCol: new Float32Array(16 * 3), numPoint: 0, spotPos: new Float32Array(8 * 4), spotDir: new Float32Array(8 * 4), spotCol: new Float32Array(8 * 4), numSpot: 0 };
let lineVAO = null, lineVBO = null;
const LINE_MAX = 60000;
const lineData = new Float32Array(LINE_MAX * 7);
let lineCount = 0;
function pushLine(a, b, c) {
  if (lineCount + 2 > LINE_MAX) return;
  let o = lineCount * 7;
  lineData.set(a, o); lineData.set(c, o + 3); o += 7;
  lineData.set(b, o); lineData.set(c, o + 3);
  lineCount += 2;
}
function pushBox(m, mn, mx, c) {
  const P_ = [];
  for (let i = 0; i < 8; i++) P_.push(M4.point(m, [i & 1 ? mx[0] : mn[0], i & 2 ? mx[1] : mn[1], i & 4 ? mx[2] : mn[2]]));
  for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) pushLine(P_[a], P_[b], c);
}
function initDynamicBuffers() {
  lineVAO = gl.createVertexArray(); gl.bindVertexArray(lineVAO);
  lineVBO = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, lineVBO);
  gl.bufferData(gl.ARRAY_BUFFER, lineData.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
  gl.enableVertexAttribArray(9); gl.vertexAttribPointer(9, 4, gl.FLOAT, false, 28, 12);
  gl.bindVertexArray(null);
  emptyVAO = gl.createVertexArray();
  dummyTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, dummyTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  smoke = new Particles(700);
  glow = new Particles(500);
  initRain();
}

// ---------- تجميع الأنوار كل فريم ----------
function collectLights(t) {
  const pts = [];
  const P_ = (pos, col, range) => pts.push({ pos, col, range });
  if (S.ceiling) for (const [x, z] of CEIL_LAMPS) P_([x, 5.35, z], mul3([1, 0.92, 0.8], 30 * S.dimmer), 15);
  if (env.lamps > 0.01) for (const x of STREET_LAMPS) P_([x, 6.0, 18.0], mul3([1, 0.62, 0.3], 45 * env.lamps), 20);
  if (S.neon) P_([0, 5.4, 5.6], mul3([1, 0.15, 0.55], 6 * neonFlicker), 9);
  if (beacon.on) P_([-4.4, 4.75, 4.7], mul3([1, 0.45, 0.05], 10 * beacon.pulse), 8);
  P_([-13.2, 2.6, 1.4], mul3([1, 0.85, 0.7], 3.5), 6);
  P_([5.4, 1.3, 9.4], mul3([0.3, 0.6, 1], 1.6), 3.5);
  frameU.numPoint = Math.min(16, pts.length);
  for (let i = 0; i < frameU.numPoint; i++) {
    frameU.pointPos.set([...pts[i].pos, pts[i].range], i * 4);
    frameU.pointCol.set(pts[i].col, i * 3);
  }
  let ns = 0;
  const ci = Math.cos(13 * Math.PI / 180), co = Math.cos(27 * Math.PI / 180);
  for (const car of cars) {
    if (!car.lights) continue;
    for (const sp of car.headlightSpots()) {
      if (ns >= 8) break;
      frameU.spotPos.set([...sp.pos, 26], ns * 4);
      frameU.spotDir.set([...sp.dir, co], ns * 4);
      frameU.spotCol.set([...mul3([1, 0.95, 0.85], 70), ci], ns * 4);
      ns++;
    }
  }
  frameU.numSpot = ns;
}

function setFrameUniforms(p, vp, camPos, reflOn) {
  const u = p.u;
  gl.uniformMatrix4fv(u.uViewProj, false, vp);
  gl.uniformMatrix4fv(u.uLightVP, false, frameU.lightVP);
  gl.uniform3fv(u.uCamPos, camPos);
  gl.uniform3fv(u.uLightDir, env.lightDir); gl.uniform3fv(u.uLightCol, env.lightCol);
  gl.uniform3fv(u.uSkyAmb, env.skyAmb); gl.uniform3fv(u.uGroundAmb, env.groundAmb);
  gl.uniform3fv(u.uZenith, env.zenith); gl.uniform3fv(u.uHorizon, env.horizon);
  gl.uniform3fv(u.uFogCol, env.fogCol); gl.uniform1f(u.uFogDen, env.fogDen);
  gl.uniform1i(u.uShadowOn, S.shadows ? 1 : 0);
  gl.uniform1f(u.uShadowTexel, 1 / RT.shadow.size);
  gl.uniform1i(u.uPCF, Q().pcf);
  gl.uniform1i(u.uNumPoint, frameU.numPoint);
  gl.uniform4fv(u.uPointPos, frameU.pointPos); gl.uniform3fv(u.uPointCol, frameU.pointCol);
  gl.uniform1i(u.uNumSpot, frameU.numSpot);
  gl.uniform4fv(u.uSpotPos, frameU.spotPos); gl.uniform4fv(u.uSpotDir, frameU.spotDir); gl.uniform4fv(u.uSpotCol, frameU.spotCol);
  gl.uniform1i(u.uReflOn, reflOn ? 1 : 0);
  gl.uniform2f(u.uViewport, RT.scene.w, RT.scene.h);
  gl.uniform1f(u.uTime, performance.now() / 1000);
  gl.uniform1f(u.uWet, env.wet); gl.uniform1f(u.uNight, env.night);
  gl.uniform1i(u.uDebug, S.normals ? 1 : 0);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, RT.shadow.tex);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, reflOn ? RT.refl.tex : dummyTex);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, dummyTex);
}
let lastMat = null;
function setMaterial(p, m) {
  if (m === lastMat) return;
  lastMat = m;
  const u = p.u;
  gl.uniform3fv(u.uColor, m.color || [1, 1, 1]);
  gl.uniform1f(u.uAlpha, m.alpha !== undefined ? m.alpha : 1);
  gl.uniform1i(u.uMat, m.mat || 0);
  gl.uniform1f(u.uSpec, m.spec !== undefined ? m.spec : 0.25);
  gl.uniform1f(u.uShin, m.shin !== undefined ? m.shin : 24);
  gl.uniform1f(u.uRefl, m.refl || 0);
  gl.uniform3fv(u.uEmissive, m.emissive || [0, 0, 0]);
  gl.uniform1i(u.uDouble, m.double ? 1 : 0);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, m.tex || dummyTex);
}
function drawNode(p, n) {
  gl.uniformMatrix4fv(p.u.uModel, false, n.world);
  setMaterial(p, n.mat);
  gl.bindVertexArray(n.mesh.vao);
  if (n.mesh.instCount) gl.drawElementsInstanced(gl.TRIANGLES, n.mesh.count, n.mesh.type, 0, n.mesh.instCount);
  else gl.drawElements(gl.TRIANGLES, n.mesh.count, n.mesh.type, 0);
  stats.calls++; stats.tris += n.mesh.tris * (n.mesh.instCount || 1);
}
function drawFullscreen() { gl.bindVertexArray(emptyVAO); gl.drawArrays(gl.TRIANGLES, 0, 3); stats.calls++; }

// ---------- Pass 1: Shadow Map (من عين الضوء) ----------
function renderShadowPass() {
  const L = env.lightDir, center = [0, 0, -1];
  const lv = M4.lookAt(V3.add(center, V3.mul(L, 70)), center, [0, 1, 0]);
  const lp = M4.ortho(-36, 36, -36, 36, 1, 150);
  frameU.lightVP = M4.mul(lp, lv);
  if (!S.shadows) return;
  gl.bindFramebuffer(gl.FRAMEBUFFER, RT.shadow.fbo);
  gl.viewport(0, 0, RT.shadow.size, RT.shadow.size);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2.0, 4.0);
  const p = P.shadow;
  gl.useProgram(p.prog);
  gl.uniformMatrix4fv(p.u.uLightVP, false, frameU.lightVP);
  for (const n of drawList) {
    if (!castsShadow(n.mat)) continue;
    gl.uniformMatrix4fv(p.u.uModel, false, n.world);
    gl.bindVertexArray(n.mesh.vao);
    if (n.mesh.instCount) gl.drawElementsInstanced(gl.TRIANGLES, n.mesh.count, n.mesh.type, 0, n.mesh.instCount);
    else gl.drawElements(gl.TRIANGLES, n.mesh.count, n.mesh.type, 0);
    stats.calls++;
  }
  gl.disable(gl.POLYGON_OFFSET_FILL);
}

function drawSky(vp, camPos) {
  const p = P.sky;
  gl.useProgram(p.prog);
  gl.uniformMatrix4fv(p.u.uInvVP, false, M4.invert(vp));
  gl.uniform3fv(p.u.uCamPos, camPos);
  gl.uniform3fv(p.u.uZenith, env.zenith); gl.uniform3fv(p.u.uHorizon, env.horizon); gl.uniform3fv(p.u.uGround, env.groundSky);
  gl.uniform3fv(p.u.uSunDir, env.sun); gl.uniform3fv(p.u.uSunCol, [1, 0.85, 0.6]); gl.uniform3fv(p.u.uMoonDir, env.moon);
  gl.uniform1f(p.u.uNight, env.night); gl.uniform1f(p.u.uTime, performance.now() / 1000);
  gl.uniform1f(p.u.uRain, env.rain); gl.uniform1f(p.u.uSunVis, env.sunVis);
  gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
  drawFullscreen();
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
}

// ---------- Pass 2/3: المشهد (عادي أو معكوس للانعكاس) ----------
function renderScenePass(vp, camPos, isRefl, reflOn) {
  const planes = frustumPlanes(vp);
  if (!S.wire) drawSky(vp, camPos);
  if (S.wire && !isRefl) { drawWire(vp); return; }
  const p = P.main;
  gl.useProgram(p.prog);
  setFrameUniforms(p, vp, camPos, reflOn);
  lastMat = null;
  const transp = [];
  for (const n of drawList) {
    const m = n.mat;
    if (isRefl && m.ground) continue;
    if (!sphereVisible(planes, n.bc, n.br)) continue;   // Frustum Culling
    if (m.transparent || m.blend) { transp.push(n); continue; }
    drawNode(p, n);
  }
  // الشفاف: من البعيد للقريب
  transp.sort((a, b) => V3.len(V3.sub(b.bc, camPos)) - V3.len(V3.sub(a.bc, camPos)));
  gl.enable(gl.BLEND); gl.depthMask(false);
  for (const n of transp) {
    if (n.mat.blend === 'add') gl.blendFunc(gl.ONE, gl.ONE);
    else gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    drawNode(p, n);
  }
  if (!isRefl) {
    drawLines(vp);
    drawParticles(vp);
  }
  gl.depthMask(true); gl.disable(gl.BLEND);
}
function drawLines(vp) {
  if (!lineCount) return;
  const p = P.line;
  gl.useProgram(p.prog);
  gl.uniformMatrix4fv(p.u.uVP, false, vp);
  gl.uniformMatrix4fv(p.u.uModel, false, M4.ident());
  gl.bindVertexArray(lineVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, lineVBO);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, lineData, 0, lineCount * 7);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.drawArrays(gl.LINES, 0, lineCount);
  stats.calls++;
}
function drawParticles(vp) {
  const p = P.part;
  gl.useProgram(p.prog);
  gl.uniformMatrix4fv(p.u.uVP, false, vp);
  gl.uniform1f(p.u.uScale, RT.scene.h * (1 / Math.tan((cam.fov * Math.PI) / 360)) * 0.5);
  const amb = clamp(0.25 + env.day * 0.75, 0, 1);
  smoke.upload([amb, amb, amb]);
  if (smoke.count) { gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(smoke.vao); gl.drawArrays(gl.POINTS, 0, smoke.count); stats.calls++; }
  glow.upload();
  if (glow.count) { gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.bindVertexArray(glow.vao); gl.drawArrays(gl.POINTS, 0, glow.count); stats.calls++; }
}
function drawWire(vp) {
  gl.clearColor(0.02, 0.03, 0.06, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  const p = P.line;
  gl.useProgram(p.prog);
  gl.uniformMatrix4fv(p.u.uVP, false, vp);
  for (const n of drawList) {
    const m = n.mat;
    const col = m.mat === 4 ? [...(m.color || [1, 1, 1]).map((x) => Math.pow(x, 1 / 2.2)), 1] : m.ground ? [0.15, 0.3, 0.55, 1] : [0.35, 0.75, 1, 1];
    gl.vertexAttrib4f(9, col[0] * 2, col[1] * 2, col[2] * 2, 1);
    gl.bindVertexArray(n.mesh.lvao);
    const mats = n.mesh.instCount ? n.mesh.instMats : [n.world];
    for (const mm of mats) { gl.uniformMatrix4fv(p.u.uModel, false, mm); gl.drawElements(gl.LINES, n.mesh.lcount, n.mesh.type, 0); stats.calls++; }
  }
  drawLines(vp);
}

function render() {
  const W = canvas.width, H = canvas.height;
  stats.calls = 0; stats.tris = 0;
  const proj = M4.perspective((cam.fov * Math.PI) / 180, W / H, cam.near, 650);
  const view = M4.lookAt(cam.eye, cam.target, [0, 1, 0]);
  const vp = M4.mul(proj, view);
  frameU.vp = vp; frameU.proj = proj;
  sceneRoot.update(null);
  drawList.length = 0; sceneRoot.collect(drawList);
  buildDebugLines();

  renderShadowPass();

  // Planar Reflection: نرسم المشهد مقلوب حوالين y=0 في Texture
  const reflOn = S.reflections && Q().refl > 0 && !S.wire && RT.refl && RT.refl.ok;
  if (reflOn) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, RT.refl.fbo);
    gl.viewport(0, 0, RT.refl.w, RT.refl.h);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const vpR = M4.mul(vp, M4.scale(1, -1, 1));
    renderScenePass(vpR, [cam.eye[0], -cam.eye[1], cam.eye[2]], true, false);
  }

  // المشهد الأساسي في Framebuffer HDR
  gl.bindFramebuffer(gl.FRAMEBUFFER, RT.scene.fbo);
  gl.viewport(0, 0, RT.scene.w, RT.scene.h);
  gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  renderScenePass(vp, cam.eye, false, reflOn);

  // ---------- Post-processing ----------
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  // Bloom: Bright pass → Blur أفقي/رأسي (ping-pong)
  gl.bindFramebuffer(gl.FRAMEBUFFER, RT.bloomA.fbo); gl.viewport(0, 0, RT.bloomA.w, RT.bloomA.h);
  gl.useProgram(P.bright.prog);
  gl.uniform1f(P.bright.u.uThreshold, RT.hdr ? 1.15 : 0.8);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, RT.scene.tex);
  drawFullscreen();
  gl.useProgram(P.blur.prog);
  for (let i = 0; i < Q().bloomIt; i++) {
    const spread = 1 + i;
    gl.bindFramebuffer(gl.FRAMEBUFFER, RT.bloomB.fbo);
    gl.bindTexture(gl.TEXTURE_2D, RT.bloomA.tex);
    gl.uniform2f(P.blur.u.uDir, spread / RT.bloomA.w, 0);
    drawFullscreen();
    gl.bindFramebuffer(gl.FRAMEBUFFER, RT.bloomA.fbo);
    gl.bindTexture(gl.TEXTURE_2D, RT.bloomB.tex);
    gl.uniform2f(P.blur.u.uDir, 0, spread / RT.bloomA.h);
    drawFullscreen();
  }
  // Composite: Tone mapping + Bloom + Vignette + CCTV
  gl.bindFramebuffer(gl.FRAMEBUFFER, RT.ldr.fbo); gl.viewport(0, 0, RT.ldr.w, RT.ldr.h);
  const pc = P.comp;
  gl.useProgram(pc.prog);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, RT.scene.tex);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, RT.bloomA.tex);
  gl.uniform1f(pc.u.uBloomStr, S.wire ? 0.3 : S.bloom);
  gl.uniform1f(pc.u.uExposure, S.wire || S.normals ? 1 : env.exposure);
  gl.uniform1f(pc.u.uTime, performance.now() / 1000);
  gl.uniform1f(pc.u.uCCTV, cam.mode === 'cctv' ? 1 : 0);
  gl.uniform1f(pc.u.uHDR, RT.hdr ? 1 : 0);
  gl.uniform2f(pc.u.uRes, RT.ldr.w, RT.ldr.h);
  drawFullscreen();
  // FXAA للشاشة
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
  gl.useProgram(P.fxaa.prog);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, RT.ldr.tex);
  gl.uniform2f(P.fxaa.u.uRcp, 1 / RT.ldr.w, 1 / RT.ldr.h);
  drawFullscreen();
  gl.enable(gl.DEPTH_TEST);
}

function resize() {
  const r = stageEl.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, Q().dpr);
  const w = Math.max(2, Math.round(r.width * dpr)), h = Math.max(2, Math.round(r.height * dpr));
  if (canvas.width === w && canvas.height === h && RT.scene) return;
  canvas.width = w; canvas.height = h;
  buildTargets();
}
function buildTargets() {
  const w = canvas.width, h = canvas.height;
  for (const k of ['scene', 'refl', 'bloomA', 'bloomB', 'ldr']) { deleteTarget(RT[k]); RT[k] = null; }
  let hdr = HDR;
  RT.scene = createTarget(w, h, hdr, true);
  if (!RT.scene.ok) { deleteTarget(RT.scene); hdr = false; RT.scene = createTarget(w, h, false, true); }
  RT.hdr = hdr;
  const rq = Q().refl;
  if (rq > 0) RT.refl = createTarget(w * rq, h * rq, hdr, true);
  RT.bloomA = createTarget(w / 2, h / 2, hdr, false);
  RT.bloomB = createTarget(w / 2, h / 2, hdr, false);
  RT.ldr = createTarget(w, h, false, false);
  const sz = Math.min(Q().shadow, gl.getParameter(gl.MAX_TEXTURE_SIZE));
  if (!RT.shadow || RT.shadow.size !== sz) {
    if (RT.shadow) { gl.deleteFramebuffer(RT.shadow.fbo); gl.deleteTexture(RT.shadow.tex); }
    RT.shadow = createShadowTarget(sz);
  }
}

// ---------- خطوط الشرح (Debug) ----------
function buildDebugLines() {
  lineCount = 0;
  const t = performance.now() / 1000;
  // المطر
  if (env.rain > 0.01) {
    const a = 0.35 * env.rain;
    const col = [0.7 * (0.4 + env.day * 0.6), 0.78 * (0.4 + env.day * 0.6), 0.9 * (0.4 + env.day * 0.6), a];
    for (const d of rain.drops) {
      if (d[2] < Z_FRONT + 0.2 && d[2] > Z_BACK - 0.3 && Math.abs(d[0]) < X_IN + 0.3) continue; // مفيش مطر جوه (السقف زجاج)
      pushLine([d[0], d[1], d[2]], [d[0] - 0.05, d[1] + 0.55, d[2]], col);
    }
  }
  // حساسات الركن
  const car = cars[selected];
  if (sensor.active) {
    const m = car.root.world, back = sensor.dir < 0;
    for (let k = 0; k < 3; k++) {
      const rr = 0.6 + k * 0.6, lit = sensor.dist < [0.6, 1.2, 1.9][k];
      const col = lit ? [[1, 0.2, 0.25, 0.95], [1, 0.7, 0.15, 0.9], [0.2, 1, 0.6, 0.85]][k] : [0.6, 0.7, 0.9, 0.25];
      const zb = back ? -car.hl : car.hl, sgn = back ? -1 : 1;
      let prev = null;
      for (let i = 0; i <= 12; i++) {
        const a = (-0.6 + (i / 12) * 1.2);
        const pt = M4.point(m, [Math.sin(a) * (car.hw + rr * 0.3), 0.05, zb + sgn * (Math.cos(a) * rr)]);
        if (prev) pushLine(prev, pt, col);
        prev = pt;
      }
    }
  }
  // Bounding boxes
  if (S.bbox) {
    for (const c of cars) {
      const hit = c.lastHit && performance.now() - c.lastHit < 400;
      pushBox(c.root.world, [-c.hw, 0.02, -c.hl], [c.hw, c.height, c.hl], hit ? [1, 0.2, 0.2, 1] : [0.3, 1, 0.5, 1]);
    }
    for (const s of STATIC_COLLIDERS) {
      if (Math.abs(s.cx) > 60 || Math.abs(s.cz) > 50) continue;
      pushBox(M4.ident(), [s.cx - s.hw, 0.02, s.cz - s.hl], [s.cx + s.hw, 0.7, s.cz + s.hl], [1, 0.75, 0.2, 0.9]);
    }
    if (dyn.door.bottom < 2.1) pushBox(M4.ident(), [DOOR_RECT.cx - DOOR_RECT.hw, 0, DOOR_RECT.cz - DOOR_RECT.hl], [DOOR_RECT.cx + DOOR_RECT.hw, 2, DOOR_RECT.cz + DOOR_RECT.hl], [1, 0.3, 0.3, 1]);
  }
  // مسارات Catmull-Rom
  if (S.paths) {
    for (const c of cars) {
      if (!c.ap) continue;
      c.ap.segs.forEach((seg, si) => {
        const col = seg.reverse ? [1, 0.7, 0.2, 1] : [0.3, 0.85, 1, 1];
        for (let i = 0; i < seg.poly.length - 1; i++) {
          if (si < c.ap.i || (si === c.ap.i && seg.cum[i + 1] < c.ap.s)) continue;
          if (Math.floor(seg.cum[i] * 2 - t * 4) % 2 === 0) continue; // خط منقط متحرك
          pushLine([seg.poly[i][0], 0.06, seg.poly[i][1]], [seg.poly[i + 1][0], 0.06, seg.poly[i + 1][1]], col);
        }
      });
      for (const g of c.ap.gates) {
        if (g.passed) continue;
        const q = c.ap.segs[g.seg].sample(g.s);
        pushLine([q.x - 1, 0.08, q.z], [q.x + 1, 0.08, q.z], g.cond() ? [0.2, 1, 0.5, 1] : [1, 0.25, 0.3, 1]);
      }
    }
  }
}

// ==========================================================================================
// 19) المحاكاة
// ==========================================================================================
let paused = false;
const beacon = { on: false, pulse: 0 };
let neonFlicker = 1, neonTimer = 0;
const sensor = { active: false, dist: 9, dir: 0, beepT: 0 };
let crashToastT = 0, simTime = 0, doorSafetyT = 0;

function readDrive() {
  const k = input.keys, h = input.hold;
  let thr = (k.has('KeyW') || k.has('ArrowUp') || h.up ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') || h.down ? 1 : 0);
  let st = (k.has('KeyA') || k.has('ArrowLeft') || h.left ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') || h.right ? 1 : 0);
  if (input.joy.active) { thr += -input.joy.y; st += -input.joy.x; }
  return { thr: clamp(thr, -1, 1), steer: clamp(st, -1, 1), brake: k.has('Space') || h.brake };
}

function simulate(dt) {
  simTime += dt;
  const door = dyn.door, barrier = dyn.barrier;
  door.update(dt);
  barrier.update(dt);

  // ---- العربيات ----
  const inp = readDrive();
  cars.forEach((car, idx) => {
    const isSel = idx === selected;
    if (car.ap) {
      if (isSel && (Math.abs(inp.thr) > 0.1 || Math.abs(inp.steer) > 0.1)) { cancelAP(car, `✋ إلغاء القيادة الذاتية — العربية ${car.id + 1} معاك`); }
    }
    if (car.ap) {
      car.ap.update(dt);
      if (car.ap && car.ap.blockedT > 8) cancelAP(car, `العربية ${car.id + 1} مش لاقية طريق — تم إلغاء الركن`);
      if (car.ap && car.ap.done) {
        const ap = car.ap;
        car.speed = 0; car.braking = false;
        if (ap.kind === 'enter') { SPOTS[ap.spot].reserved = null; toast(`🅿 العربية ${car.id + 1} اتركنت في المكان ${ap.spot + 1}`, 'ok'); audio.chime(); }
        else { SLOTS[ap.slot].reserved = null; toast(`✅ العربية ${car.id + 1} خرجت واتركنت برا`, 'ok'); audio.chime(); }
        car.ap = null;
      }
    } else {
      car.updateManual(dt, isSel && !paused ? inp : { thr: 0, steer: 0, brake: false });
      if (Math.abs(car.speed) > 0.0001 || Math.abs(car.steer) > 0.001) {
        const np = car.integrate(dt);
        let hit = collides(car, car.obb(np.x, np.z, np.h));
        if (hit && collides(car, car.obb())) hit = null; // لو العربية متداخلة أصلاً نسيبها تتحرك تطلع
        if (hit) {
          const impact = Math.abs(car.speed);
          car.speed = -car.speed * 0.25; car.lastHit = performance.now();
          if (impact > 1.4) crashFx(car, impact, hit);
        } else { car.x = np.x; car.z = np.z; car.heading = np.h; }
      }
    }
    car.syncNode(dt);
    car.updateLights(env.night);
    // دخان الشكمان
    const engine = isSel || car.ap || Math.abs(car.speed) > 0.1;
    if (engine) {
      car.smokeAcc += dt * (5 + Math.abs(car.thr) * 25 + Math.abs(car.speed) * 2);
      const ep = car.exhaustPos(), f = car.fwd;
      while (car.smokeAcc > 1) {
        car.smokeAcc -= 1;
        smoke.emit({ p: ep.slice(), v: [-f[0] * 0.6 + rand(-0.15, 0.15), 0.35 + rand(0, 0.25), -f[1] * 0.6 + rand(-0.15, 0.15)], life: rand(1.2, 2.0), s0: 0.12, s1: 0.9, a0: 0.22, a1: 0, c: [0.6, 0.6, 0.62], drag: 0.8, g: -0.05 });
      }
    }
  });

  // ---- إشغال الأماكن ----
  for (const s of SPOTS) s.occ = null;
  for (const car of cars) { const k = inSpot(car); if (k >= 0 && !(car.ap && car.ap.kind === 'exit' && car.ap.i > 0)) SPOTS[k].occ = car.id; }

  // ---- حساس أمان الباب ----
  const carUnderDoor = zoneHasCar(rectOBB(-3.7, 3.7, 3.0, 5.0));
  doorSafetyT -= dt;
  if (door.target === 0 && door.open > 0.02 && carUnderDoor) {
    door.target = 1;
    if (doorSafetyT <= 0) { toast('⚠️ حساس الأمان: في عربية تحت الباب! الباب رجع يفتح', 'warn'); audio.beep(700, 0.2, 0.15); doorSafetyT = 3; }
  }
  // ---- الإغلاق التلقائي ----
  const needDoor = cars.some((c) => c.ap && c.ap.gates.some((g) => g.type === 'door' && !g.passed)) || zoneHasCar(DOOR_ZONE);
  if (door.auto && S.autoClose && door.target === 1 && door.open >= 0.999 && !needDoor) { door.idleT += dt; if (door.idleT > 2.5) { door.close(); door.idleT = 0; } }
  else door.idleT = 0;
  const needBarrier = cars.some((c) => c.ap && c.ap.gates.some((g) => g.type === 'barrier' && !g.passed)) || zoneHasCar(BARRIER_ZONE);
  if (barrier.auto && barrier.target === 1 && barrier.open >= 0.999 && !needBarrier) { barrier.idleT += dt; if (barrier.idleT > 1.5) { barrier.target = 0; barrier.idleT = 0; } }
  else barrier.idleT = 0;
  if (barrier.target === 0 && barrier.open > 0.05 && zoneHasCar(rectOBB(-3.9, 4.1, 7.2, 8.8))) barrier.target = 1;

  // ---- Beacon + نيون + LED ----
  beacon.on = door.moving || barrier.moving;
  beacon.pulse = beacon.on ? 0.5 + 0.5 * Math.sin(simTime * 12) : 0;
  dyn.beaconSpin.rot = [0, simTime * 9, 0];
  MATS.beaconMat.emissive = beacon.on ? [9 * (0.3 + beacon.pulse), 3.2 * (0.3 + beacon.pulse), 0.2] : [0.4, 0.15, 0.02];
  neonTimer -= dt;
  if (neonTimer <= 0) { neonFlicker = Math.random() < 0.08 ? 0.15 : 1; neonTimer = neonFlicker < 1 ? rand(0.04, 0.12) : rand(0.3, 2.5); }
  const nk = S.neon ? neonFlicker * (0.55 + 0.45 * env.night) : 0.03;
  MATS.neonPink.emissive = mul3([8, 0.8, 3.5], nk);
  MATS.neonCyan.emissive = mul3([0.5, 4, 6], S.neon ? (0.55 + 0.45 * env.night) : 0.03);
  MATS.ceilPanel.emissive = S.ceiling ? mul3([6, 5.6, 5], S.dimmer) : [0.05, 0.05, 0.05];
  MATS.lampHead.emissive = mul3([7, 5, 2.6], env.lamps + 0.02);
  const bk = S.ceiling ? 0.05 * S.dimmer * (0.15 + 0.85 * env.night) : 0;
  MATS.beamCeil.emissive = [bk, bk * 0.93, bk * 0.8];
  for (const n of dyn.ceilBeams) n.visible = bk > 0.002;
  MATS.cctvLed.emissive = Math.sin(simTime * 4) > 0 ? [5, 0.1, 0.1] : [0.3, 0, 0];
  SPOTS.forEach((s, i) => { dyn.leds[i].emissive = s.occ !== null ? [5, 0.15, 0.1] : s.reserved !== null ? [5, 2.6, 0.1] : [0.2, 4, 0.7]; });

  // ---- حلقة الاختيار ----
  const sc = cars[selected], pulse = 1 + Math.sin(simTime * 4) * 0.04;
  dyn.ring.pos = [sc.x, 0.03, sc.z]; dyn.ring.scl = [pulse * (sc.hl / 2.55), 1, pulse * (sc.hl / 2.55)]; dyn.ring.rot = [0, sc.heading, 0];
  dyn.marker.pos = [sc.x, sc.height + 1.0 + Math.sin(simTime * 3) * 0.15, sc.z]; dyn.marker.rot = [0, simTime * 2, 0];
  dyn.marker.visible = cam.mode !== 'fps';
  const rgb = hexToRgb(sc.colorHex);
  MATS.ringMat.emissive = [0.4 + rgb[0] * 3, 0.4 + rgb[1] * 3, 0.6 + rgb[2] * 3.4];

  // ---- حساسات الركن ----
  sensor.active = false;
  if (!sc.ap && (Math.abs(sc.speed) > 0.05 || Math.abs(inp.thr) > 0.05) && Math.abs(sc.speed) < 5) {
    const dir = sc.speed < -0.05 || inp.thr < -0.05 ? -1 : 1;
    const m = sc.root.world, z = dir < 0 ? -sc.hl : sc.hl;
    const obs = [...STATIC_COLLIDERS.filter((s) => Math.abs(s.cx - sc.x) < 20 && Math.abs(s.cz - sc.z) < 20), ...dynamicColliders(sc), ...cars.filter((c) => c !== sc).map((c) => c.obb())];
    let best = 9;
    for (const lx of [-sc.hw * 0.8, 0, sc.hw * 0.8]) {
      const p = M4.point(m, [lx, 0, z]);
      for (const o of obs) best = Math.min(best, pointOBBDist(p[0], p[2], o));
    }
    if (best < 2.5) { sensor.active = true; sensor.dist = best; sensor.dir = dir; }
  }
  if (sensor.active) {
    sensor.beepT -= dt;
    const period = sensor.dist < 0.35 ? 0.06 : lerp(0.09, 0.6, clamp(sensor.dist / 2.5, 0, 1));
    if (sensor.beepT <= 0) { audio.beep(sensor.dist < 0.35 ? 1500 : 1250, Math.min(0.06, period * 0.6), 0.09); sensor.beepT = period; }
  }

  // ---- جزيئات ----
  // غبار في ضوء الكشافات
  if (S.ceiling && glow.list.length < 140 && Math.random() < 0.6) {
    const [lx, lz] = CEIL_LAMPS[Math.floor(Math.random() * CEIL_LAMPS.length)];
    glow.emit({ p: [lx + rand(-1.5, 1.5), rand(0.5, 5), lz + rand(-1.5, 1.5)], v: [rand(-0.05, 0.05), rand(-0.03, 0.03), rand(-0.05, 0.05)], life: rand(5, 9), s0: 0.03, s1: 0.03, a0: 0.5 * S.dimmer, a1: 0, c: [1.6, 1.5, 1.3] });
  }
  smoke.update(dt); glow.update(dt);
  updateRain(dt);

  audio.update(sc, door.moving || barrier.moving, env.rain);
}
function crashFx(car, impact, hit) {
  cam.shake = Math.min(0.35, impact * 0.05);
  audio.crash(clamp(impact / 6, 0.3, 1));
  const f = car.fwd, s = Math.sign(car.speed) || 1;
  const p = M4.point(car.root.world, [0, 0.5, -s * car.hl]);
  for (let i = 0; i < 26; i++) glow.emit({ p: p.slice(), v: [rand(-3, 3) - f[0] * s * 2, rand(1, 4), rand(-3, 3) - f[1] * s * 2], life: rand(0.3, 0.7), s0: 0.06, s1: 0.02, a0: 1, a1: 0, c: [6, 2.6, 0.6], g: 9.8, drag: 1 });
  if (simTime - crashToastT > 2) {
    crashToastT = simTime;
    const what = hit.type === 'car' ? `العربية ${hit.car.id + 1}` : hit.type === 'door' ? 'باب الجراج' : hit.type === 'barrier' ? 'البوابة' : 'الحيطة';
    toast(`💥 تصادم! العربية ${car.id + 1} خبطت في ${what}`, 'bad');
  }
}

// ==========================================================================================
// 20) Picking: كليك على عربية → Ray Casting
// ==========================================================================================
function pickCar(mx, my) {
  const r = canvas.getBoundingClientRect();
  const x = ((mx - r.left) / r.width) * 2 - 1, y = 1 - ((my - r.top) / r.height) * 2;
  const inv = M4.invert(frameU.vp);
  const near = M4.point(inv, [x, y, -1]), far = M4.point(inv, [x, y, 1]);
  const dir = V3.norm(V3.sub(far, near));
  let best = -1, bt = 1e9;
  for (const car of cars) {
    // نحول الشعاع لإحداثيات العربية المحلية ونعمل Slab test مع الـ AABB
    const ch = Math.cos(car.heading), sh = Math.sin(car.heading);
    const dx = near[0] - car.x, dz = near[2] - car.z;
    const o = [ch * dx - sh * dz, near[1], sh * dx + ch * dz];
    const d = [ch * dir[0] - sh * dir[2], dir[1], sh * dir[0] + ch * dir[2]];
    const mn = [-car.T.W / 2, 0, -car.T.L / 2], mxx = [car.T.W / 2, car.height, car.T.L / 2];
    let t0 = -1e9, t1 = 1e9, ok = true;
    for (let k = 0; k < 3; k++) {
      if (Math.abs(d[k]) < 1e-8) { if (o[k] < mn[k] || o[k] > mxx[k]) { ok = false; break; } continue; }
      let ta = (mn[k] - o[k]) / d[k], tb = (mxx[k] - o[k]) / d[k];
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      if (t0 > t1) { ok = false; break; }
    }
    if (ok && t1 > 0 && t0 < bt) { bt = t0; best = car.id; }
  }
  return best;
}

// ==========================================================================================
// 21) الإدخال (كيبورد + ماوس + لمس)
// ==========================================================================================
const input = { keys: new Set(), hold: { up: false, down: false, left: false, right: false, brake: false }, joy: { x: 0, y: 0, active: false } };
const pointers = new Map();
let pinchDist = 0, downInfo = null;

function initInput() {
  window.addEventListener('keydown', (e) => {
    const tag = e.target.tagName;
    if ((tag === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox') || tag === 'SELECT' || tag === 'TEXTAREA') return;
    audio.init();
    const c = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(c)) e.preventDefault();
    if (tag === 'INPUT') e.target.blur();
    if (c === 'Escape') {
      if (!$('#modal-help').hidden) { $('#modal-help').hidden = true; return; }
      setPaused(!paused); return;
    }
    input.keys.add(c);
    if (e.repeat) return;
    const car = cars[selected];
    switch (c) {
      case 'Digit1': case 'Numpad1': selectCar(0); break;
      case 'Digit2': case 'Numpad2': selectCar(1); break;
      case 'Digit3': case 'Numpad3': selectCar(2); break;
      case 'Digit4': case 'Numpad4': selectCar(3); break;
      case 'Tab': selectCar((selected + (e.shiftKey ? cars.length - 1 : 1)) % cars.length); break;
      case 'KeyL': toggleLights(); break;
      case 'KeyH': audio.horn(); break;
      case 'KeyO': dyn.door.toggle(); audio.click(); break;
      case 'KeyG': dyn.barrier.toggle(); audio.click(); break;
      case 'KeyC': { const i = CAM_MODES.indexOf(cam.mode); const m = CAM_MODES[(i + 1) % CAM_MODES.length]; setCamMode(m); toast(`🎥 الكاميرا: ${CAM_NAMES[m]}`, 'info', 1400); break; }
      case 'KeyP': autoPark(car); break;
      case 'KeyR': applyPreset('reset'); break;
      case 'KeyT': S.autoTime = !S.autoTime; $('#chk-autotime').checked = S.autoTime; toast(S.autoTime ? '⏩ الوقت ماشي تلقائي' : '⏸ الوقت واقف', 'info', 1400); break;
      case 'KeyF': toggleFullscreen(); break;
      case 'Slash': case 'F1': e.preventDefault(); $('#modal-help').hidden = !$('#modal-help').hidden; break;
      default: break;
    }
  });
  window.addEventListener('keyup', (e) => input.keys.delete(e.code));
  window.addEventListener('blur', () => { input.keys.clear(); for (const k in input.hold) input.hold[k] = false; });

  // ---------- الماوس/اللمس على الكانفاس ----------
  canvas.addEventListener('pointerdown', (e) => {
    audio.init();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    downInfo = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinchDist = Math.hypot(a.x - b.x, a.y - b.y); }
    cam.dragging = true; canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (downInfo) downInfo.moved += Math.abs(dx) + Math.abs(dy);
    if (downInfo && downInfo.moved < 4) return;
    if (cam.mode !== 'orbit') { if (cam.mode === 'intro') endIntro(true); orbitFromCurrent(); }
    const o = cam.orbit;
    if (pointers.size === 1) {
      o.yaw -= dx * 0.0055; o.pitch += dy * 0.0045;
      o.vy = -dx * 0.0055 * 30; o.vp = dy * 0.0045 * 30;
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0) o.dist *= pinchDist / d;
      pinchDist = d;
    }
  });
  const up = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchDist = 0;
    if (!pointers.size) { cam.dragging = false; canvas.classList.remove('dragging'); }
    if (downInfo && downInfo.moved < 6 && performance.now() - downInfo.t < 400 && e.type === 'pointerup') {
      const id = pickCar(e.clientX, e.clientY);
      if (id >= 0) selectCar(id, true);
    }
    if (!pointers.size) downInfo = null;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (cam.mode !== 'orbit') { if (cam.mode === 'intro') endIntro(true); orbitFromCurrent(); }
    cam.orbit.dist *= Math.exp(e.deltaY * 0.0012);
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------- أزرار الضغط المستمر (D-pad) ----------
  $$('[data-hold]').forEach((b) => {
    const k = b.dataset.hold;
    const on = (e) => { e.preventDefault(); audio.init(); input.hold[k] = true; b.classList.add('pressed'); };
    const off = () => { input.hold[k] = false; b.classList.remove('pressed'); };
    b.addEventListener('pointerdown', on);
    b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  });

  // ---------- Joystick للموبايل ----------
  const joy = $('#joystick'), knob = $('#joy-knob');
  let joyId = null;
  const joyMove = (e) => {
    const r = joy.getBoundingClientRect();
    let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2), y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    input.joy.x = Math.abs(x) < 0.12 ? 0 : x; input.joy.y = Math.abs(y) < 0.12 ? 0 : y;
    knob.style.transform = `translate(${x * 34}px, ${y * 34}px)`;
  };
  joy.addEventListener('pointerdown', (e) => { audio.init(); joyId = e.pointerId; joy.setPointerCapture(e.pointerId); input.joy.active = true; joyMove(e); });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) joyMove(e); });
  const joyEnd = (e) => { if (e.pointerId !== joyId) return; joyId = null; input.joy.active = false; input.joy.x = input.joy.y = 0; knob.style.transform = ''; };
  joy.addEventListener('pointerup', joyEnd); joy.addEventListener('pointercancel', joyEnd);

  // نشيل الفوكس من الأزرار/السلايدرز بعد الضغط عشان Space والأسهم يفضلوا للقيادة
  document.addEventListener('pointerup', () => { const a = document.activeElement; if (a && a.matches('button, input[type=range], input[type=checkbox]')) a.blur(); });
}
function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.();
}

// ==========================================================================================
// 22) الواجهة (UI)
// ==========================================================================================
const toastsEl = $('#toasts');
const recentToasts = new Map();
function toast(msg, type = 'info', ms = 3000) {
  const now = performance.now();
  if (recentToasts.has(msg) && now - recentToasts.get(msg) < 1500) return;
  recentToasts.set(msg, now);
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  toastsEl.prepend(el);
  while (toastsEl.children.length > 4) toastsEl.lastChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 380); }, ms);
}
function selectCar(i, fromPick = false) {
  if (i < 0 || i >= cars.length) return;
  selected = i;
  const car = cars[i];
  $('#inp-color').value = car.colorHex;
  if (fromPick) toast(`🚗 اخترت العربية ${i + 1} (${car.T.name})`, 'info', 1500);
  audio.click();
  renderCarList();
}
function toggleLights() { const car = cars[selected]; car.lights = !car.lights; audio.click(); }
function setPaused(v) { paused = v; $('#pause').hidden = !v; }

function renderCarList() {
  const el = $('#car-list');
  if (!el.children.length) {
    el.innerHTML = cars.map((c) => `
      <div class="car-card" data-car="${c.id}" style="--car:${c.colorHex}">
        <span class="cc-key">${c.id + 1}</span>
        <div class="cc-head"><span class="swatch"></span><div><div class="cc-name">سيارة ${c.id + 1}</div><div class="cc-type">${c.T.name}</div></div></div>
        <div class="cc-status"><b>—</b></div>
      </div>`).join('');
    el.querySelectorAll('.car-card').forEach((n) => n.addEventListener('click', () => selectCar(+n.dataset.car)));
  }
  el.querySelectorAll('.car-card').forEach((n) => {
    const c = cars[+n.dataset.car];
    n.classList.toggle('active', c.id === selected);
    n.style.setProperty('--car', c.colorHex);
  });
}
function carStatus(car) {
  if (car.ap) {
    if (car.ap.waitReason) return { t: car.ap.waitReason, c: 'warn' };
    return car.ap.kind === 'enter' ? { t: 'بتدخل تركن…', c: 'info' } : { t: 'بتخرج من الجراج…', c: 'info' };
  }
  if (Math.abs(car.speed) > 0.3) return { t: car.speed < 0 ? 'بترجع لورا' : 'بتتحرك', c: 'info' };
  const k = inSpot(car);
  if (k >= 0) return { t: `مركونة جوه — مكان ${k + 1}`, c: 'ok' };
  if (inSlot(car) >= 0) return { t: 'مركونة برا', c: '' };
  return { t: isInside(car) ? 'واقفة جوه الجراج' : 'واقفة برا', c: '' };
}
function initSpotsGrid() {
  $('#spots-grid').innerHTML = SPOTS.map((s) => `<div class="spot" data-spot="${s.i}"><i class="led"></i><span class="car-mini"></span><span>${s.i + 1}</span></div>`).join('');
}

function initUI() {
  // التابات
  $$('.tab').forEach((t) => t.addEventListener('click', () => {
    $$('.tab').forEach((x) => x.classList.toggle('active', x === t));
    $$('.pane').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + t.dataset.tab));
    audio.click();
  }));
  const app = $('#app');
  const togglePanel = () => { app.classList.toggle('collapsed'); setTimeout(resize, 380); };
  $('#btn-collapse').addEventListener('click', togglePanel);
  $('#panel-toggle').addEventListener('click', togglePanel);
  $('#panel-grip').addEventListener('click', togglePanel);
  if (window.innerWidth <= 900) app.classList.add('collapsed');

  // الجراج
  $('#btn-door-open').addEventListener('click', () => { dyn.door.openManual(); audio.click(); });
  $('#btn-door-close').addEventListener('click', () => { dyn.door.close(); audio.click(); });
  $('#chk-autoclose').addEventListener('change', (e) => { S.autoClose = e.target.checked; });
  $('#btn-barrier').addEventListener('click', () => { dyn.barrier.toggle(); audio.click(); });
  $('#chk-ceiling').addEventListener('change', (e) => { S.ceiling = e.target.checked; audio.click(); });
  bindRange('#rng-dimmer', '#out-dimmer', (v) => { S.dimmer = v; return Math.round(v * 100) + '%'; });
  $('#chk-neon').addEventListener('change', (e) => { S.neon = e.target.checked; });
  initSpotsGrid();

  // السيارات
  renderCarList();
  $('#btn-enter').addEventListener('click', () => planEnter(cars[selected]));
  $('#btn-exit').addEventListener('click', () => planExit(cars[selected]));
  $('#btn-auto').addEventListener('click', () => autoPark(cars[selected]));
  $('#btn-lights').addEventListener('click', toggleLights);
  $('#btn-horn').addEventListener('click', () => { audio.init(); audio.horn(); });
  $('#btn-follow').addEventListener('click', () => setCamMode('chase'));
  $('#inp-color').addEventListener('input', (e) => {
    const car = cars[selected];
    car.colorHex = e.target.value;
    car.paint.color = hexLin(e.target.value);
    renderCarList();
  });
  $('#m-lights').addEventListener('click', toggleLights);
  $('#m-horn').addEventListener('click', () => { audio.init(); audio.horn(); });

  // الكاميرا
  $$('[data-cam]').forEach((b) => b.addEventListener('click', () => { setCamMode(b.dataset.cam); audio.click(); }));
  $$('[data-preset]').forEach((b) => b.addEventListener('click', () => { applyPreset(b.dataset.preset); audio.click(); }));
  $('#chk-autorotate').addEventListener('change', (e) => { S.autoRotate = e.target.checked; if (S.autoRotate && cam.mode !== 'orbit') setCamMode('orbit'); });
  bindRange('#rng-fov', '#out-fov', (v) => { S.fov = v; return v + '°'; });
  $('#btn-intro').addEventListener('click', () => { startIntro(); });
  $('#skip-intro').addEventListener('click', () => endIntro(true));

  // البيئة
  const timeR = $('#rng-time');
  timeR.addEventListener('input', () => { S.time = +timeR.value; });
  $('#chk-autotime').addEventListener('change', (e) => { S.autoTime = e.target.checked; });
  $('#sel-timespeed').addEventListener('change', (e) => { S.timeSpeed = +e.target.value; });
  $('#chk-rain').addEventListener('change', (e) => { S.rain = e.target.checked; toast(S.rain ? '🌧️ بدأ المطر — بص على انعكاس الأسفلت' : '☀️ المطر وقف', 'info', 2200); });
  bindRange('#rng-fog', '#out-fog', (v) => { S.fog = v; return Math.round(v * 100) + '%'; });
  bindRange('#rng-bloom', '#out-bloom', (v) => { S.bloom = v; return v.toFixed(2); });
  bindRange('#rng-exposure', '#out-exposure', (v) => { S.exposure = v; return v.toFixed(2); });

  // الإعدادات
  $$('[data-quality]').forEach((b) => b.addEventListener('click', () => setQuality(b.dataset.quality, true)));
  $$('[data-quality]').forEach((b) => b.classList.toggle('active', b.dataset.quality === S.quality));
  const chk = (id, key, after) => { const el = $(id); el.checked = S[key]; el.addEventListener('change', () => { S[key] = el.checked; if (after) after(); }); };
  chk('#chk-shadows', 'shadows');
  chk('#chk-reflect', 'reflections');
  chk('#chk-fps', 'showFps', () => { $('#fps').hidden = !S.showFps; saveSettings(); });
  chk('#chk-mute', 'muted', () => { audio.setMaster(); saveSettings(); });
  chk('#chk-wire', 'wire');
  chk('#chk-normals', 'normals');
  chk('#chk-bbox', 'bbox');
  chk('#chk-paths', 'paths');
  $('#rng-volume').value = S.volume;
  bindRange('#rng-volume', '#out-volume', (v) => { S.volume = v; audio.setMaster(); saveSettings(); return Math.round(v * 100) + '%'; });
  $('#fps').hidden = !S.showFps;
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  $('#gpu-info').textContent = `GPU: ${gpu} · HDR: ${RT.hdr ? 'RGBA16F ✓' : 'RGBA8'} · Max Texture: ${gl.getParameter(gl.MAX_TEXTURE_SIZE)}`;
  $('#gpu-info').style.direction = 'ltr';
  $('#btn-shortcuts').addEventListener('click', () => { $('#modal-help').hidden = false; });
  $('#btn-help').addEventListener('click', () => { $('#modal-help').hidden = false; });
  $('#btn-help-close').addEventListener('click', () => { $('#modal-help').hidden = true; });
  $('#modal-help').addEventListener('click', (e) => { if (e.target.id === 'modal-help') $('#modal-help').hidden = true; });
  $('#btn-resume').addEventListener('click', () => setPaused(false));
  $('#btn-reset').addEventListener('click', () => { resetScene(); setPaused(false); });
  $('#btn-pause-help').addEventListener('click', () => { $('#modal-help').hidden = false; });

  if (IS_TOUCH) { $('#joystick').hidden = false; $('#mobile-actions').hidden = false; }
  new ResizeObserver(() => resize()).observe(stageEl);
  document.fonts?.ready?.then(() => drawBoards(true));
}
function bindRange(id, outId, fn) {
  const el = $(id), out = $(outId);
  const run = () => { out.textContent = fn(+el.value); };
  el.addEventListener('input', run); run();
}
function setQuality(q, user = false) {
  S.quality = q;
  $$('[data-quality]').forEach((b) => b.classList.toggle('active', b.dataset.quality === q));
  canvas.width = 0;
  resize();
  saveSettings();
  if (user) toast(`⚙️ الجودة: ${{ low: 'منخفضة', medium: 'متوسطة', high: 'عالية' }[q]}`, 'info', 1500);
}
function resetScene() {
  for (const c of cars) { cancelAP(c); c.reset(); }
  for (const s of SPOTS) s.reserved = null;
  for (const s of SLOTS) s.reserved = null;
  dyn.door.open = dyn.door.target = 0; dyn.door.auto = false; dyn.door.layout();
  dyn.barrier.open = dyn.barrier.target = 0; dyn.barrier.auto = false;
  kioskLog.length = 0;
  toast('↺ تم إعادة ضبط المشهد', 'info');
}

// تحديث الواجهة (كل 120ms مش كل فريم عشان الأداء)
let uiT = 0;
function updateUI(dt) {
  uiT -= dt;
  const car = cars[selected];
  // عداد السرعة (كل فريم)
  $('#spd-val').textContent = Math.round(Math.abs(car.speed) * 3.6);
  if (uiT > 0) return;
  uiT = 0.12;
  const door = dyn.door, bar = dyn.barrier;
  const pct = Math.round(door.open * 100);
  let dState, dCls;
  if (door.moving) { dState = door.target > door.open ? 'بيفتح…' : 'بيقفل…'; dCls = 'warn'; }
  else if (door.open >= 0.999) { dState = 'مفتوح'; dCls = 'ok'; }
  else if (door.open <= 0.001) { dState = 'مغلق'; dCls = 'bad'; }
  else { dState = `متوقف عند ${pct}%`; dCls = 'warn'; }
  $('#door-fill').style.width = pct + '%';
  $('#door-pct').textContent = pct + '%';
  $('#door-status').textContent = `الباب ${dState}`;
  const db = $('#door-badge'); db.textContent = dState; db.className = 'badge ' + dCls;
  const bb = $('#barrier-badge');
  bb.textContent = bar.moving ? (bar.target > bar.open ? 'بتترفع…' : 'بتنزل…') : bar.open > 0.5 ? 'مفتوحة' : 'مقفولة';
  bb.className = 'badge ' + (bar.moving ? 'warn' : bar.open > 0.5 ? 'ok' : 'bad');
  const chipDoor = $('#chip-door');
  chipDoor.querySelector('span').textContent = `الباب: ${dState}${door.moving ? ' ' + pct + '%' : ''}`;
  chipDoor.querySelector('i').className = 'dot-ind ' + (dCls === 'ok' ? 'green' : dCls === 'warn' ? 'amber' : 'red');
  $('#chip-car span').textContent = `السيارة: ${car.id + 1} · ${car.T.name}`;
  $('#chip-car-dot').style.background = car.colorHex; $('#chip-car-dot').style.color = car.colorHex;
  const free = SPOTS.filter((s) => s.occ === null && s.reserved === null).length;
  $('#chip-spots span').textContent = `🅿 فاضي: ${free}/6`;
  const sb = $('#spots-badge'); sb.textContent = `${free} / 6 فاضي`; sb.className = 'badge ' + (free === 0 ? 'bad' : free <= 2 ? 'warn' : 'ok');
  $$('#spots-grid .spot').forEach((el) => {
    const s = SPOTS[+el.dataset.spot];
    el.classList.toggle('busy', s.occ !== null);
    el.classList.toggle('reserved', s.occ === null && s.reserved !== null);
    el.querySelector('.car-mini').style.background = s.occ !== null ? cars[s.occ].colorHex : 'transparent';
  });
  const ts = fmtTime(S.time);
  $('#chip-time span').textContent = `${env.night > 0.5 ? '🌙' : '☀️'} ${ts}`;
  $('#time-badge').textContent = ts;
  if (S.autoTime) $('#rng-time').value = S.time;
  // كروت العربيات
  $$('#car-list .car-card').forEach((n) => {
    const c = cars[+n.dataset.car], st = carStatus(c);
    n.querySelector('.cc-status').innerHTML = `<b>${st.t}</b> · ${Math.round(Math.abs(c.speed) * 3.6)} كم/س`;
  });
  const st = carStatus(car);
  $('#sel-title').textContent = `سيارة ${car.id + 1} — ${car.T.name}`;
  const ss = $('#sel-status'); ss.textContent = st.t; ss.className = 'badge ' + st.c;
  $('#btn-lights').classList.toggle('on', car.lights);
  $('#m-lights').classList.toggle('pressed', car.lights);
  // الفتيس
  const gear = car.speed < -0.1 ? 'R' : car.speed > 0.1 ? 'D' : (Math.abs(car.thr) > 0.05 ? 'N' : 'P');
  $$('.gear').forEach((g) => g.classList.toggle('on', g.dataset.g === gear));
  // الحساس
  $('#sensor').hidden = !sensor.active;
  if (sensor.active) {
    const lvl = sensor.dist < 0.35 ? 5 : sensor.dist < 0.7 ? 4 : sensor.dist < 1.2 ? 3 : sensor.dist < 1.8 ? 2 : 1;
    $$('.sensor-bars i').forEach((b, i) => { b.className = i < lvl ? (lvl >= 4 ? 'r' : lvl >= 3 ? 'y' : 'g') : ''; });
    $('#sensor-dist').textContent = sensor.dist < 0.35 ? 'STOP' : sensor.dist.toFixed(1) + ' m';
  }
  if (cam.mode === 'cctv') $('#cctv-time').textContent = `${new Date().toISOString().slice(0, 10)}  ${fmtTime(S.time, true)}`;
  drawBoards();
}

// ---------- الخريطة المصغرة ----------
const mm = $('#minimap'), mctx = mm.getContext('2d');
function drawMinimap() {
  if (mm.offsetParent === null) return;
  const W = mm.width, H = mm.height, X0 = -22, X1 = 22, Z0 = -16, Z1 = 24;
  const sx = (x) => ((x - X0) / (X1 - X0)) * W, sz = (z) => ((z - Z0) / (Z1 - Z0)) * H, s = W / (X1 - X0);
  const c = mctx;
  c.clearRect(0, 0, W, H);
  c.fillStyle = 'rgba(20,40,20,0.55)'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#2a2d33'; c.fillRect(sx(-22), sz(3.85), 44 * s, 12.25 * s);
  c.fillStyle = '#222428'; c.fillRect(0, sz(17.6), W, 9.4 * s);
  c.fillStyle = '#5b6270'; c.fillRect(0, sz(16.1), W, 1.5 * s);
  c.fillStyle = '#3b4250'; c.fillRect(sx(-X_IN), sz(Z_BACK), X_IN * 2 * s, (Z_FRONT - Z_BACK) * s);
  c.strokeStyle = '#c87a5c'; c.lineWidth = 2.5; c.strokeRect(sx(-X_IN), sz(Z_BACK), X_IN * 2 * s, (Z_FRONT - Z_BACK) * s);
  const d = dyn.door;
  c.strokeStyle = d.open > 0.88 ? '#34d399' : d.open > 0.01 ? '#ffb545' : '#ff5d6c'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(sx(-3.6), sz(Z_FRONT)); c.lineTo(sx(3.6), sz(Z_FRONT)); c.stroke();
  c.strokeStyle = dyn.barrier.open > 0.9 ? '#34d399' : '#ff5d6c'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(sx(4.1), sz(8)); c.lineTo(sx(4.1 - 8 * Math.cos(dyn.barrier.open * 1.45)), sz(8)); c.stroke();
  for (const sp of SPOTS) {
    c.fillStyle = sp.occ !== null ? 'rgba(255,93,108,.35)' : sp.reserved !== null ? 'rgba(255,181,69,.35)' : 'rgba(52,211,153,.25)';
    c.fillRect(sx(sp.x - 2.1), sz(-13.7), 4.2 * s, 5.4 * s);
  }
  // المسارات
  for (const car of cars) {
    if (!car.ap) continue;
    c.strokeStyle = 'rgba(79,140,255,.7)'; c.lineWidth = 1.5; c.setLineDash([3, 3]);
    c.beginPath();
    car.ap.segs.forEach((seg) => seg.poly.forEach((p, i) => (i ? c.lineTo(sx(p[0]), sz(p[1])) : c.moveTo(sx(p[0]), sz(p[1])))));
    c.stroke(); c.setLineDash([]);
  }
  for (const car of cars) {
    c.save();
    c.translate(sx(car.x), sz(car.z));
    c.rotate(-car.heading);
    c.fillStyle = car.colorHex;
    c.fillRect(-car.T.W / 2 * s, -car.T.L / 2 * s, car.T.W * s, car.T.L * s);
    c.fillStyle = 'rgba(255,255,255,.85)'; c.fillRect(-car.T.W / 2 * s, car.T.L / 2 * s - 2, car.T.W * s, 2);
    if (car.id === selected) { c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.strokeRect(-car.T.W / 2 * s - 2, -car.T.L / 2 * s - 2, car.T.W * s + 4, car.T.L * s + 4); }
    c.restore();
    c.fillStyle = '#fff'; c.font = 'bold 10px Cairo, sans-serif'; c.textAlign = 'center';
    c.fillText(String(car.id + 1), sx(car.x), sz(car.z) + 3);
  }
  // الكاميرا
  const ex = sx(cam.eye[0]), ez = sz(cam.eye[2]);
  if (ex > -10 && ex < W + 10 && ez > -10 && ez < H + 10) {
    const dx = cam.target[0] - cam.eye[0], dz = cam.target[2] - cam.eye[2], l = Math.hypot(dx, dz) || 1;
    c.fillStyle = '#4f8cff'; c.beginPath(); c.arc(ex, ez, 3.5, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(79,140,255,.8)'; c.beginPath(); c.moveTo(ex, ez); c.lineTo(ex + (dx / l) * 14, ez + (dz / l) * 14); c.stroke();
  }
}

// ==========================================================================================
// 23) الحلقة الرئيسية (Animation Loop)
// ==========================================================================================
let last = performance.now(), fpsAcc = 0, fpsFrames = 0;
const qualityProbe = { start: 0, frames: 0, done: false };
function frame(now) {
  const dt = Math.min(0.05, Math.max(0.0001, (now - last) / 1000));
  last = now;
  computeEnv(dt);
  if (!paused) simulate(dt);
  else { cars.forEach((c) => c.syncNode()); }
  updateCamera(dt);
  collectLights();
  render();
  updateUI(dt);
  drawMinimap();
  // FPS
  fpsAcc += dt; fpsFrames++;
  if (fpsAcc > 0.5) {
    const fps = fpsFrames / fpsAcc;
    $('#fps-val').textContent = Math.round(fps);
    $('#fps-calls').textContent = stats.calls;
    $('#fps-tris').textContent = stats.tris > 1000 ? (stats.tris / 1000).toFixed(0) + 'k' : stats.tris;
    fpsAcc = 0; fpsFrames = 0;
    // جودة تكيّفية: لو الـ FPS قليل في أول ثواني بنقلل الجودة لوحدنا
    if (qualityProbe.start && !qualityProbe.done && now - qualityProbe.start > 2500) {
      if (fps < 26 && S.quality !== 'low') { setQuality(S.quality === 'high' ? 'medium' : 'low'); toast('⚙️ الجهاز تقيل شوية — نزلنا الجودة تلقائي عشان الحركة تبقى ناعمة', 'warn', 4000); qualityProbe.start = now; }
      else qualityProbe.done = true;
    }
  }
  requestAnimationFrame(frame);
}

// ==========================================================================================
// 24) التشغيل
// ==========================================================================================
function setProgress(p, text) { $('#loader-bar').style.width = p + '%'; $('#loader-pct').textContent = p + '%'; if (text) $('#loader-step').textContent = text; }
function showFatal(err) {
  console.error(err);
  $('#loader').classList.add('done');
  $('#nogl').hidden = false;
  if (String(err && err.message) !== 'NO_WEBGL2') {
    $('#nogl h2').textContent = 'حصلت مشكلة وإحنا بنجهّز المشهد';
    $('#nogl-err').textContent = String(err && err.message ? err.message : err).slice(0, 400);
  }
}
async function boot() {
  try {
    setProgress(6, 'تهيئة WebGL2…'); await sleep(30);
    initGL();
    setProgress(18, 'تجميع الـ Shaders (GLSL)…'); await sleep(30);
    compilePrograms();
    initDynamicBuffers();
    setProgress(34, 'بناء الجراج (Static Batching + Instancing)…'); await sleep(30);
    buildWorld();
    setProgress(58, 'تصنيع العربيات (Scene Graph)…'); await sleep(30);
    CAR_DEFS.forEach((d, i) => cars.push(new Car(i, d)));
    setProgress(76, 'تجهيز الظلال والـ Framebuffers…'); await sleep(30);
    resize();
    computeEnv(0.016);
    setProgress(90, 'توليد الـ Textures الإجرائية…'); await sleep(30);
    drawBoards(true);
    initInput();
    initUI();
    // فريم تجريبي عشان نتأكد إن كله تمام قبل ما نخفي شاشة التحميل
    collectLights(); updateCamera(0.016); render();
    setProgress(100, 'جاهز! 🚀'); await sleep(380);
    $('#loader').classList.add('done');
    startIntro();
    last = performance.now();
    requestAnimationFrame(frame);
  } catch (err) { showFatal(err); }
}
boot();
