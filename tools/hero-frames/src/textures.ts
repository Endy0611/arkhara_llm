// Procedural canvas textures. Only abstract bars, numbers and symbols: no natural-language words are ever drawn.
import * as THREE from 'three';
import { clamp, lin, mulberry32, ramp, easeOutBack } from './util';

export const BLUE = '#3b9ad9';
export const ORANGE = '#f2a65a';
export const BG = '#0f1318';

export function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, ctx: c.getContext('2d')! };
}

export function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function toTexture(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  return t;
}

/** soft radial glow, white -> transparent */
export function glowTexture() {
  const { c, ctx } = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.12, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.16)');
  g.addColorStop(0.65, 'rgba(255,255,255,0.04)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return toTexture(c, false);
}

/** soft rounded-rectangle halo, white on transparent */
export function haloTexture() {
  const { c, ctx } = makeCanvas(256, 256);
  ctx.shadowColor = 'rgba(255,255,255,1)';
  ctx.shadowBlur = 46;
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  rr(ctx, 70, 70, 116, 116, 14);
  ctx.fill();
  ctx.shadowBlur = 24;
  ctx.fill();
  return toTexture(c, false);
}

export function dotTexture() {
  const { c, ctx } = makeCanvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return toTexture(c, false);
}

/** subtle perspective grid for the floor */
export function gridTexture() {
  const { c, ctx } = makeCanvas(1024, 1024);
  ctx.clearRect(0, 0, 1024, 1024);
  ctx.strokeStyle = 'rgba(120,170,220,0.55)';
  ctx.lineWidth = 2;
  const n = 16;
  for (let i = 0; i <= n; i++) {
    const v = (i / n) * 1024;
    ctx.beginPath();
    ctx.moveTo(v, 0);
    ctx.lineTo(v, 1024);
    ctx.moveTo(0, v);
    ctx.lineTo(1024, v);
    ctx.stroke();
  }
  // radial alpha mask
  ctx.globalCompositeOperation = 'destination-in';
  const g = ctx.createRadialGradient(512, 512, 40, 512, 512, 512);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.5)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 1024);
  const t = toTexture(c, false);
  return t;
}

export const PAGE_W = 512;
export const PAGE_H = 724;

/** Page of abstract text bars. Three sections (thirds) so a page can split into three clean chunks. */
export function makePageTexture(idx: number, highlight = false) {
  const { c, ctx } = makeCanvas(PAGE_W, PAGE_H);
  const rnd = mulberry32(1000 + idx * 77);
  const g = ctx.createLinearGradient(0, 0, PAGE_W, PAGE_H);
  g.addColorStop(0, '#e3eaf2');
  g.addColorStop(1, '#c4cfdc');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  const x0 = 46;
  const x1 = PAGE_W - 46;
  const tw = x1 - x0;
  const secH = PAGE_H / 3;
  let hlY = 0;

  const lineBlock = (y: number, yMax: number, rows: number, record?: number[]) => {
    let r = 0;
    while (r < rows && y + 6 < yMax) {
      const last = r === rows - 1;
      const w = last ? tw * (0.35 + rnd() * 0.3) : tw * (0.8 + rnd() * 0.2);
      ctx.fillStyle = 'rgba(52,68,88,0.78)';
      rr(ctx, x0, y, w, 7, 3.5);
      ctx.fill();
      record?.push(y + 3.5);
      y += 22;
      r++;
    }
    return y;
  };

  // section 0: header + intro
  ctx.fillStyle = BLUE;
  rr(ctx, x0, 40, 32, 32, 9);
  ctx.fill();
  ctx.fillStyle = '#1d2c3f';
  rr(ctx, x0 + 46, 47, 150 + rnd() * 80, 16, 8);
  ctx.fill();
  ctx.fillStyle = ORANGE;
  ctx.beginPath();
  ctx.arc(x1 - 10, 56, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(40,58,80,0.25)';
  ctx.fillRect(x0, 92, tw, 2);
  let y = lineBlock(116, secH - 22, 3);
  y = lineBlock(y + 14, secH - 22, 4);

  // section 1: heading, optional figure, text
  const s1 = secH;
  ctx.fillStyle = '#22344a';
  rr(ctx, x0, s1 + 30, 120 + rnd() * 90, 14, 7);
  ctx.fill();
  const rows: number[] = [];
  let yy = s1 + 62;
  if (rnd() > 0.45) {
    const fg = ctx.createLinearGradient(x0, yy, x1, yy + 64);
    fg.addColorStop(0, '#3b9ad9');
    fg.addColorStop(1, '#1d3a5c');
    ctx.fillStyle = fg;
    rr(ctx, x0, yy, tw, 64, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(242,166,90,0.95)';
    ctx.beginPath();
    ctx.arc(x1 - 34, yy + 24, 12, 0, Math.PI * 2);
    ctx.fill();
    yy += 82;
  }
  yy = lineBlock(yy, 2 * secH - 20, 6, rows);
  if (rows.length >= 4) hlY = (rows[Math.min(rows.length, 4) - 2] + rows[Math.min(rows.length, 4) - 1]) / 2;
  if (highlight && rows.length >= 4) {
    const a = rows[Math.min(rows.length, 4) - 2];
    const b = rows[Math.min(rows.length, 4) - 1];
    ctx.fillStyle = 'rgba(242,166,90,0.5)';
    rr(ctx, x0 - 8, a - 12, tw + 16, b - a + 24, 8);
    ctx.fill();
    ctx.fillStyle = ORANGE;
    ctx.fillRect(x0 - 14, a - 12, 4, b - a + 24);
    ctx.fillStyle = 'rgba(52,68,88,0.9)';
    for (const ry of [a, b]) {
      rr(ctx, x0, ry - 3.5, tw * 0.9, 7, 3.5);
      ctx.fill();
    }
  }
  lineBlock(yy + 10, 2 * secH - 20, 2);

  // section 2: heading, text, footer number
  const s2 = 2 * secH;
  ctx.fillStyle = '#22344a';
  rr(ctx, x0, s2 + 30, 100 + rnd() * 100, 14, 7);
  ctx.fill();
  const y2 = lineBlock(s2 + 62, PAGE_H - 70, 5);
  lineBlock(y2 + 14, PAGE_H - 70, 3);
  ctx.fillStyle = 'rgba(40,58,80,0.25)';
  ctx.fillRect(x0, PAGE_H - 62, tw, 2);
  ctx.fillStyle = 'rgba(40,58,80,0.8)';
  ctx.font = '600 22px "Consolas","Courier New",monospace';
  ctx.textAlign = 'center';
  ctx.fillText(String(idx + 1), PAGE_W / 2, PAGE_H - 28);

  return { tex: toTexture(c), hlFrac: hlY / PAGE_H };
}

/** small pill label such as "p.3" or "#12" */
export function labelTexture(text: string, tint: string) {
  const { c, ctx } = makeCanvas(160, 64);
  ctx.fillStyle = 'rgba(14,22,32,0.88)';
  rr(ctx, 4, 4, 152, 56, 28);
  ctx.fill();
  ctx.strokeStyle = tint;
  ctx.lineWidth = 3;
  ctx.globalAlpha = 0.9;
  rr(ctx, 4, 4, 152, 56, 28);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#e9f1f9';
  ctx.font = '700 30px "Consolas","Courier New",monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 80, 34);
  return toTexture(c);
}

export function tagTexture(text: string) {
  const { c, ctx } = makeCanvas(200, 84);
  ctx.fillStyle = 'rgba(20,16,10,0.88)';
  rr(ctx, 4, 4, 192, 76, 38);
  ctx.fill();
  ctx.strokeStyle = ORANGE;
  ctx.lineWidth = 4;
  rr(ctx, 4, 4, 192, 76, 38);
  ctx.stroke();
  ctx.fillStyle = '#ffe3c2';
  ctx.font = '700 40px "Consolas","Courier New",monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 100, 44);
  return toTexture(c);
}

/* ------------------------------------------------------------------ chat panel */

export const PANEL_PX_W = 1360;
export const PANEL_PX_H = 920;

let wordLines: number[][] | null = null;
function getWordLines() {
  if (wordLines) return wordLines;
  const rnd = mulberry32(4242);
  const maxX = 1140;
  const lens = [1, 0.97, 1, 0.99, 0.95, 1, 0.42];
  wordLines = lens.map((frac) => {
    const words: number[] = [];
    let x = 0;
    const limit = maxX * frac;
    while (true) {
      const w = 46 + Math.floor(rnd() * 110);
      if (x + w > limit) break;
      words.push(w);
      x += w + 18;
    }
    return words;
  });
  return wordLines;
}

export const panelChips = { c1: { x: 0, y: 0 }, c2: { x: 0, y: 0 }, c1T: 0, c2T: 0 };

function avatar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, spark: boolean) {
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 2, x, y, r);
  g.addColorStop(0, spark ? '#7cc0ee' : '#ffc88d');
  g.addColorStop(1, spark ? '#2f7fb8' : '#e8873c');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  if (spark) {
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    const s = r * 0.55;
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.quadraticCurveTo(x, y, x + s, y);
    ctx.quadraticCurveTo(x, y, x, y + s);
    ctx.quadraticCurveTo(x, y, x - s, y);
    ctx.quadraticCurveTo(x, y, x, y - s);
    ctx.fill();
  }
}

export function drawPanel(ctx: CanvasRenderingContext2D, p: number) {
  const W = PANEL_PX_W;
  const H = PANEL_PX_H;
  ctx.clearRect(0, 0, W, H);
  // glass body
  const body = ctx.createLinearGradient(0, 0, W, H);
  body.addColorStop(0, 'rgba(44,64,90,0.95)');
  body.addColorStop(1, 'rgba(22,32,46,0.96)');
  ctx.fillStyle = body;
  rr(ctx, 8, 8, W - 16, H - 16, 48);
  ctx.fill();
  // sheen
  ctx.save();
  rr(ctx, 8, 8, W - 16, H - 16, 48);
  ctx.clip();
  const sheen = ctx.createLinearGradient(0, 0, W * 0.8, H * 0.6);
  sheen.addColorStop(0, 'rgba(160,210,255,0.14)');
  sheen.addColorStop(0.5, 'rgba(160,210,255,0.02)');
  sheen.addColorStop(1, 'rgba(160,210,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  // border
  const bd = ctx.createLinearGradient(0, 0, W, H);
  bd.addColorStop(0, 'rgba(120,190,245,0.75)');
  bd.addColorStop(0.6, 'rgba(120,190,245,0.25)');
  bd.addColorStop(1, 'rgba(242,166,90,0.6)');
  ctx.strokeStyle = bd;
  ctx.lineWidth = 3;
  rr(ctx, 8, 8, W - 16, H - 16, 48);
  ctx.stroke();

  // header
  avatar(ctx, 96, 74, 32, true);
  ctx.fillStyle = 'rgba(235,243,252,0.6)';
  rr(ctx, 148, 50, 200, 20, 10);
  ctx.fill();
  ctx.fillStyle = 'rgba(235,243,252,0.25)';
  rr(ctx, 148, 80, 120, 14, 7);
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i === 0 ? ORANGE : 'rgba(235,243,252,0.28)';
    ctx.beginPath();
    ctx.arc(W - 92 + i * 30, 74, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(40, 132, W - 80, 2);

  // user bubble
  const u = ramp(p, 0.712, 0.738);
  if (u > 0.01) {
    ctx.save();
    ctx.globalAlpha = u;
    const ux = W - 480 + (1 - u) * 40;
    const ug = ctx.createLinearGradient(ux, 0, ux + 420, 0);
    ug.addColorStop(0, '#f6b878');
    ug.addColorStop(1, '#e48a3c');
    ctx.fillStyle = ug;
    rr(ctx, ux, 168, 420, 96, 34);
    ctx.fill();
    ctx.fillStyle = 'rgba(45,25,8,0.75)';
    rr(ctx, ux + 34, 192, 300, 14, 7);
    ctx.fill();
    rr(ctx, ux + 34, 222, 190, 14, 7);
    ctx.fill();
    ctx.restore();
  }

  // assistant
  const a = lin(p, 0.745, 0.865);
  const assistantIn = ramp(p, 0.735, 0.755);
  if (assistantIn > 0.01) {
    ctx.save();
    ctx.globalAlpha = assistantIn;
    avatar(ctx, 96, 340, 28, true);
    ctx.restore();
    const lines = getWordLines();
    const total = lines.reduce((s, l) => s + l.length, 0);
    const shown = a * total;
    let counted = 0;
    const lx = 160;
    for (let li = 0; li < lines.length; li++) {
      const ly = 318 + li * 54;
      let x = lx;
      for (let wi = 0; wi < lines[li].length; wi++) {
        const k = counted + wi;
        const f = clamp(shown - k);
        if (f <= 0) break;
        const w = lines[li][wi] * (f < 1 ? f : 1);
        ctx.fillStyle = 'rgba(232,240,250,0.82)';
        rr(ctx, x, ly, w, 20, 10);
        ctx.fill();
        x += lines[li][wi] + 18;
        // citation chips at end of lines 1 and 3
        if (wi === lines[li].length - 1 && f >= 1 && (li === 1 || li === 3)) {
          const idx = li === 1 ? 1 : 2;
          const t = clamp((shown - (k + 1)) / 0.9);
          const pop = easeOutBack(t);
          const cw = 76 * pop;
          const ch = 36 * pop;
          const cx = x + 4;
          const cy = ly + 10 - ch / 2;
          ctx.fillStyle = 'rgba(59,154,217,0.28)';
          rr(ctx, cx, cy, cw, ch, ch / 2);
          ctx.fill();
          ctx.strokeStyle = BLUE;
          ctx.lineWidth = 2.5;
          rr(ctx, cx, cy, cw, ch, ch / 2);
          ctx.stroke();
          if (pop > 0.6) {
            ctx.fillStyle = '#cfe8fb';
            ctx.font = '700 24px "Consolas","Courier New",monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`[${idx}]`, cx + cw / 2, cy + ch / 2 + 1);
          }
          if (idx === 1) {
            panelChips.c1.x = cx + cw / 2;
            panelChips.c1.y = ly + 10;
            panelChips.c1T = t;
          } else {
            panelChips.c2.x = cx + cw / 2;
            panelChips.c2.y = ly + 10;
            panelChips.c2T = t;
          }
        }
      }
      counted += lines[li].length;
    }
    if (a < 1 && a > 0) {
      // streaming caret at the end of the revealed text
      let c = 0;
      for (let li = 0; li < lines.length; li++) {
        if (shown < c + lines[li].length) {
          let x = lx;
          const inLine = Math.floor(shown - c);
          for (let wi = 0; wi < inLine; wi++) x += lines[li][wi] + 18;
          x += lines[li][inLine] * (shown - c - inLine);
          ctx.fillStyle = ORANGE;
          ctx.globalAlpha = 0.75 + 0.25 * Math.sin(p * 900);
          rr(ctx, x + 8, 314 + li * 54, 10, 28, 4);
          ctx.fill();
          ctx.globalAlpha = 1;
          break;
        }
        c += lines[li].length;
      }
    }
  }
  panelChips.c1T = panelChips.c1T;

  // input bar
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  rr(ctx, 56, H - 150, W - 112, 78, 39);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  rr(ctx, 56, H - 150, W - 112, 78, 39);
  ctx.stroke();
  ctx.fillStyle = 'rgba(235,243,252,0.2)';
  rr(ctx, 100, H - 121, 220, 18, 9);
  ctx.fill();
  ctx.fillStyle = ORANGE;
  ctx.beginPath();
  ctx.arc(W - 118, H - 111, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2a1706';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(W - 118, H - 100);
  ctx.lineTo(W - 118, H - 124);
  ctx.moveTo(W - 129, H - 113);
  ctx.lineTo(W - 118, H - 124);
  ctx.lineTo(W - 107, H - 113);
  ctx.stroke();
}

/* ------------------------------------------------------------------ browser mock-up */

export const BROWSER_PX_W = 1472;
export const BROWSER_PX_H = 928;

export function makeBrowserTexture() {
  const W = BROWSER_PX_W;
  const H = BROWSER_PX_H;
  const { c, ctx } = makeCanvas(W, H);
  const rnd = mulberry32(777);
  // window
  const body = ctx.createLinearGradient(0, 0, 0, H);
  body.addColorStop(0, '#2b394a');
  body.addColorStop(1, '#1d2837');
  ctx.fillStyle = body;
  rr(ctx, 6, 6, W - 12, H - 12, 36);
  ctx.fill();
  // top bar
  ctx.save();
  rr(ctx, 6, 6, W - 12, H - 12, 36);
  ctx.clip();
  ctx.fillStyle = '#2a3646';
  ctx.fillRect(0, 0, W, 92);
  ctx.restore();
  const dots = [ORANGE, BLUE, '#6d7c8f'];
  dots.forEach((d, i) => {
    ctx.fillStyle = d;
    ctx.beginPath();
    ctx.arc(62 + i * 40, 49, 11, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillStyle = '#121921';
  rr(ctx, 210, 24, W - 420, 50, 25);
  ctx.fill();
  ctx.fillStyle = BLUE;
  ctx.beginPath();
  ctx.arc(250, 49, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(220,232,246,0.35)';
  rr(ctx, 280, 42, 260, 14, 7);
  ctx.fill();
  // nav
  ctx.fillStyle = BLUE;
  rr(ctx, 70, 134, 48, 48, 14);
  ctx.fill();
  ctx.fillStyle = 'rgba(220,232,246,0.5)';
  rr(ctx, 134, 150, 120, 16, 8);
  ctx.fill();
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = 'rgba(220,232,246,0.28)';
    rr(ctx, 700 + i * 130, 150, 90, 14, 7);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(59,154,217,0.9)';
  rr(ctx, W - 230, 136, 160, 44, 22);
  ctx.fill();
  // hero block
  ctx.fillStyle = 'rgba(236,244,252,0.92)';
  rr(ctx, 70, 270, 560, 44, 22);
  ctx.fill();
  rr(ctx, 70, 336, 430, 44, 22);
  ctx.fill();
  ctx.fillStyle = 'rgba(220,232,246,0.3)';
  for (let i = 0; i < 3; i++) {
    rr(ctx, 70, 424 + i * 30, 520 - i * 70, 14, 7);
    ctx.fill();
  }
  ctx.fillStyle = ORANGE;
  rr(ctx, 70, 540, 200, 60, 30);
  ctx.fill();
  ctx.fillStyle = 'rgba(220,232,246,0.18)';
  rr(ctx, 292, 540, 200, 60, 30);
  ctx.fill();
  // illustration
  const il = ctx.createLinearGradient(780, 250, W - 70, 620);
  il.addColorStop(0, '#26527c');
  il.addColorStop(1, '#14283e');
  ctx.fillStyle = il;
  rr(ctx, 780, 250, W - 850, 370, 30);
  ctx.fill();
  ctx.fillStyle = 'rgba(242,166,90,0.85)';
  ctx.beginPath();
  ctx.arc(1010, 400, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(59,154,217,0.7)';
  rr(ctx, 1100, 470, 230, 24, 12);
  ctx.fill();
  ctx.fillStyle = 'rgba(220,232,246,0.3)';
  rr(ctx, 1100, 520, 160, 18, 9);
  ctx.fill();
  // cards
  for (let i = 0; i < 3; i++) {
    const cx = 70 + i * 450;
    ctx.fillStyle = '#26323f';
    rr(ctx, cx, 676, 420, 190, 26);
    ctx.fill();
    ctx.fillStyle = i === 1 ? ORANGE : BLUE;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(cx + 54, 730, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(220,232,246,0.55)';
    rr(ctx, cx + 36, 776, 200 + rnd() * 100, 16, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(220,232,246,0.25)';
    rr(ctx, cx + 36, 810, 310, 12, 6);
    ctx.fill();
  }
  // border
  const bd = ctx.createLinearGradient(0, 0, W, H);
  bd.addColorStop(0, 'rgba(140,200,250,0.7)');
  bd.addColorStop(0.5, 'rgba(140,200,250,0.2)');
  bd.addColorStop(1, 'rgba(242,166,90,0.5)');
  ctx.strokeStyle = bd;
  ctx.lineWidth = 3;
  rr(ctx, 6, 6, W - 12, H - 12, 36);
  ctx.stroke();
  return toTexture(c);
}

export function makeBubbleTexture() {
  const { c, ctx } = makeCanvas(256, 256);
  const g = ctx.createLinearGradient(30, 20, 226, 236);
  g.addColorStop(0, '#6fb8ec');
  g.addColorStop(1, '#2a74ad');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(128, 128, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(128, 128, 116, 0, Math.PI * 2);
  ctx.stroke();
  // speech glyph
  ctx.fillStyle = 'rgba(255,255,255,0.97)';
  rr(ctx, 64, 74, 128, 86, 30);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(88, 150);
  ctx.lineTo(84, 188);
  ctx.lineTo(122, 158);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2a74ad';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(94 + i * 34, 117, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  // notification dot
  ctx.fillStyle = ORANGE;
  ctx.beginPath();
  ctx.arc(196, 62, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1a232e';
  ctx.lineWidth = 6;
  ctx.stroke();
  return toTexture(c);
}

/* ------------------------------------------------------------------ one-line snippet bar */

export const SNIP_PX_W = 1344;
export const SNIP_PX_H = 168;

const SNIP_TOKENS: [number, string][] = [
  [64, BLUE],
  [26, '#6d7c8f'],
  [190, ORANGE],
  [26, '#6d7c8f'],
  [120, '#cfe0f1'],
  [34, '#6d7c8f'],
  [270, '#cfe0f1'],
  [34, '#6d7c8f'],
  [110, BLUE],
  [26, '#6d7c8f'],
];

export function drawSnippet(ctx: CanvasRenderingContext2D, p: number) {
  const W = SNIP_PX_W;
  const H = SNIP_PX_H;
  ctx.clearRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, 'rgba(20,28,40,0.96)');
  g.addColorStop(1, 'rgba(14,20,30,0.96)');
  ctx.fillStyle = g;
  rr(ctx, 6, 6, W - 12, H - 12, 40);
  ctx.fill();
  const bd = ctx.createLinearGradient(0, 0, W, 0);
  bd.addColorStop(0, 'rgba(59,154,217,0.9)');
  bd.addColorStop(1, 'rgba(242,166,90,0.8)');
  ctx.strokeStyle = bd;
  ctx.lineWidth = 3;
  rr(ctx, 6, 6, W - 12, H - 12, 40);
  ctx.stroke();
  // </> chip
  ctx.fillStyle = 'rgba(59,154,217,0.22)';
  rr(ctx, 30, 30, 132, 108, 28);
  ctx.fill();
  ctx.strokeStyle = '#8cc8f2';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(78, 66);
  ctx.lineTo(54, 84);
  ctx.lineTo(78, 102);
  ctx.moveTo(114, 66);
  ctx.lineTo(138, 84);
  ctx.lineTo(114, 102);
  ctx.moveTo(106, 58);
  ctx.lineTo(86, 110);
  ctx.stroke();
  // token bars, revealed left to right
  const rv = lin(p, 0.955, 0.992);
  let totalW = 0;
  for (const [w] of SNIP_TOKENS) totalW += w + 14;
  const reveal = rv * totalW;
  let x = 196;
  let acc = 0;
  for (const [w, col] of SNIP_TOKENS) {
    const f = clamp((reveal - acc) / w);
    if (f > 0) {
      ctx.fillStyle = col;
      rr(ctx, x, 70, w * f, 24, 12);
      ctx.fill();
    }
    x += w + 14;
    acc += w + 14;
  }
  // copy icon
  const ci = ramp(p, 0.975, 0.995);
  ctx.globalAlpha = 0.25 + 0.75 * ci;
  ctx.strokeStyle = '#cfe0f1';
  ctx.lineWidth = 6;
  rr(ctx, W - 118, 56, 44, 52, 9);
  ctx.stroke();
  rr(ctx, W - 98, 44, 44, 52, 9);
  ctx.fillStyle = 'rgba(20,28,40,0.96)';
  ctx.fill();
  ctx.stroke();
  ctx.globalAlpha = 1;
}