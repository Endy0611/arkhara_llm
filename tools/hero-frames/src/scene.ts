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

const BG_HEX = 0x0f1318;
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
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(BG_HEX);
scene.fog = new THREE.FogExp2(BG_HEX, 0.052);

const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 80);

/* ------------------------------------------------------------------ environment + lights */

function buildEnvironment() {
  const env = new THREE.Scene();
  const sphereGeo = new THREE.SphereGeometry(20, 32, 16);
  const col = new Float32Array(sphereGeo.attributes.position.count * 3);
  const top = new THREE.Color('#2a4764');
  const bot = new THREE.Color('#0a0d12');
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
  soft('#3b9ad9', 3.2, [-9, 7, 8], [10, 6]);
  soft('#f2a65a', 3.0, [10, -2, 6], [6, 8]);
  soft('#dfeeff', 2.2, [0, 14, 2], [14, 3]);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(env, 0.03);
  pm.dispose();
  return rt.texture;
}
scene.environment = buildEnvironment();
scene.environmentIntensity = 0.55;

const keyLight = new THREE.DirectionalLight(0xd6e8ff, 1.5);
keyLight.position.set(3, 4, 5);
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0xf2a65a, 1.0);
rimLight.position.set(-4, -1, -3);
scene.add(rimLight);
scene.add(new THREE.HemisphereLight(0x6a8fb8, 0x1a1410, 0.45));

/* ------------------------------------------------------------------ shared textures */

const glowTex = TX.glowTexture();
const haloTex = TX.haloTexture();
const dotTex = TX.dotTexture();

function additiveSprite(color: string, scale: number) {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(color), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }),
  );
  s.scale.setScalar(scale);
  return s;
}

/* ------------------------------------------------------------------ backdrop: glows, floor, dust */

const bgBlue = additiveSprite('#3b9ad9', 17);
bgBlue.position.set(3.5, 2.3, -8);
scene.add(bgBlue);
const bgOrange = additiveSprite('#f2a65a', 16);
bgOrange.position.set(6.5, -2.6, -6.5);
scene.add(bgOrange);

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(46, 46),
  new THREE.MeshBasicMaterial({ map: TX.gridTexture(), color: new THREE.Color('#4a8fc8'), transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -3.0;
scene.add(floor);

const dustGroup = new THREE.Group();
{
  const rnd = mulberry32(31337);
  const n = 520;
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
    new THREE.PointsMaterial({ size: 0.05, map: dotTex, color: 0xa9d0f0, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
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
  for (let i = 0; i < pos.count; i++) {
    if (Math.abs(nor.getZ(i)) > 0.5) uv.setXY(i, pos.getX(i) / w + 0.5, v0 + (v1 - v0) * (pos.getY(i) / h + 0.5));
  }
  g.translate(0, 0, -depth / 2);
  return g;
}

type Slice = {
  mesh: THREE.Mesh;
  mats: THREE.MeshStandardMaterial[];
  halo: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  label: THREE.Mesh;
  labelMat: THREE.MeshBasicMaterial;
  j: number;
  dir: THREE.Vector3;
  len: number;
  rot: THREE.Euler;
};
type Page = {
  idx: number;
  full: THREE.Mesh;
  fullMats: THREE.MeshStandardMaterial[];
  halo: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  slices: Slice[];
  pos: (t: number) => number[];
};

const pageTextures = Array.from({ length: PAGE_COUNT }, (_, i) => TX.makePageTexture(i).tex);
const sourcePage = TX.makePageTexture(4, true);

function cardMaterials(tex: THREE.Texture, emissive: number) {
  const cap = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.6,
    metalness: 0.0,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: tex,
    emissiveIntensity: emissive,
    envMapIntensity: 0.8,
  });
  const side = new THREE.MeshStandardMaterial({ color: 0x9cc6ea, roughness: 0.4, metalness: 0.2, emissive: new THREE.Color(0x3b9ad9), emissiveIntensity: 0.5 });
  return [cap, side];
}

function makeHalo(w: number, h: number, color: string) {
  const mat = new THREE.MeshBasicMaterial({ map: haloTex, color: new THREE.Color(color), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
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
    const fullMats = cardMaterials(pageTextures[i], i === 0 ? 0.62 : 0.45) as THREE.MeshStandardMaterial[];
    const full = new THREE.Mesh(cardGeometry(PW, PH, 0.03, CARD_T, 0, 1), fullMats);
    scene.add(full);
    const page: Page = { idx: i, full, fullMats, halo: halo.mesh, haloMat: halo.mat, slices: [], pos: (t) => tr.map((f) => f(t)) };
    for (let j = 0; j < 3; j++) {
      const geo = cardGeometry(PW, SLICE_H, 0.028, CARD_T, 1 - (j + 1) / 3, 1 - j / 3);
      const mats = cardMaterials(pageTextures[i], i === 0 ? 0.55 : 0.42);
      const mesh = new THREE.Mesh(geo, mats);
      scene.add(mesh);
      const sh = makeHalo(PW * 1.55, SLICE_H * 1.9, j === 1 ? '#f2a65a' : '#3b9ad9');
      const n = i * 3 + j;
      const labelTxt = j === 0 ? `p.${i + 1}` : `#${n + 1}`;
      const labelMat = new THREE.MeshBasicMaterial({ map: TX.labelTexture(labelTxt, j === 1 ? TX.ORANGE : TX.BLUE), transparent: true, opacity: 0, depthWrite: false });
      const label = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.136), labelMat);
      label.position.set(-PW / 2 + 0.24, SLICE_H / 2 - 0.1, CARD_T / 2 + 0.006);
      mesh.add(label);
      const th = rnd() * Math.PI * 2;
      const dir = new THREE.Vector3(Math.cos(th), (rnd() - 0.5) * 0.9, Math.sin(th) * 0.8);
      page.slices.push({
        mesh,
        mats: mats as THREE.MeshStandardMaterial[],
        halo: sh.mesh,
        haloMat: sh.mat,
        label,
        labelMat,
        j,
        dir,
        len: 0.9 + rnd() * 1.1,
        rot: new THREE.Euler((rnd() - 0.5) * 0.7, (rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.8),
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
const pointMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), POINT_COUNT);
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
  const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x4a8fc8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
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

const litGlows = LIT.map(() => additiveSprite('#f2a65a', 0.7));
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
orb.add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color('#f2a65a').multiplyScalar(2.6) })));
const orbGlow = additiveSprite('#f2a65a', 1.9);
orb.add(orbGlow);
orb.add(additiveSprite('#ffd7a8', 0.7));
const orbRing = new THREE.Mesh(
  new THREE.RingGeometry(0.2, 0.225, 64),
  new THREE.MeshBasicMaterial({ color: new THREE.Color('#f2a65a').multiplyScalar(1.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
);
scene.add(orbRing);

const beamCore = new THREE.Mesh(
  new THREE.CylinderGeometry(0.014, 0.03, 1, 10, 1, true).translate(0, 0.5, 0),
  new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd7a8').multiplyScalar(2.2), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
);
const beamHalo = new THREE.Mesh(
  new THREE.CylinderGeometry(0.05, 0.12, 1, 14, 1, true).translate(0, 0.5, 0),
  new THREE.MeshBasicMaterial({ color: new THREE.Color('#f2a65a'), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }),
);
scene.add(beamCore, beamHalo);
const litLinesGeo = new THREE.BufferGeometry();
litLinesGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(4 * 2 * 3), 3));
const litLines = new THREE.LineSegments(litLinesGeo, new THREE.LineBasicMaterial({ color: new THREE.Color('#f2a65a').multiplyScalar(1.8), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
litLines.frustumCulled = false;
scene.add(litLines);
/* ------------------------------------------------------------------ chat panel, source page, browser, bubble, snippet */

const panelCanvas = TX.makeCanvas(TX.PANEL_PX_W, TX.PANEL_PX_H);
const panelTex = TX.toTexture(panelCanvas.c);
const panelMat = new THREE.MeshBasicMaterial({ map: panelTex, transparent: true, depthWrite: false });
const panel = new THREE.Mesh(new THREE.PlaneGeometry(PANEL_W, PANEL_H), panelMat);
scene.add(panel);
const panelHalo = makeHalo(PANEL_W * 1.45, PANEL_H * 1.5, '#3b9ad9');

const srcPageMats = cardMaterials(sourcePage.tex, 0.45);
const srcMesh = new THREE.Mesh(cardGeometry(PW, PH, 0.03, CARD_T, 0, 1), srcPageMats);
scene.add(srcMesh);
const srcHalo = makeHalo(PW * 1.7, PH * 1.5, '#f2a65a');
const srcHl = new THREE.Mesh(
  new THREE.PlaneGeometry(PW * 0.95, 0.12),
  new THREE.MeshBasicMaterial({ color: new THREE.Color('#f2a65a').multiplyScalar(1.4), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
);
srcHl.position.set(0, (0.5 - sourcePage.hlFrac) * PH, CARD_T / 2 + 0.004);
srcMesh.add(srcHl);
const hlAnchor = new THREE.Object3D();
hlAnchor.position.set(PW * 0.5, (0.5 - sourcePage.hlFrac) * PH, CARD_T);
srcMesh.add(hlAnchor);

const LINK_N = 48;
const linkGeo = new THREE.BufferGeometry();
linkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LINK_N * 3), 3));
const link = new THREE.Line(linkGeo, new THREE.LineBasicMaterial({ color: new THREE.Color('#f2a65a').multiplyScalar(1.8), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
link.frustumCulled = false;
scene.add(link);
const linkSpark = additiveSprite('#ffd7a8', 0.35);
scene.add(linkSpark);

const browserMat = new THREE.MeshBasicMaterial({ map: TX.makeBrowserTexture(), transparent: true, depthWrite: false });
const browser = new THREE.Mesh(new THREE.PlaneGeometry(BROWSER_W, BROWSER_H), browserMat);
scene.add(browser);
const browserHalo = makeHalo(BROWSER_W * 1.35, BROWSER_H * 1.45, '#3b9ad9');
const bubbleMat = new THREE.MeshBasicMaterial({ map: TX.makeBubbleTexture(), transparent: true, depthWrite: false });
const bubble = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.58), bubbleMat);
scene.add(bubble);
const bubbleGlow = additiveSprite('#f2a65a', 1.5);
scene.add(bubbleGlow);
const bubbleRing = new THREE.Mesh(
  new THREE.RingGeometry(0.28, 0.305, 64),
  new THREE.MeshBasicMaterial({ color: new THREE.Color('#9fd2f5').multiplyScalar(1.8), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
);
scene.add(bubbleRing);

const snipCanvas = TX.makeCanvas(TX.SNIP_PX_W, TX.SNIP_PX_H);
const snipTex = TX.toTexture(snipCanvas.c);
const snipMat = new THREE.MeshBasicMaterial({ map: snipTex, transparent: true, depthWrite: false, opacity: 0 });
const snip = new THREE.Mesh(new THREE.PlaneGeometry(SNIP_W, SNIP_H), snipMat);
scene.add(snip);
const snipHalo = makeHalo(SNIP_W * 1.25, SNIP_H * 2.2, '#f2a65a');

/* ------------------------------------------------------------------ post-processing */

const composerTarget = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, composerTarget);
composer.setPixelRatio(1);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(16, 16), 0.75, 0.75, 0.8);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const finalPass = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    res: { value: new THREE.Vector2(1, 1) },
    mode: { value: 0 },
    calm: { value: 0.7 },
    bg: { value: new THREE.Vector3(0x0f / 255, 0x13 / 255, 0x18 / 255) },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 res; uniform float mode; uniform float calm; uniform vec3 bg;
    varying vec2 vUv;
    float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec2 q = vUv - 0.5; q.x *= res.x / res.y * 0.85;
      float v = smoothstep(1.0, 0.18, length(q));
      c *= mix(0.55, 1.0, v);
      float m = mode < 0.5
        ? 1.0 - smoothstep(0.24, 0.50, vUv.x)
        : smoothstep(0.66, 0.76, vUv.y) + (1.0 - smoothstep(0.24, 0.34, vUv.y));
      m = clamp(m, 0.0, 1.0) * calm;
      c = mix(c, mix(bg * 0.9, c, 0.28), m);
      vec2 fc = floor(gl_FragCoord.xy);
      float n = hash(fc) + hash(fc + 17.0) - 1.0;
      c += n * (1.7 / 255.0);
      gl_FragColor = vec4(c, 1.0);
    }`,
});
composer.addPass(finalPass);

/* ------------------------------------------------------------------ camera tracks */

const camAz = track([[0, -0.34], [0.12, -0.18], [0.22, 0.08], [0.32, 0.3], [0.44, 0.2], [0.54, -0.08], [0.62, -0.4], [0.7, -0.6], [0.78, -0.08], [0.88, 0.1], [1, 0.05]]);
const camEl = track([[0, 0.1], [0.12, 0.13], [0.22, 0.18], [0.32, 0.12], [0.44, 0.2], [0.56, 0.22], [0.66, 0.3], [0.72, 0.2], [0.78, 0.05], [0.9, 0.06], [1, 0.05]]);
const camW = track([[0, 3.0], [0.12, 3.2], [0.22, 3.4], [0.32, 4.6], [0.44, 5.2], [0.54, 4.8], [0.62, 4.6], [0.72, 4.6], [0.78, 5.0], [0.86, 5.4], [0.92, 5.0], [1, 4.9]]);
const camH = track([[0, 2.9], [0.12, 3.0], [0.22, 2.4], [0.32, 2.7], [0.44, 3.1], [0.54, 3.4], [0.62, 3.6], [0.72, 3.6], [0.78, 2.6], [0.88, 3.3], [1, 3.6]]);
const camTx = track([[0, 0.1], [0.5, 0.0], [0.62, 0.45], [0.78, 0.2], [1, 0.25]]);
const camTy = track([[0, 0.0], [0.62, 0.15], [0.78, 0.0], [0.9, -0.15], [1, -0.4]]);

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
const BLUE_C = new THREE.Color('#3b9ad9');
const ORANGE_C = new THREE.Color('#f2a65a');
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
    m.opacity = o;
    m.transparent = o < 0.999;
  }
}

function behind(m: THREE.Matrix4, dz: number, out: THREE.Mesh) {
  _m2.copy(m).multiply(_back.makeTranslation(0, 0, dz));
  _m2.decompose(out.position, out.quaternion, out.scale);
}

type Layout = { mobile: boolean; aspect: number; fracW: number; fracH: number; shiftX: number };

function layoutFor(w: number, h: number): Layout {
  const aspect = w / h;
  return aspect < 1
    ? { mobile: true, aspect, fracW: 0.9, fracH: 0.36, shiftX: 0 }
    : { mobile: false, aspect, fracW: 0.56, fracH: 0.68, shiftX: 0.17 };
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
  const c3 = ramp(p, 0.4, 0.53);
  const c2 = ramp(p, 0.52, 0.64);
  const pagesVisible = p < 0.655;
  for (const page of pages) {
    const P = page.pos(p);
    const i = page.idx;
    const bob = Math.sin(p * 38 + i * 1.7) * 0.025 * (1 - ramp(p, 0.15, 0.22) * 0.5);
    const pageM = composeEuler(new THREE.Matrix4(), P[0], P[1] + bob, P[2], P[3], P[4], P[5], P[6]);
    const heroOp = i === 0 ? 0.55 : 0.2;
    const hOp = (heroOp * (1 - ramp(p, 0.14, 0.3)) + 0.16 * ramp(p, 0.14, 0.26)) * (i === 0 ? 1 : lerp(0.4, 1, ramp(p, 0, 0.1))) * (1 - c1);
    page.haloMat.opacity = hOp;
    page.halo.visible = pagesVisible && hOp > 0.005;
    if (page.halo.visible) behind(pageM, -0.04, page.halo);
    const fade = i === 0 ? 1 : lerp(0.3, 1, ramp(p, 0.0, 0.11));
    const split = c1 > 0.002;
    page.full.visible = pagesVisible && !split;
    if (page.full.visible) {
      pageM.decompose(page.full.position, page.full.quaternion, page.full.scale);
      setOpacity(page.fullMats, fade);
    }
    for (const sl of page.slices) {
      const mesh = sl.mesh;
      mesh.visible = pagesVisible && split;
      if (!mesh.visible) {
        sl.halo.visible = false;
        continue;
      }
      const off = 1 - sl.j;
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
      const hv = 0.5 * c1 * (1 - ramp(c2, 0.35, 0.9));
      sl.haloMat.opacity = hv;
      sl.halo.visible = hv > 0.005;
      if (sl.halo.visible) {
        mesh.updateMatrix();
        behind(mesh.matrix, -0.03, sl.halo);
      }
      sl.mats[0].emissiveIntensity = (i === 0 ? 0.55 : 0.42) + 0.25 * c3;
      sl.mats[1].emissiveIntensity = 0.5 + 1.2 * c1;
      sl.labelMat.opacity = ramp(p, 0.385, 0.44) * (1 - ramp(p, 0.55, 0.6));
      sl.label.visible = sl.labelMat.opacity > 0.01;
    }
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
    _col.copy(BLUE_C).multiplyScalar((0.55 + seed * 0.5) * 1.15);
    if (lit > 0) _col.lerp(_tmpCol.copy(ORANGE_C).multiplyScalar(3.0), lit);
    pointMesh.setColorAt(i, _col);
  }
  pointMesh.instanceMatrix.needsUpdate = true;
  pointMesh.instanceColor!.needsUpdate = true;
  pointMesh.visible = p > 0.55 && p < 0.8;
  const nlOp = 0.2 * ramp(p, 0.6, 0.66) * (1 - outAll);
  (neighbourLines.material as THREE.LineBasicMaterial).opacity = nlOp;
  neighbourLines.visible = nlOp > 0.003;

  // ---- orb, beam, lit points
  const litWorld = LIT.map((id) => cloud.localToWorld(pointBase[id].clone()));
  const orbIn = ramp(p, 0.575, 0.625);
  const orbOut = ramp(p, 0.7, 0.74);
  const orbVis = orbIn * (1 - orbOut);
  orb.visible = orbVis > 0.01;
  orbRing.visible = beamCore.visible = beamHalo.visible = litLines.visible = orb.visible;
  if (orb.visible) {
    const rest = tmpA.copy(litWorld[0]).add(_v.set(1.7, -1.15, 1.5));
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
    for (let k = 1; k < 5; k++) {
      const to = tmpB.copy(litWorld[0]).lerp(litWorld[k], litAmount(p, k));
      arr.setXYZ((k - 1) * 2, litWorld[0].x, litWorld[0].y, litWorld[0].z);
      arr.setXYZ((k - 1) * 2 + 1, to.x, to.y, to.z);
    }
    arr.needsUpdate = true;
    (litLines.material as THREE.LineBasicMaterial).opacity = 0.85 * (1 - orbOut);
  }
  for (let k = 0; k < 5; k++) {
    const vis = litAmount(p, k) * (1 - ramp(p, 0.73, 0.775));
    litGlows[k].visible = vis > 0.01;
    litGlows[k].position.copy(litWorld[k]);
    litGlows[k].material.opacity = 0.9 * vis;
    litGlows[k].scale.setScalar(0.5 + 0.35 * vis);
    const tv = ramp(p, 0.668 + 0.009 * k, 0.69 + 0.009 * k) * (1 - ramp(p, 0.715, 0.74));
    tagSprites[k].visible = tv > 0.01;
    tagSprites[k].material.opacity = tv;
    tagSprites[k].position.copy(litWorld[k]).add(_v.set(0.85 + 0.12 * (k % 2), 0.62 - 0.36 * k, 0.1));
    const sc = lerp(0.8, 1, tv) * 2.1;
    tagSprites[k].scale.set(0.46 * sc, 0.193 * sc, 1);
  }

  // ---- browser (needed first: the bubble docks onto it)
  const bIn = ramp(p, 0.8, 0.93);
  const bOp = ramp(p, 0.8, 0.875);
  const bm = composeEuler(new THREE.Matrix4(), 0.3, 0.15 - 3.0 * (1 - bIn) + Math.sin(p * 21) * 0.03, -0.9, 0.0, -0.12, 0.0, lerp(0.92, 1, bIn));
  bm.decompose(browser.position, browser.quaternion, browser.scale);
  browser.visible = bOp > 0.01;
  browserMat.opacity = bOp;
  browser.updateMatrixWorld(true);
  browserHalo.mesh.visible = browser.visible;
  browserHalo.mat.opacity = 0.32 * bOp;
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
    panelMat.opacity = panelVis;
  }
  panel.position.lerpVectors(pPos, dockWorld, dock);
  panel.position.z += Math.sin(dock * Math.PI) * 0.45;
  _e.set(0, lerp(0.1, -0.12, dock), 0, 'YXZ');
  panel.quaternion.setFromEuler(_e);
  panel.scale.setScalar(lerp(lerp(0.94, 1, panelIn), 0.17, dock));
  if (panel.visible) {
    panelHalo.mesh.position.copy(panel.position).add(_v.set(0, 0, -0.08));
    panelHalo.mesh.quaternion.copy(panel.quaternion);
    panelHalo.mesh.scale.copy(panel.scale);
    panelHalo.mat.opacity = 0.35 * panelVis;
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
    bubbleGlow.material.opacity = 0.55 * bubVis;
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
    srcHalo.mat.opacity = 0.45 * fly * (1 - srcOut);
    behind(sm, -0.04, srcHalo.mesh);
    (srcHl.material as THREE.MeshBasicMaterial).opacity = (0.28 + 0.12 * Math.sin(p * 210)) * ramp(p, 0.815, 0.85) * (1 - srcOut);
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
    linkSpark.material.opacity = linkOn;
  }

  // ---- snippet bar
  const sIn = ramp(p, 0.94, 0.968);
  snip.visible = sIn > 0.01;
  snipHalo.mesh.visible = snip.visible;
  if (snip.visible) {
    TX.drawSnippet(snipCanvas.ctx, p);
    snipTex.needsUpdate = true;
    snipMat.opacity = sIn;
    snip.position.set(0.3, -1.92 - 0.25 * (1 - sIn), -0.35);
    _e.set(0, -0.12, 0, 'YXZ');
    snip.quaternion.setFromEuler(_e);
    snipHalo.mesh.position.copy(snip.position).add(_v.set(0, 0, -0.05));
    snipHalo.mesh.quaternion.copy(snip.quaternion);
    snipHalo.mat.opacity = 0.3 * sIn;
  }

  // ---- backdrop
  bgBlue.position.set(3.5 - 2.5 * p, 2.3, -8);
  bgBlue.material.opacity = 0.3 + 0.1 * ramp(p, 0.5, 0.7) - 0.08 * ramp(p, 0.88, 1);
  bgOrange.position.set(6.5 - 3.0 * p, -2.6 + 1.0 * p, -6.5);
  bgOrange.material.opacity = 0.1 + 0.1 * ramp(p, 0.85, 1) + 0.05 * (1 - ramp(p, 0, 0.2));
  dustGroup.position.y = p * 0.9;
  dustGroup.rotation.y = p * 0.2;
  floor.position.y = -3.0 - (lay.mobile ? 0.4 : 0);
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
  camera.aspect = w / h;
}

function placeCamera(p: number, lay: Layout) {
  const vh1 = 2 * Math.tan((camera.fov * Math.PI) / 360);
  const vw1 = vh1 * lay.aspect;
  const W = camW(p) * (lay.mobile ? 1.05 : 1);
  const H = camH(p);
  const r = Math.max(W / (lay.fracW * vw1), H / (lay.fracH * vh1));
  const az = camAz(p);
  const el = camEl(p);
  const tx = camTx(p);
  const ty = camTy(p);
  camera.position.set(tx + r * Math.sin(az) * Math.cos(el), ty + r * Math.sin(el), r * Math.cos(az) * Math.cos(el));
  camera.lookAt(tx, ty, 0);
  if (lay.shiftX !== 0) camera.setViewOffset(curW, curH, -lay.shiftX * curW, 0, curW, curH);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

(window as any).renderFrame = (progress: number, w: number, h: number) => {
  const p = clamp(progress);
  setSize(w, h);
  const lay = layoutFor(w, h);
  finalPass.uniforms.mode.value = lay.mobile ? 1 : 0;
  finalPass.uniforms.calm.value = lay.mobile ? 0.62 : 0.72;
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