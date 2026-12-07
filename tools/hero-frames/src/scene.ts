// Akkhara hero scene. Everything is a pure function of `progress` in [0,1]:
// no Date / performance.now / Math.random anywhere, only the seeded PRNG in util.ts.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { clamp, lerp, ramp, lin, mulberry32, track, easeOutBack } from './util';
import * as TX from './textures';

const BG_HEX = 0xbcd2e1; // mid sky, used as clear colour behind the gradient backdrop
const FOG_HEX = 0xc6d8e5; // misty haze
const FOG_DENSITY = 0.034;
const PAGE_COUNT = 7;
const PW = 1.0;
const PH = 1.4142;
const SLICE_H = PH / 3;
const CARD_T = 0.016;
const POINT_COUNT = 360;
const PANEL_W = 3.4;
const PANEL_H = 2.3;
const BROWSER_W = 4.6;
const BROWSER_H = (BROWSER_W * TX.BROWSER_PX_H) / TX.BROWSER_PX_W;
const SNIP_W = 4.2;
const SNIP_H = (SNIP_W * TX.SNIP_PX_H) / TX.SNIP_PX_W;

/* ------------------------------------------------------------------ renderer */

const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(1);
renderer.setClearColor(BG_HEX, 1);
renderer.toneMapping = THREE.NeutralToneMapping; // keeps highlights creamy instead of clipping
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = TX.backgroundTexture(false);
scene.fog = new THREE.FogExp2(FOG_HEX, FOG_DENSITY);

const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 80);

/* ------------------------------------------------------------------ environment + lights */

function buildEnvironment() {
  const env = new THREE.Scene();
  const sphereGeo = new THREE.SphereGeometry(20, 32, 16);
  const col = new Float32Array(sphereGeo.attributes.position.count * 3);
  const top = new THREE.Color('#f4f8fc');
  const bot = new THREE.Color('#9db9ce');
  for (let i = 0; i < sphereGeo.attributes.position.count; i++) {
    const y = sphereGeo.attributes.position.getY(i) / 20;
    const c = bot.clone().lerp(top, clamp(y * 0.5 + 0.5));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  sphereGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  env.add(new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const soft = (color: string, k: number, pos: [number, number, number], size: [number, number]) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size[0], size[1]),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }),
    );
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  soft('#ffffff', 2.4, [-9, 9, 7], [10, 6]); // key softbox, top-left
  soft('#3B82F6', 2.2, [11, 0, -4], [5, 9]); // blue rim, right
  soft('#ffffff', 1.4, [0, 14, 2], [14, 3]);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(env, 0.03);
  pm.dispose();
  return rt.texture;
}
scene.environment = buildEnvironment();
scene.environmentIntensity = 0.8;

const keyLight = new THREE.DirectionalLight(0xffffff, 1.6); // key: top-left, white
keyLight.position.set(-4, 5, 5);
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0x3b82f6, 1.3); // rim: right, blue
rimLight.position.set(5, 0.5, -3);
scene.add(rimLight);
scene.add(new THREE.HemisphereLight(0xffffff, 0x9db9ce, 1.15)); // bright ambient

/* ------------------------------------------------------------------ shared textures */

const glowTex = TX.glowTexture();
const haloTex = TX.haloTexture();
const dotTex = TX.dotTexture();

/** soft glow sprite. Normal blending by default: additive light on a bright sky would blow out to white. */
function additiveSprite(color: string, scale: number, additive = false) {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color(color),
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      transparent: true,
      depthWrite: false,
      fog: false,
    }),
  );
  s.scale.setScalar(scale);
  return s;
}

/* ------------------------------------------------------------------ frosted glass (fake, SwiftShader friendly) */
// No MeshPhysicalMaterial transmission (far too slow in software GL). Instead: a frosted body built from a
// pre-blurred copy of the sky sampled in screen space, a key-light gradient, a thin bright rim from a rounded-rect SDF,
// a fresnel term, the ink texture on top, and a light-sweep band for the ingest scan.
const glassShared = {
  res: { value: new THREE.Vector2(1, 1) },
  bgBlur: { value: TX.backgroundTexture(true) },
  fogColor: { value: new THREE.Color(FOG_HEX) },
  fogDensity: { value: FOG_DENSITY },
};
const GLASS_VS = `
  attribute vec2 luv;
  varying vec2 vUv; varying vec2 vLuv; varying vec3 vN; varying vec3 vV; varying float vDepth;
  void main(){
    vUv = uv; vLuv = luv;
    vN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vV = -mv.xyz; vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const GLASS_FS = `
  uniform sampler2D map; uniform float hasMap; uniform sampler2D bgBlur; uniform vec2 res;
  uniform vec3 fogColor; uniform float fogDensity; uniform float opacity; uniform vec2 size; uniform float radius;
  uniform float frost; uniform float lift; uniform vec2 scan;
  varying vec2 vUv; varying vec2 vLuv; varying vec3 vN; varying vec3 vV; varying float vDepth;
  float sdRound(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  void main(){
    vec2 lp = (vLuv - 0.5) * size;
    float d = sdRound(lp, size * 0.5, radius);
    float inside = 1.0 - smoothstep(-0.006, 0.002, d);
    if (inside < 0.003) discard;
    vec3 back = texture2D(bgBlur, gl_FragCoord.xy / res).rgb;
    vec3 n = normalize(vN); vec3 v = normalize(vV);
    float fres = pow(1.0 - abs(dot(n, v)), 2.5);
    vec3 body = mix(back, vec3(1.0), frost);
    float k = clamp(0.55 * vLuv.y + 0.45 * (1.0 - vLuv.x), 0.0, 1.0);
    body = mix(body * vec3(0.88, 0.93, 1.0), body, k);          // subtle blue inner gradient (away from the key)
    body += vec3(0.05, 0.05, 0.045) * k;                          // key light, top-left
    body += vec3(0.23, 0.51, 0.96) * (0.10 * max(n.x, 0.0) + 0.22 * fres); // blue rim light from the right + fresnel
    float rim = smoothstep(-0.026, -0.004, d);
    body = mix(body, vec3(1.06), rim * 0.9);                      // thin bright white rim
    vec4 ink = hasMap > 0.5 ? texture2D(map, vUv) : vec4(0.0);
    body = mix(body, ink.rgb, ink.a);
    float sw = exp(-pow((vLuv.y - scan.x) / 0.05, 2.0)) * scan.y;  // light sweep
    body += vec3(0.25, 0.5, 1.0) * sw * 0.45 + vec3(0.2) * sw;
    body += vec3(lift);
    float a = opacity * inside * mix(0.8, 1.0, max(rim, ink.a));
    float f = 1.0 - exp(-fogDensity * fogDensity * vDepth * vDepth);
    gl_FragColor = vec4(mix(body, fogColor, f), a);
  }`;

function glassMaterial(map: THREE.Texture | null, w: number, h: number, r: number, frost = 0.74) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...glassShared,
      map: { value: map },
      hasMap: { value: map ? 1 : 0 },
      opacity: { value: 1 },
      size: { value: new THREE.Vector2(w, h) },
      radius: { value: r },
      frost: { value: frost },
      lift: { value: 0 },
      scan: { value: new THREE.Vector2(-1, 0) },
    },
    vertexShader: GLASS_VS,
    fragmentShader: GLASS_FS,
    transparent: true,
    depthWrite: true,
  });
}

/** plane with a `luv` attribute (local 0..1 uv) for the glass shader */
function glassPlane(w: number, h: number) {
  const g = new THREE.PlaneGeometry(w, h);
  g.setAttribute('luv', g.attributes.uv.clone());
  return g;
}

/* ------------------------------------------------------------------ backdrop: bokeh, far/near blurred cards, haze floor, dust */

// large blurred white light blobs, far behind (parallax against the subject)
const bokeh: { s: THREE.Sprite; base: THREE.Vector3; amp: number; ph: number; op: number }[] = [];
{
  const rnd = mulberry32(4711);
  for (let i = 0; i < 9; i++) {
    const s = additiveSprite('#ffffff', 5 + rnd() * 7);
    const base = new THREE.Vector3(-10 + rnd() * 22, -3 + rnd() * 8, -12 - rnd() * 6);
    s.renderOrder = -10;
    scene.add(s);
    bokeh.push({ s, base, amp: 0.4 + rnd() * 0.8, ph: rnd() * 6.28, op: 0.25 + rnd() * 0.35 });
  }
}

// pre-blurred card sprites: far ones (mild blur) and a few near ones (strong blur) = fake depth of field
const blurFarTex = TX.blurCardTexture(5);
const blurNearTex = TX.blurCardTexture(14);
const blurCards: { m: THREE.Mesh; mat: THREE.MeshBasicMaterial; base: THREE.Vector3; rot: number; near: boolean; ph: number; op: number }[] = [];
{
  const rnd = mulberry32(8086);
  const add = (near: boolean, x: number, y: number, z: number, s: number, op: number) => {
    const mat = new THREE.MeshBasicMaterial({ map: near ? blurNearTex : blurFarTex, transparent: true, opacity: 0, depthWrite: false, fog: !near });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s * (340 / 256)), mat);
    m.renderOrder = near ? 30 : -5;
    scene.add(m);
    blurCards.push({ m, mat, base: new THREE.Vector3(x, y, z), rot: (rnd() - 0.5) * 0.6, near, ph: rnd() * 6.28, op });
  };
  for (let i = 0; i < 7; i++) add(false, -1 + rnd() * 9, -1.6 + rnd() * 4, -6 - rnd() * 5, 1.3 + rnd() * 0.6, 0.35 + rnd() * 0.25);
  add(true, 3.9, -1.9, 3.2, 1.6, 0.42);
  add(true, 4.8, 1.6, 2.6, 1.3, 0.3);
  add(true, 0.9, -2.5, 3.8, 1.5, 0.28);
}

// faint haze floor (reflective-ish sheen) + one blurred contact shadow under the subject
const FLOOR_Y = -2.45;
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(40, 40),
  new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color('#f3f8fc'), transparent: true, opacity: 0.55, depthWrite: false }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = FLOOR_Y;
scene.add(floor);
const contactShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(1, 1),
  new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color('#4f6f8f'), transparent: true, opacity: 0, depthWrite: false }),
);
contactShadow.rotation.x = -Math.PI / 2;
contactShadow.position.y = FLOOR_Y + 0.01;
scene.add(contactShadow);

// luminous glow behind the hero document
const heroGlow = additiveSprite('#3B82F6', 4.2);
scene.add(heroGlow);

const dustGroup = new THREE.Group();
{
  const rnd = mulberry32(31337);
  const n = 420;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = (rnd() - 0.5) * 30;
    arr[i * 3 + 1] = (rnd() - 0.5) * 16;
    arr[i * 3 + 2] = -18 + rnd() * 22;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const pts = new THREE.Points(
    g,
    new THREE.PointsMaterial({ size: 0.06, map: dotTex, color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }),
  );
  dustGroup.add(pts);
  scene.add(dustGroup);
}

/* ------------------------------------------------------------------ pages and their slices (chunks) */

function roundedShape(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, 1.5 * Math.PI, false);
  return s;
}

function cardGeometry(w: number, h: number, r: number, depth: number, v0: number, v1: number) {
  const g = new THREE.ExtrudeGeometry(roundedShape(w, h, r), { depth, bevelEnabled: false, curveSegments: 6 });
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const uv = g.attributes.uv;
  const luv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    if (Math.abs(nor.getZ(i)) > 0.5) uv.setXY(i, pos.getX(i) / w + 0.5, v0 + (v1 - v0) * (pos.getY(i) / h + 0.5));
    luv[i * 2] = pos.getX(i) / w + 0.5;
    luv[i * 2 + 1] = pos.getY(i) / h + 0.5;
  }
  g.setAttribute('luv', new THREE.BufferAttribute(luv, 2));
  g.translate(0, 0, -depth / 2);
  return g;
}

type CardMats = [THREE.ShaderMaterial, THREE.MeshBasicMaterial];
type Slice = {
  mesh: THREE.Mesh;
  mats: CardMats;
  halo: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  label: THREE.Mesh;
  labelMat: THREE.MeshBasicMaterial;
  j: number;
  dir: THREE.Vector3;
  len: number;
  rot: THREE.Euler;
  delay: number;
};
type Page = {
  idx: number;
  full: THREE.Mesh;
  fullMats: CardMats;
  halo: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  slices: Slice[];
  pos: (t: number) => number[];
};

const pageTextures = Array.from({ length: PAGE_COUNT }, (_, i) => TX.makePageTexture(i).tex);
const sourcePage = TX.makePageTexture(4, true);

/** glass cap (front/back faces) + bright thin edge (extruded sides) */
function cardMaterials(tex: THREE.Texture, lift: number, w = PW, h = PH): CardMats {
  const cap = glassMaterial(tex, w, h, 0.03);
  cap.uniforms.lift.value = lift;
  const side = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 });
  return [cap, side];
}

/** soft blue-grey drop shadow behind a card (blurred rounded rect, offset down-right away from the key light) */
function makeHalo(w: number, h: number, _color?: string) {
  const mat = new THREE.MeshBasicMaterial({ map: haloTex, color: new THREE.Color('#3a5574'), transparent: true, opacity: 0, depthWrite: false });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  scene.add(m);
  return { mesh: m, mat };
}

const pages: Page[] = [];
{
  const rnd = mulberry32(2024);
  for (let i = 0; i < PAGE_COUNT; i++) {
    // pose keys: [t, x,y,z, rx,ry,rz, s]
    const a = (i - 3) * 0.26;
    const phi = i * ((Math.PI * 2) / 6) + 0.5;
    const rho = 2.2 + rnd() * 1.1;
    const drift = [Math.cos(phi) * rho * 1.15 + 0.5, Math.sin(phi) * rho * 0.62, -1.4 - rnd() * 2.6];
    const hrot = [(rnd() - 0.5) * 0.7, (rnd() - 0.5) * 1.1, (rnd() - 0.5) * 0.7];
    const keys: number[][] =
      i === 0
        ? [
            [0.0, 0.0, 0.0, 0.0, 0.05, -0.3, 0.02, 1.75],
            [0.12, 0.0, 0.1, 0.35, 0.06, -0.22, 0.0, 1.62],
            [0.2, 0.0, 0.0, 0.0, 0.07, -0.2, 0.0, 1.12],
            [0.3, 2.5 * Math.sin(a), 0.0, 2.2 * (Math.cos(a) - 1), 0.0, -a * 0.9, a * 0.1, 1.2],
            [0.42, 2.8 * Math.sin(a), 0.06, 2.2 * (Math.cos(a) - 1) + 0.2, 0.02, -a * 0.9, a * 0.1, 1.2],
            [0.54, 3.1 * Math.sin(a), 0.1, 2.2 * (Math.cos(a) - 1) + 0.3, 0.04, -a * 0.9, a * 0.1, 1.2],
          ]
        : [
            [0.0, drift[0], drift[1], drift[2], hrot[0], hrot[1], hrot[2], 0.82],
            [0.12, drift[0] * 0.78 + 0.3, drift[1] * 0.82, drift[2] * 0.7 + 0.4, hrot[0] + 0.18, hrot[1] + 0.3, hrot[2] + 0.1, 0.95],
            [0.2, 0.05 * Math.sin(i * 2.1), -0.02 * i, -0.075 * i, 0.07, -0.2, 0.016 * ((i % 3) - 1), 1.12],
            [0.3, 2.5 * Math.sin(a), 0.05 * (i % 2), 2.2 * (Math.cos(a) - 1), 0.0, -a * 0.9, a * 0.1, 1.2],
            [0.42, 2.8 * Math.sin(a), 0.05 * (i % 2) + 0.06, 2.2 * (Math.cos(a) - 1) + 0.2, 0.02, -a * 0.9, a * 0.1, 1.2],
            [0.54, 3.1 * Math.sin(a), 0.1, 2.2 * (Math.cos(a) - 1) + 0.3, 0.04, -a * 0.9, a * 0.1, 1.2],
          ];
    const tr = Array.from({ length: 7 }, (_, c) => track(keys.map((k) => [k[0], k[c + 1]] as [number, number])));
    const halo = makeHalo(PW * 1.7, PH * 1.5, i === 0 ? '#3b9ad9' : '#4a8fc8');
    const fullMats = cardMaterials(pageTextures[i], i === 0 ? 0.03 : 0);
    const full = new THREE.Mesh(cardGeometry(PW, PH, 0.03, CARD_T, 0, 1), fullMats);
    scene.add(full);
    const page: Page = { idx: i, full, fullMats, halo: halo.mesh, haloMat: halo.mat, slices: [], pos: (t) => tr.map((f) => f(t)) };
    for (let j = 0; j < 3; j++) {
      const geo = cardGeometry(PW, SLICE_H, 0.028, CARD_T, 1 - (j + 1) / 3, 1 - j / 3);
      const mats = cardMaterials(pageTextures[i], 0, PW, SLICE_H);
      const mesh = new THREE.Mesh(geo, mats);
      scene.add(mesh);
      const sh = makeHalo(PW * 1.55, SLICE_H * 1.9, j === 1 ? '#f2a65a' : '#3b9ad9');
      const n = i * 3 + j;
      const labelTxt = j === 0 ? `p.${i + 1}` : `#${n + 1}`;
      const labelMat = new THREE.MeshBasicMaterial({ map: TX.labelTexture(labelTxt, j === 0 ? TX.ROYAL : TX.BLUE), transparent: true, opacity: 0, depthWrite: false });
      const label = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.136), labelMat);
      label.position.set(-PW / 2 + 0.24, SLICE_H / 2 - 0.1, CARD_T / 2 + 0.006);
      mesh.add(label);
      const th = rnd() * Math.PI * 2;
      const dir = new THREE.Vector3(Math.cos(th), (rnd() - 0.5) * 0.9, Math.sin(th) * 0.8);
      page.slices.push({
        mesh,
        mats,
        halo: sh.mesh,
        haloMat: sh.mat,
        label,
        labelMat,
        j,
        dir,
        len: 0.9 + rnd() * 1.1,
        rot: new THREE.Euler((rnd() - 0.5) * 0.7, (rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.8),
        delay: mulberry32(900 + n)() * 0.035, // staggered, seeded peel delay
      });
    }
    pages.push(page);
  }
}

/* ------------------------------------------------------------------ embedding cloud */

const cloud = new THREE.Group();
scene.add(cloud);
const clusterCenters: [number, number, number][] = [
  [-1.2, 0.5, 0.3],
  [1.9, 1.0, -0.7],
  [0.5, -1.2, 1.1],
  [-0.2, 1.7, -1.2],
  [2.3, -0.9, 0.9],
];
const pointBase: THREE.Vector3[] = [];
const pointCluster: number[] = [];
const pointSeed: number[] = [];
{
  const rnd = mulberry32(555);
  const g = () => (rnd() + rnd() + rnd() - 1.5) * 1.2;
  for (let i = 0; i < POINT_COUNT; i++) {
    const c = i < 21 ? i % 5 : Math.floor(rnd() * rnd() * 5 + rnd() * 2.2) % 5;
    const cc = clusterCenters[c];
    const s = 0.62;
    pointBase.push(new THREE.Vector3(cc[0] + g() * s, cc[1] + g() * s * 0.9, cc[2] + g() * s));
    pointCluster.push(c);
    pointSeed.push(rnd());
  }
}
const pointMesh = new THREE.InstancedMesh(
  new THREE.IcosahedronGeometry(1, 2),
  new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0, emissive: new THREE.Color('#3B82F6'), emissiveIntensity: 0.28, transparent: true, opacity: 0.92 }),
  POINT_COUNT,
);
const cloudGlow = additiveSprite('#8fb6f2', 7);
scene.add(cloudGlow);
pointMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
pointMesh.frustumCulled = false;
cloud.add(pointMesh);
pointMesh.setColorAt(0, new THREE.Color(1, 1, 1));

const neighbourLines = (() => {
  const pos: number[] = [];
  for (let i = 0; i < POINT_COUNT; i++) {
    const d: [number, number][] = [];
    for (let k = 0; k < POINT_COUNT; k++) if (k !== i) d.push([pointBase[i].distanceToSquared(pointBase[k]), k]);
    d.sort((a, b) => a[0] - b[0]);
    for (let n = 0; n < 2; n++) {
      const k = d[n][1];
      if (k > i || d[n][0] > 0.2) {
        pos.push(pointBase[i].x, pointBase[i].y, pointBase[i].z, pointBase[k].x, pointBase[k].y, pointBase[k].z);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x1f5fe0, transparent: true, opacity: 0, depthWrite: false }));
  cloud.add(m);
  return m;
})();

// nearest points to the "question" (cluster 1)
const LIT = (() => {
  const c = new THREE.Vector3(...clusterCenters[1]);
  const idx = pointBase.map((v, i) => [v.distanceTo(c), i] as [number, number]).filter((a) => pointCluster[a[1]] === 1);
  idx.sort((a, b) => a[0] - b[0]);
  return idx.slice(0, 5).map((a) => a[1]);
})();
const LIT_DIST = ['0.18', '0.21', '0.27', '0.31', '0.38'];
const litRank = new Map<number, number>(LIT.map((v, k) => [v, k]));

const litGlows = LIT.map(() => additiveSprite('#3B82F6', 0.7));
litGlows.forEach((s) => scene.add(s));
const tagSprites = LIT_DIST.map((t) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TX.tagTexture(t), transparent: true, depthTest: false, depthWrite: false, fog: false }));
  s.scale.set(0.46, 0.193, 1);
  s.renderOrder = 20;
  scene.add(s);
  return s;
});

/* ------------------------------------------------------------------ question orb, beam */

const orb = new THREE.Group();
scene.add(orb);
orb.add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color('#e9f1ff').multiplyScalar(1.15) })));
const orbGlow = additiveSprite('#1F5FE0', 1.9);
orb.add(orbGlow);
orb.add(additiveSprite('#ffffff', 0.6));
const orbRing = new THREE.Mesh(
  new THREE.RingGeometry(0.2, 0.222, 64),
  new THREE.MeshBasicMaterial({ color: new THREE.Color('#1F5FE0'), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
);
scene.add(orbRing);

const beamCore = new THREE.Mesh(
  new THREE.CylinderGeometry(0.012, 0.026, 1, 10, 1, true).translate(0, 0.5, 0),
  new THREE.MeshBasicMaterial({ color: new THREE.Color('#3B82F6').multiplyScalar(1.1), transparent: true, opacity: 0.95, depthWrite: false }),
);
const beamHalo = new THREE.Mesh(
  new THREE.CylinderGeometry(0.05, 0.11, 1, 14, 1, true).translate(0, 0.5, 0),
  new THREE.MeshBasicMaterial({ color: new THREE.Color('#8fb6f2'), transparent: true, opacity: 0.22, depthWrite: false }),
);
scene.add(beamCore, beamHalo);
// leader lines: orb -> each of the 5 nearest points, then point -> its distance tag
const litLinesGeo = new THREE.BufferGeometry();
litLinesGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(10 * 2 * 3), 3));
const litLines = new THREE.LineSegments(litLinesGeo, new THREE.LineBasicMaterial({ color: new THREE.Color('#1F5FE0'), transparent: true, opacity: 0.8, depthWrite: false, depthTest: false }));
litLines.frustumCulled = false;
litLines.renderOrder = 19;
scene.add(litLines);
/* ------------------------------------------------------------------ chat panel, source page, browser, bubble, snippet */

const panelCanvas = TX.makeCanvas(TX.PANEL_PX_W, TX.PANEL_PX_H);
const panelTex = TX.toTexture(panelCanvas.c);
const panelMat = glassMaterial(panelTex, PANEL_W, PANEL_H, 0.11, 0.8);
const panel = new THREE.Mesh(glassPlane(PANEL_W, PANEL_H), panelMat);
scene.add(panel);
const panelHalo = makeHalo(PANEL_W * 1.45, PANEL_H * 1.5);

const srcPageMats = cardMaterials(sourcePage.tex, 0.02);
const srcMesh = new THREE.Mesh(cardGeometry(PW, PH, 0.03, CARD_T, 0, 1), srcPageMats);
scene.add(srcMesh);
const srcHalo = makeHalo(PW * 1.7, PH * 1.5);
const srcHl = new THREE.Mesh(
  new THREE.PlaneGeometry(PW * 0.95, 0.12),
  new THREE.MeshBasicMaterial({ color: new THREE.Color('#F2A65A'), transparent: true, opacity: 0, depthWrite: false }),
);
srcHl.position.set(0, (0.5 - sourcePage.hlFrac) * PH, CARD_T / 2 + 0.004);
srcMesh.add(srcHl);
const hlAnchor = new THREE.Object3D();
hlAnchor.position.set(PW * 0.5, (0.5 - sourcePage.hlFrac) * PH, CARD_T);
srcMesh.add(hlAnchor);

const LINK_N = 48;
const linkGeo = new THREE.BufferGeometry();
linkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LINK_N * 3), 3));
const link = new THREE.Line(linkGeo, new THREE.LineBasicMaterial({ color: new THREE.Color('#F2A65A'), transparent: true, opacity: 0.9, depthWrite: false, depthTest: false }));
link.frustumCulled = false;
link.renderOrder = 19;
scene.add(link);
const linkSpark = additiveSprite('#F2A65A', 0.3);
linkSpark.renderOrder = 20;
scene.add(linkSpark);

const browserMat = glassMaterial(TX.makeBrowserTexture(), BROWSER_W, BROWSER_H, 0.11, 0.8);
const browser = new THREE.Mesh(glassPlane(BROWSER_W, BROWSER_H), browserMat);
scene.add(browser);
const browserHalo = makeHalo(BROWSER_W * 1.35, BROWSER_H * 1.45);
const bubbleMat = new THREE.MeshBasicMaterial({ map: TX.makeBubbleTexture(), transparent: true, depthWrite: false });
const bubble = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.58), bubbleMat);
scene.add(bubble);
const bubbleGlow = additiveSprite('#3B82F6', 1.5);
scene.add(bubbleGlow);
const bubbleRing = new THREE.Mesh(
  new THREE.RingGeometry(0.28, 0.3, 64),
  new THREE.MeshBasicMaterial({ color: new THREE.Color('#3B82F6'), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
);
scene.add(bubbleRing);

const snipCanvas = TX.makeCanvas(TX.SNIP_PX_W, TX.SNIP_PX_H);
const snipTex = TX.toTexture(snipCanvas.c);
const snipMat = glassMaterial(snipTex, SNIP_W, SNIP_H, SNIP_H / 2 - 0.02, 0.82);
const snip = new THREE.Mesh(glassPlane(SNIP_W, SNIP_H), snipMat);
scene.add(snip);
const snipHalo = makeHalo(SNIP_W * 1.25, SNIP_H * 2.2);
const snipGlow = additiveSprite('#7fd99a', 1);
scene.add(snipGlow);

/* ------------------------------------------------------------------ post-processing */

const composerTarget = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, composerTarget);
composer.setPixelRatio(1);
composer.addPass(new RenderPass(scene, camera));
// soft bloom with a high threshold: only rims, the orb and specular whites bloom, the bright sky does not
const bloom = new UnrealBloomPass(new THREE.Vector2(16, 16), 0.32, 0.55, 0.97);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const srgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
const finalPass = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    res: { value: new THREE.Vector2(1, 1) },
    mode: { value: 0 },
    calm: { value: 0.7 },
    topC: { value: srgb('#D3E3EE') },
    botC: { value: srgb('#A3BED2') },
    hazeC: { value: srgb('#D4E2EC') },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 res; uniform float mode; uniform float calm;
    uniform vec3 topC; uniform vec3 botC; uniform vec3 hazeC;
    varying vec2 vUv;
    float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec3 sky = mix(botC, topC, smoothstep(0.0, 1.0, vUv.y));
      bool desk = mode < 0.5;
      // calm zones: desktop left ~40 %, mobile top/bottom thirds -> low contrast, pulled toward the sky
      float m = desk
        ? 1.0 - smoothstep(0.30, 0.47, vUv.x)
        : smoothstep(0.69, 0.79, vUv.y) + (1.0 - smoothstep(0.21, 0.31, vUv.y));
      m = clamp(m, 0.0, 1.0) * calm;
      c = mix(c, mix(sky, c, 0.24), m);
      // top band soft and bright (navbar + wordmark live there)
      float top = smoothstep(desk ? 0.80 : 0.86, 1.0, vUv.y) * 0.6;
      c = mix(c, mix(sky, vec3(0.95, 0.97, 0.99), 0.35), top);
      // haze thickening toward the bottom
      float hz = 1.0 - smoothstep(0.0, desk ? 0.30 : 0.2, vUv.y);
      c = mix(c, hazeC, hz * hz * 0.85);
      // very subtle bright vignette
      vec2 q = vUv - 0.5; q.x *= res.x / res.y * 0.8;
      c = mix(c, vec3(0.94, 0.965, 0.985), smoothstep(0.38, 0.95, length(q)) * 0.1);
      // static (frame-independent) triangular dither + faint grain, so WebP does not band the smooth gradients
      vec2 fc = floor(gl_FragCoord.xy);
      float n = hash(fc) + hash(fc + 17.0) - 1.0;
      c += n * (2.6 / 255.0);
      gl_FragColor = vec4(c, 1.0);
    }`,
});
composer.addPass(finalPass);

/* ------------------------------------------------------------------ camera tracks */

// gentle orbit (within +-6 deg), dolly via the fitted distance, subtle roll, a different focal length per chapter
const camAz = track([[0, -0.1], [0.12, -0.06], [0.22, 0.03], [0.32, 0.09], [0.44, 0.06], [0.54, -0.02], [0.62, -0.08], [0.7, -0.1], [0.78, -0.03], [0.88, 0.04], [1, 0.02]]);
const camEl = track([[0, 0.08], [0.12, 0.1], [0.22, 0.15], [0.32, 0.1], [0.44, 0.16], [0.56, 0.18], [0.66, 0.2], [0.72, 0.14], [0.78, 0.05], [0.9, 0.06], [1, 0.05]]);
const camW = track([[0, 3.0], [0.12, 3.2], [0.22, 3.4], [0.32, 4.9], [0.44, 5.5], [0.54, 4.9], [0.62, 4.6], [0.72, 4.6], [0.78, 5.0], [0.86, 5.4], [0.92, 5.0], [1, 4.9]]);
const camH = track([[0, 2.9], [0.12, 3.0], [0.22, 2.4], [0.32, 2.7], [0.44, 3.1], [0.54, 3.4], [0.62, 3.6], [0.72, 3.6], [0.78, 2.6], [0.88, 3.3], [1, 3.6]]);
const camTx = track([[0, 0.1], [0.5, 0.0], [0.62, 0.45], [0.78, 0.2], [1, 0.25]]);
const camTy = track([[0, 0.0], [0.62, 0.15], [0.78, 0.0], [0.9, -0.15], [1, -0.4]]);
// focal length (vertical fov, deg): long lens hero, wider for the fan/chunks/cloud, tighter again for answer/publish
const camFov = track([[0, 24], [0.12, 26], [0.24, 31], [0.4, 34], [0.6, 38], [0.72, 36], [0.8, 29], [0.9, 27], [1, 26]]);
const camRoll = track([[0, 0.02], [0.12, 0.012], [0.3, -0.012], [0.5, 0.01], [0.66, -0.015], [0.8, 0.008], [1, 0.0]]);
// mobile: extra width factor so the fan (ingest/chunk) stays inside the safe margin
const mobW = track([[0, 1.12], [0.14, 1.16], [0.22, 1.0], [0.3, 1.12], [0.5, 1.17], [0.58, 1.12], [1, 1.1]]);

/* ------------------------------------------------------------------ per-frame update */

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _q2 = new THREE.Quaternion();
const _col = new THREE.Color();
const _tmpCol = new THREE.Color();
const BLUE_C = new THREE.Color('#8fb0dc');
const BLUE2_C = new THREE.Color('#3B82F6');
const LIT_C = new THREE.Color('#1F5FE0');
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const _back = new THREE.Matrix4();

function composeEuler(m: THREE.Matrix4, x: number, y: number, z: number, rx: number, ry: number, rz: number, s: number) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  return m.compose(_v.set(x, y, z), _q, _s.set(s, s, s));
}

function setOpacity(mats: THREE.Material[], o: number) {
  for (const m of mats) {
    if ((m as THREE.ShaderMaterial).isShaderMaterial) {
      (m as THREE.ShaderMaterial).uniforms.opacity.value = o;
    } else {
      m.opacity = o;
      m.transparent = o < 0.999;
    }
  }
}

/** drop shadow placement: behind the card, offset down-right (key light is top-left) */
function behind(m: THREE.Matrix4, dz: number, out: THREE.Mesh) {
  _m2.copy(m).multiply(_back.makeTranslation(0.06, -0.09, dz * 5));
  _m2.decompose(out.position, out.quaternion, out.scale);
}

type Layout = { mobile: boolean; aspect: number; fracW: number; fracH: number; shiftX: number; shiftY: number };

function layoutFor(w: number, h: number): Layout {
  const aspect = w / h;
  return aspect < 1
    ? { mobile: true, aspect, fracW: 0.84, fracH: 0.36, shiftX: 0, shiftY: 0 }
    : { mobile: false, aspect, fracW: 0.54, fracH: 0.62, shiftX: 0.17, shiftY: 0.05 };
}

/** stagger + seeded sweep of the ingest light scan over page i: returns [position in page luv.y, strength] */
function scanOf(p: number, i: number): [number, number] {
  const t = lin(p, 0.212 + 0.013 * i, 0.262 + 0.013 * i);
  return [1.1 - 1.2 * t, Math.sin(Math.PI * t)];
}

function litAmount(p: number, k: number) {
  return ramp(p, 0.648 + 0.011 * k, 0.672 + 0.011 * k);
}

function update(p: number, lay: Layout) {
  // cloud group first: chunk targets depend on its transform
  cloud.rotation.set(0.05, 0.9 * ramp(p, 0.5, 0.82) - 0.1 * ramp(p, 0.5, 0.64), 0);
  cloud.position.set(0.1 * ramp(p, 0.5, 0.7), 0, 0);
  cloud.updateMatrixWorld(true);

  // ---- pages and chunk cards
  const c1 = ramp(p, 0.32, 0.43);
  const c2 = ramp(p, 0.52, 0.64);
  const pagesVisible = p < 0.655;
  for (const page of pages) {
    const P = page.pos(p);
    const i = page.idx;
    if (lay.mobile && i > 0) {
      // portrait: pull the drifting hero pages in horizontally and spread them vertically (no edge crop)
      const k = 1 - ramp(p, 0.13, 0.2);
      P[0] *= lerp(1, 0.5, k);
      P[1] *= lerp(1, 1.3, k);
    }
    const bob = Math.sin(p * 38 + i * 1.7) * 0.025 * (1 - ramp(p, 0.15, 0.22) * 0.5);
    const pageM = composeEuler(new THREE.Matrix4(), P[0], P[1] + bob, P[2], P[3], P[4], P[5], P[6]);
    const heroOp = i === 0 ? 0.55 : 0.2;
    const hOp = (heroOp * (1 - ramp(p, 0.14, 0.3)) + 0.16 * ramp(p, 0.14, 0.26)) * (i === 0 ? 1 : lerp(0.4, 1, ramp(p, 0, 0.1))) * (1 - c1);
    page.haloMat.opacity = hOp * 0.9;
    page.halo.visible = pagesVisible && hOp > 0.005;
    if (page.halo.visible) behind(pageM, -0.04, page.halo);
    const fade = i === 0 ? 1 : lerp(0.3, 1, ramp(p, 0.0, 0.11));
    const split = c1 > 0.002;
    page.full.visible = pagesVisible && !split;
    if (page.full.visible) {
      pageM.decompose(page.full.position, page.full.quaternion, page.full.scale);
      setOpacity(page.fullMats, fade);
      const sc = scanOf(p, i);
      page.fullMats[0].uniforms.scan.value.set(sc[0], sc[1]);
    }
    const scP = scanOf(p, i);
    for (const sl of page.slices) {
      const mesh = sl.mesh;
      mesh.visible = pagesVisible && split;
      if (!mesh.visible) {
        sl.halo.visible = false;
        continue;
      }
      const off = 1 - sl.j;
      // peel away with a seeded stagger and a small overshoot
      const c3 = easeOutBack(lin(p, 0.4 + sl.delay, 0.515 + sl.delay));
      _e.set(sl.rot.x * c3, sl.rot.y * c3, sl.rot.z * c3, 'YXZ');
      _q2.setFromEuler(_e);
      const ls = 1 - 0.1 * c3;
      const local = new THREE.Matrix4().compose(new THREE.Vector3(0, off * SLICE_H * (1 + 0.34 * c1), off * 0.28 * c1), _q2, new THREE.Vector3(ls, ls, ls));
      _m2.copy(pageM).multiply(local);
      _m2.decompose(mesh.position, mesh.quaternion, mesh.scale);
      mesh.position.addScaledVector(sl.dir, sl.len * c3);
      if (c2 > 0) {
        const target = cloud.localToWorld(pointBase[i * 3 + sl.j].clone());
        mesh.position.lerp(target, c2);
        mesh.position.y += Math.sin(c2 * Math.PI) * 0.5;
        mesh.scale.multiplyScalar(lerp(1, 0.05, ramp(c2, 0.1, 1)));
      }
      setOpacity(sl.mats, fade);
      const hv = 0.38 * c1 * (1 - ramp(c2, 0.35, 0.9));
      sl.haloMat.opacity = hv;
      sl.halo.visible = hv > 0.005;
      if (sl.halo.visible) {
        mesh.updateMatrix();
        behind(mesh.matrix, -0.03, sl.halo);
      }
      sl.mats[0].uniforms.lift.value = 0.025 * clamp(c3);
      sl.mats[0].uniforms.scan.value.set((scP[0] - (1 - (sl.j + 1) / 3)) * 3, scP[1]);
      sl.labelMat.opacity = ramp(p, 0.385, 0.44) * (1 - ramp(p, 0.55, 0.6));
      sl.label.visible = sl.labelMat.opacity > 0.01;
    }
  }

  // luminous glow behind the hero document
  const hg = 1 - ramp(p, 0.08, 0.2);
  heroGlow.visible = hg > 0.01;
  if (heroGlow.visible) {
    heroGlow.position.copy(pages[0].full.position).add(_v.set(0.15, -0.1, -0.7));
    heroGlow.material.opacity = 0.45 * hg;
  }

  // ---- point cloud
  const outAll = ramp(p, 0.7, 0.745);
  for (let i = 0; i < POINT_COUNT; i++) {
    const seed = pointSeed[i];
    const rank = litRank.get(i);
    const appear = i < 21 ? ramp(p, 0.585, 0.64) : ramp(p, 0.55 + seed * 0.07, 0.62 + seed * 0.07);
    const lit = rank !== undefined ? litAmount(p, rank) : 0;
    const out = rank !== undefined ? ramp(p, 0.73, 0.775) : outAll;
    const s = (0.05 + seed * 0.03) * appear * (1 + 1.1 * lit) * (1 - out);
    _m.compose(pointBase[i], _q.identity(), _s.set(s, s, s));
    pointMesh.setMatrixAt(i, _m);
    _col.copy(BLUE_C).lerp(BLUE2_C, seed);
    if (lit > 0) _col.lerp(LIT_C, lit);
    pointMesh.setColorAt(i, _col);
  }
  pointMesh.instanceMatrix.needsUpdate = true;
  pointMesh.instanceColor!.needsUpdate = true;
  pointMesh.visible = p > 0.55 && p < 0.8;
  const cg = ramp(p, 0.56, 0.64) * (1 - outAll);
  cloudGlow.visible = cg > 0.01;
  if (cloudGlow.visible) {
    cloud.localToWorld(cloudGlow.position.set(0.8, 0.2, -0.6));
    cloudGlow.material.opacity = 0.4 * cg;
  }
  const nlOp = 0.2 * ramp(p, 0.6, 0.66) * (1 - outAll);
  (neighbourLines.material as THREE.LineBasicMaterial).opacity = nlOp;
  neighbourLines.visible = nlOp > 0.003;

  // ---- orb, beam, lit points
  const litWorld = LIT.map((id) => cloud.localToWorld(pointBase[id].clone()));
  const tagVis = (k: number) => ramp(p, 0.668 + 0.009 * k, 0.69 + 0.009 * k) * (1 - ramp(p, 0.715, 0.74));
  const tagScale = (k: number) => lerp(0.8, 1, tagVis(k)) * 1.15;
  const tagPos = (k: number, out: THREE.Vector3) => out.copy(litWorld[k]).add(_v.set(0.62 + 0.12 * (k % 2), 0.5 - 0.27 * k, 0.1));
  const orbIn = ramp(p, 0.575, 0.625);
  const orbOut = ramp(p, 0.7, 0.74);
  const orbVis = orbIn * (1 - orbOut);
  orb.visible = orbVis > 0.01;
  orbRing.visible = beamCore.visible = beamHalo.visible = litLines.visible = orb.visible;
  if (orb.visible) {
    const rest = tmpA.copy(litWorld[0]).add(_v.set(1.05, -1.05, 1.1));
    const far = tmpB.copy(rest).add(_v.set(3.2, -2.0, 2.5));
    orb.position.lerpVectors(far, rest, orbIn);
    orb.scale.setScalar(orbVis * (1 + 0.12 * Math.sin(p * 260)));
    orbGlow.material.opacity = 0.8 * orbVis;
    const rp = (p - 0.6) * 9;
    const rf = rp - Math.floor(rp);
    orbRing.position.copy(orb.position);
    orbRing.quaternion.copy(camera.quaternion);
    orbRing.scale.setScalar(0.6 + 3.2 * rf);
    (orbRing.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - rf) * orbVis;
    const grow = ramp(p, 0.622, 0.656);
    const dir = tmpA.copy(litWorld[0]).sub(orb.position);
    const len = dir.length();
    dir.normalize();
    _q2.setFromUnitVectors(_v.set(0, 1, 0), dir);
    for (const b of [beamCore, beamHalo]) {
      b.position.copy(orb.position);
      b.quaternion.copy(_q2);
      b.scale.set(1, len * grow, 1);
      (b.material as THREE.MeshBasicMaterial).opacity = (b === beamCore ? 0.95 : 0.22) * (1 - orbOut) * (0.85 + 0.15 * Math.sin(p * 400));
    }
    const arr = litLinesGeo.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < 5; k++) {
      // orb -> point (grows as the point lights up)
      const to = tmpB.copy(orb.position).lerp(litWorld[k], litAmount(p, k));
      arr.setXYZ(k * 2, orb.position.x, orb.position.y, orb.position.z);
      arr.setXYZ(k * 2 + 1, to.x, to.y, to.z);
      // point -> distance tag (short leader ending at the tag's left edge)
      const tp = tagPos(k, _p);
      tp.x -= 0.23 * tagScale(k);
      tp.lerp(litWorld[k], 1 - tagVis(k));
      arr.setXYZ(10 + k * 2, litWorld[k].x, litWorld[k].y, litWorld[k].z);
      arr.setXYZ(10 + k * 2 + 1, tp.x, tp.y, tp.z);
    }
    arr.needsUpdate = true;
    (litLines.material as THREE.LineBasicMaterial).opacity = 0.75 * (1 - orbOut);
  }
  for (let k = 0; k < 5; k++) {
    const vis = litAmount(p, k) * (1 - ramp(p, 0.73, 0.775));
    litGlows[k].visible = vis > 0.01;
    litGlows[k].position.copy(litWorld[k]);
    litGlows[k].material.opacity = 0.6 * vis;
    litGlows[k].scale.setScalar(0.5 + 0.35 * vis);
    const tv = tagVis(k);
    tagSprites[k].visible = tv > 0.01;
    tagSprites[k].material.opacity = tv;
    tagPos(k, tagSprites[k].position);
    const sc = tagScale(k);
    tagSprites[k].scale.set(0.46 * sc, 0.193 * sc, 1);
  }

  // ---- browser (needed first: the bubble docks onto it)
  const bIn = ramp(p, 0.8, 0.93);
  const bOp = ramp(p, 0.8, 0.875);
  const bm = composeEuler(new THREE.Matrix4(), 0.3, 0.15 - 3.0 * (1 - bIn) + Math.sin(p * 21) * 0.03, -0.9, 0.0, -0.12, 0.0, lerp(0.92, 1, bIn));
  bm.decompose(browser.position, browser.quaternion, browser.scale);
  browser.visible = bOp > 0.01;
  browserMat.uniforms.opacity.value = bOp;
  browser.updateMatrixWorld(true);
  browserHalo.mesh.visible = browser.visible;
  browserHalo.mat.opacity = 0.26 * bOp;
  if (browser.visible) behind(bm, -0.06, browserHalo.mesh);
  const dockWorld = browser.localToWorld(new THREE.Vector3(BROWSER_W / 2 - 0.5, -BROWSER_H / 2 + 0.52, 0.1));

  // ---- chat panel -> bubble
  const panelIn = ramp(p, 0.7, 0.745);
  const dock = ramp(p, 0.885, 0.955);
  const pPos = tmpA.set(-0.35, Math.sin(p * 33) * 0.03, 0.05);
  const panelVis = panelIn * (1 - ramp(dock, 0.55, 0.95));
  panel.visible = panelVis > 0.01;
  panelHalo.mesh.visible = panel.visible;
  if (panel.visible) {
    TX.drawPanel(panelCanvas.ctx, p);
    panelTex.needsUpdate = true;
    panelMat.uniforms.opacity.value = panelVis;
  }
  panel.position.lerpVectors(pPos, dockWorld, dock);
  panel.position.z += Math.sin(dock * Math.PI) * 0.45;
  _e.set(0, lerp(0.1, -0.12, dock), 0, 'YXZ');
  panel.quaternion.setFromEuler(_e);
  panel.scale.setScalar(lerp(lerp(0.94, 1, panelIn), 0.17, dock));
  if (panel.visible) {
    panelHalo.mesh.position.copy(panel.position).add(_v.set(0.1 * panel.scale.x, -0.14 * panel.scale.x, -0.3));
    panelHalo.mesh.quaternion.copy(panel.quaternion);
    panelHalo.mesh.scale.copy(panel.scale);
    panelHalo.mat.opacity = 0.26 * panelVis;
  }
  panel.updateMatrixWorld(true);
  const bubVis = ramp(dock, 0.45, 0.9);
  bubble.visible = bubVis > 0.01;
  bubbleGlow.visible = bubble.visible;
  bubbleRing.visible = p > 0.95 && p < 0.99;
  if (bubble.visible) {
    bubble.position.copy(panel.position);
    bubble.quaternion.copy(panel.quaternion);
    bubble.scale.setScalar(lerp(0.8, 1, easeOutBack(lin(p, 0.935, 0.975))));
    bubbleMat.opacity = bubVis;
    bubbleGlow.position.copy(bubble.position).add(_v.set(0, 0, -0.05));
    bubbleGlow.material.opacity = 0.42 * bubVis;
    bubbleGlow.scale.setScalar(1.3);
  }
  if (bubbleRing.visible) {
    const rf = lin(p, 0.95, 0.99);
    bubbleRing.position.copy(dockWorld);
    bubbleRing.quaternion.copy(browser.quaternion);
    bubbleRing.scale.setScalar(0.8 + 2.4 * rf);
    (bubbleRing.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - rf);
  }

  // ---- source page flying in from the nearest point
  const fly = ramp(p, 0.77, 0.83);
  const srcOut = ramp(p, 0.86, 0.915);
  srcMesh.visible = fly > 0.005 && srcOut < 0.995;
  srcHalo.mesh.visible = srcMesh.visible;
  if (srcMesh.visible) {
    const endPos = tmpA.set(2.25, -0.05 + Math.sin(p * 29) * 0.03, 0.6 - 1.4 * srcOut);
    const sp = _p.lerpVectors(litWorld[0], endPos, fly);
    sp.y += Math.sin(fly * Math.PI) * 0.55;
    const sm = composeEuler(new THREE.Matrix4(), sp.x, sp.y, sp.z, lerp(0.5, 0.02, fly), lerp(1.4, -0.34, fly), lerp(0.6, 0.03, fly), lerp(0.05, 1.12, fly) * (1 - 0.18 * srcOut));
    sm.decompose(srcMesh.position, srcMesh.quaternion, srcMesh.scale);
    setOpacity(srcPageMats, 1 - srcOut);
    srcMesh.updateMatrixWorld(true);
    srcHalo.mat.opacity = 0.3 * fly * (1 - srcOut);
    behind(sm, -0.04, srcHalo.mesh);
    (srcHl.material as THREE.MeshBasicMaterial).opacity = (0.16 + 0.08 * Math.sin(p * 210)) * ramp(p, 0.815, 0.85) * (1 - srcOut);
  }
  // citation link: chip [1] -> highlighted passage
  const linkOn = ramp(p, 0.805, 0.84) * (1 - ramp(p, 0.855, 0.885));
  link.visible = linkOn > 0.01 && srcMesh.visible && panel.visible;
  linkSpark.visible = link.visible;
  if (link.visible) {
    const chip = panel.localToWorld(new THREE.Vector3((TX.panelChips.c1.x / TX.PANEL_PX_W - 0.5) * PANEL_W, (0.5 - TX.panelChips.c1.y / TX.PANEL_PX_H) * PANEL_H, 0.01));
    const hl = hlAnchor.getWorldPosition(new THREE.Vector3());
    const mid = chip.clone().lerp(hl, 0.5).add(new THREE.Vector3(0, 0.5, 0.7));
    const arr = linkGeo.attributes.position as THREE.BufferAttribute;
    const g = ramp(p, 0.805, 0.835);
    const bez = (t: number, out: THREE.Vector3) => {
      const a = 1 - t;
      return out.set(a * a * chip.x + 2 * a * t * mid.x + t * t * hl.x, a * a * chip.y + 2 * a * t * mid.y + t * t * hl.y, a * a * chip.z + 2 * a * t * mid.z + t * t * hl.z);
    };
    for (let k = 0; k < LINK_N; k++) {
      bez((k / (LINK_N - 1)) * g, _p);
      arr.setXYZ(k, _p.x, _p.y, _p.z);
    }
    arr.needsUpdate = true;
    (link.material as THREE.LineBasicMaterial).opacity = 0.9 * linkOn;
    bez((((p - 0.805) * 22) % 1) * g, linkSpark.position);
    linkSpark.material.opacity = 0.85 * linkOn;
  }

  // ---- snippet bar
  const sIn = ramp(p, 0.94, 0.968);
  snip.visible = sIn > 0.01;
  snipHalo.mesh.visible = snip.visible;
  if (snip.visible) {
    TX.drawSnippet(snipCanvas.ctx, p);
    snipTex.needsUpdate = true;
    snipMat.uniforms.opacity.value = sIn;
    snip.position.set(0.3, -1.92 - 0.25 * (1 - sIn), -0.35);
    _e.set(0, -0.12, 0, 'YXZ');
    snip.quaternion.setFromEuler(_e);
    snipHalo.mesh.position.copy(snip.position).add(_v.set(0.08, -0.1, -0.25));
    snipHalo.mesh.quaternion.copy(snip.quaternion);
    snipHalo.mat.opacity = 0.22 * sIn;
  }
  // soft success glow when the snippet completes
  const ok = ramp(p, 0.975, 0.995);
  snipGlow.visible = snip.visible && ok > 0.01;
  if (snipGlow.visible) {
    snip.updateMatrixWorld(true);
    snip.localToWorld(snipGlow.position.set(SNIP_W / 2 - 0.27, 0, 0.05));
    snipGlow.material.opacity = 0.5 * ok;
    snipGlow.scale.setScalar(0.7 + 0.5 * ok);
  }

  // ---- backdrop: idle drift is a function of progress only (never time)
  for (const b of bokeh) {
    b.s.position.set(b.base.x - 1.6 * p + Math.sin(p * 3 + b.ph) * b.amp, b.base.y + Math.cos(p * 2.4 + b.ph) * b.amp * 0.5, b.base.z);
    b.s.material.opacity = b.op;
  }
  for (const c of blurCards) {
    const vis = c.near ? (lay.mobile ? 0 : 1 - ramp(p, 0.24, 0.4)) : 0.85 - 0.35 * ramp(p, 0.5, 0.75);
    c.m.visible = vis > 0.01;
    if (!c.m.visible) continue;
    c.m.position.set(c.base.x + Math.sin(p * 4 + c.ph) * 0.15, c.base.y + (c.near ? -1.4 : 0.6) * p + Math.cos(p * 3 + c.ph) * 0.08, c.base.z);
    c.m.quaternion.copy(camera.quaternion);
    c.m.rotateZ(c.rot + Math.sin(p * 2 + c.ph) * 0.05);
    c.mat.opacity = c.op * vis;
  }
  dustGroup.position.y = p * 0.9;
  dustGroup.rotation.y = p * 0.2;
  floor.position.y = FLOOR_Y - (lay.mobile ? 0.4 : 0);
  // contact shadow: softer, larger and fainter the higher the subject floats above the floor
  const hgt = Math.max(0.5, camTy(p) - floor.position.y);
  contactShadow.position.set(camTx(p) + 0.7, floor.position.y + 0.01, -0.3);
  contactShadow.scale.set(3.5 + hgt * 1.6, 2.2 + hgt * 0.9, 1);
  (contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.42 * clamp(1.3 / hgt);
}

/* ------------------------------------------------------------------ camera rig + public API */

let curW = 0;
let curH = 0;

function setSize(w: number, h: number) {
  if (w === curW && h === curH) return;
  curW = w;
  curH = h;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.setSize(w, h);
  finalPass.uniforms.res.value.set(w, h);
  glassShared.res.value.set(w, h);
  camera.aspect = w / h;
}

function placeCamera(p: number, lay: Layout) {
  camera.fov = camFov(p);
  const vh1 = 2 * Math.tan((camera.fov * Math.PI) / 360);
  const vw1 = vh1 * lay.aspect;
  const W = camW(p) * (lay.mobile ? mobW(p) : 1);
  const H = camH(p);
  const r = Math.max(W / (lay.fracW * vw1), H / (lay.fracH * vh1));
  const az = camAz(p);
  const el = camEl(p);
  const tx = camTx(p);
  const ty = camTy(p);
  camera.position.set(tx + r * Math.sin(az) * Math.cos(el), ty + r * Math.sin(el), r * Math.cos(az) * Math.cos(el));
  camera.lookAt(tx, ty, 0);
  camera.rotateZ(camRoll(p));
  if (lay.shiftX !== 0 || lay.shiftY !== 0) camera.setViewOffset(curW, curH, -lay.shiftX * curW, -lay.shiftY * curH, curW, curH);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

(window as any).renderFrame = (progress: number, w: number, h: number) => {
  const p = clamp(progress);
  setSize(w, h);
  const lay = layoutFor(w, h);
  finalPass.uniforms.mode.value = lay.mobile ? 1 : 0;
  finalPass.uniforms.calm.value = lay.mobile ? 0.6 : 0.74;
  placeCamera(p, lay);
  update(p, lay);
  composer.render();
  return true;
};

const gl = renderer.getContext();
const dbg = gl.getExtension('WEBGL_debug_renderer_info');
(window as any).glInfo = {
  version: gl.getParameter(gl.VERSION),
  renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
  vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
};
(window as any).sceneReady = true;