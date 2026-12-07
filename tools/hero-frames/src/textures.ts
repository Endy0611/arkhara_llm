// Procedural canvas textures. Only abstract bars, numbers and symbols: no natural-language words are ever drawn.
import * as THREE from 'three';
import { clamp, lin, mulberry32, ramp, easeOutBack } from './util';

// "Frosted glass in a misty sky" palette.
export const BLUE = '#3B82F6';
export const ROYAL = '#1F5FE0';
export const ORANGE = '#F2A65A'; // only the highlighted passage and the citation link
export const GREEN = '#34C759'; // tiny "active" dots only
export const NAVY = '#0B2545';
export const SKY_TOP = '#D6E6F0';
export const SKY_BOT = '#9DB9CE';
export const ink = (a: number) => `rgba(11,37,69,${a})`;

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

/**
 * Sky backdrop: vertical gradient, a few large blurred light blobs (bokeh) and haze thickening toward the bottom.
 * `blurred` returns a heavily pre-blurred copy that the glass shader samples as its "backdrop" (fake transmission).
 */
export function backgroundTexture(blurred = false) {
  const S = 1024;
  const { c, ctx } = makeCanvas(S, S);
  const g = ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, SKY_TOP);
  g.addColorStop(0.55, '#BCD2E1');
  g.addColorStop(1, SKY_BOT);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const rnd = mulberry32(9090);
  const blobs: [number, number, number, number][] = [
    [0.18, 0.12, 0.34, 0.55],
    [0.78, 0.2, 0.3, 0.45],
    [0.6, 0.55, 0.22, 0.28],
    [0.95, 0.62, 0.26, 0.3],
    [0.32, 0.7, 0.24, 0.22],
  ];
  for (const [bx, by, br, ba] of blobs) {
    const x = bx * S + (rnd() - 0.5) * 30;
    const y = by * S + (rnd() - 0.5) * 30;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, br * S);
    rg.addColorStop(0, `rgba(255,255,255,${ba})`);
    rg.addColorStop(0.5, `rgba(255,255,255,${ba * 0.35})`);
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, S, S);
  }
  const hz = ctx.createLinearGradient(0, S * 0.55, 0, S);
  hz.addColorStop(0, 'rgba(226,236,244,0)');
  hz.addColorStop(1, 'rgba(226,236,244,0.42)');
  ctx.fillStyle = hz;
  ctx.fillRect(0, 0, S, S);
  if (!blurred) return toTexture(c);
  const b = makeCanvas(256, 256);
  b.ctx.filter = 'blur(10px)';
  b.ctx.drawImage(c, -16, -16, 288, 288);
  const t = toTexture(b.c);
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
}

/** pre-blurred frosted card sprite (fake depth of field for far / near decorative cards) */
export function blurCardTexture(blurPx: number) {
  const W = 256;
  const H = 340;
  const src = makeCanvas(W, H);
  const x = src.ctx;
  x.fillStyle = 'rgba(255,255,255,0.82)';
  rr(x, 40, 40, W - 80, H - 80, 14);
  x.fill();
  x.strokeStyle = 'rgba(255,255,255,1)';
  x.lineWidth = 3;
  x.stroke();
  x.fillStyle = 'rgba(31,95,224,0.55)';
  rr(x, 62, 64, 22, 22, 6);
  x.fill();
  for (let i = 0; i < 9; i++) {
    x.fillStyle = ink(i % 4 === 0 ? 0.32 : 0.18);
    rr(x, 62, 104 + i * 18, (W - 124) * (i % 4 === 3 ? 0.55 : 0.92), 6, 3);
    x.fill();
  }
  const out = makeCanvas(W, H);
  out.ctx.filter = `blur(${blurPx}px)`;
  out.ctx.drawImage(src.c, 0, 0);
  return toTexture(out.c);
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

/**
 * Ink layer of a glass page (transparent background; the glass shader supplies the frosted body and rim).
 * Three sections (thirds) so a page can split into three clean chunks.
 */
export function makePageTexture(idx: number, highlight = false) {
  const { c, ctx } = makeCanvas(PAGE_W, PAGE_H);
  const rnd = mulberry32(1000 + idx * 77);
  ctx.clearRect(0, 0, PAGE_W, PAGE_H);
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
      ctx.fillStyle = ink(0.34 + rnd() * 0.16);
      rr(ctx, x0, y, w, 7, 3.5);
      ctx.fill();
      record?.push(y + 3.5);
      y += 22;
      r++;
    }
    return y;
  };

  // section 0: header + intro
  const hg = ctx.createLinearGradient(x0, 40, x0 + 32, 72);
  hg.addColorStop(0, BLUE);
  hg.addColorStop(1, ROYAL);
  ctx.fillStyle = hg;
  rr(ctx, x0, 40, 32, 32, 9);
  ctx.fill();
  ctx.fillStyle = ink(0.78);
  rr(ctx, x0 + 46, 47, 150 + rnd() * 80, 16, 8);
  ctx.fill();
  ctx.fillStyle = GREEN;
  ctx.beginPath();
  ctx.arc(x1 - 8, 56, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = ink(0.1);
  ctx.fillRect(x0, 92, tw, 2);
  let y = lineBlock(116, secH - 22, 3);
  y = lineBlock(y + 14, secH - 22, 4);

  // section 1: heading, optional figure, text
  const s1 = secH;
  ctx.fillStyle = ink(0.7);
  rr(ctx, x0, s1 + 30, 120 + rnd() * 90, 14, 7);
  ctx.fill();
  const rows: number[] = [];
  let yy = s1 + 62;
  if (rnd() > 0.45) {
    const fg = ctx.createLinearGradient(x0, yy, x1, yy + 64);
    fg.addColorStop(0, 'rgba(59,130,246,0.55)');
    fg.addColorStop(1, 'rgba(31,95,224,0.18)');
    ctx.fillStyle = fg;
    rr(ctx, x0, yy, tw, 64, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(x1 - 34, yy + 24, 11, 0, Math.PI * 2);
    ctx.fill();
    yy += 82;
  }
  yy = lineBlock(yy, 2 * secH - 20, 6, rows);
  if (rows.length >= 4) hlY = (rows[Math.min(rows.length, 4) - 2] + rows[Math.min(rows.length, 4) - 1]) / 2;
  if (highlight && rows.length >= 4) {
    const a = rows[Math.min(rows.length, 4) - 2];
    const b = rows[Math.min(rows.length, 4) - 1];
    ctx.clearRect(x0 - 16, a - 13, tw + 32, b - a + 26);
    ctx.fillStyle = 'rgba(242,166,90,0.32)';
    rr(ctx, x0 - 8, a - 12, tw + 16, b - a + 24, 8);
    ctx.fill();
    ctx.fillStyle = ORANGE;
    rr(ctx, x0 - 14, a - 12, 4, b - a + 24, 2);
    ctx.fill();
    ctx.fillStyle = ink(0.72);
    for (const ry of [a, b]) {
      rr(ctx, x0, ry - 3.5, tw * 0.9, 7, 3.5);
      ctx.fill();
    }
  }
  lineBlock(yy + 10, 2 * secH - 20, 2);

  // section 2: heading, text, footer number
  const s2 = 2 * secH;
  ctx.fillStyle = ink(0.7);
  rr(ctx, x0, s2 + 30, 100 + rnd() * 100, 14, 7);
  ctx.fill();
  const y2 = lineBlock(s2 + 62, PAGE_H - 70, 5);
  lineBlock(y2 + 14, PAGE_H - 70, 3);
  ctx.fillStyle = ink(0.1);
  ctx.fillRect(x0, PAGE_H - 62, tw, 2);
  ctx.fillStyle = ink(0.55);
  ctx.font = '600 22px "Consolas","Courier New",monospace';
  ctx.textAlign = 'center';
  ctx.fillText(String(idx + 1), PAGE_W / 2, PAGE_H - 28);

  return { tex: toTexture(c), hlFrac: hlY / PAGE_H };
}

/** tiny page glyph (replaces the letter "p" so no words are drawn) */
function pageGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, col: string) {
  const w = h * 0.76;
  ctx.strokeStyle = col;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w * 0.65, y);
  ctx.lineTo(x + w, y + h * 0.28);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = col;
  for (let i = 0; i < 3; i++) ctx.fillRect(x + w * 0.2, y + h * (0.42 + i * 0.17), w * (i === 2 ? 0.38 : 0.6), 2.5);
}

/** small frosted chip: "p.3" becomes [page glyph]3, "#12" stays a symbol + number */
export function labelTexture(text: string, tint: string) {
  const { c, ctx } = makeCanvas(160, 64);
  ctx.fillStyle = 'rgba(255,255,255,0.94)';
  rr(ctx, 4, 4, 152, 56, 28);
  ctx.fill();
  ctx.strokeStyle = tint;
  ctx.lineWidth = 3;
  rr(ctx, 5, 5, 150, 54, 27);
  ctx.stroke();
  ctx.font = '700 30px "Consolas","Courier New",monospace';
  ctx.textBaseline = 'middle';
  if (text.startsWith('p.')) {
    pageGlyph(ctx, 40, 18, 28, ROYAL);
    ctx.fillStyle = NAVY;
    ctx.textAlign = 'left';
    ctx.fillText(text.slice(2), 76, 34);
  } else {
    ctx.fillStyle = ROYAL;
    ctx.textAlign = 'left';
    ctx.fillText('#', 34, 34);
    ctx.fillStyle = NAVY;
    ctx.fillText(text.slice(1), 58, 34);
  }
  return toTexture(c);
}

/** small distance tag at the end of a leader line (raw cosine distance, a plain number) */
export function tagTexture(text: string) {
  const { c, ctx } = makeCanvas(200, 84);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  rr(ctx, 4, 4, 192, 76, 38);
  ctx.fill();
  ctx.strokeStyle = ROYAL;
  ctx.lineWidth = 3;
  rr(ctx, 5, 5, 190, 74, 37);
  ctx.stroke();
  ctx.fillStyle = ROYAL;
  ctx.beginPath();
  ctx.arc(40, 42, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = NAVY;
  ctx.font = '700 38px "Consolas","Courier New",monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 116, 44);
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
  g.addColorStop(0, spark ? '#6FA3FA' : '#DCE6F2');
  g.addColorStop(1, spark ? ROYAL : '#A9BCD0');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  if (spark) {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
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

/** Ink layer of the glass chat panel (the glass shader draws the frosted body). */
export function drawPanel(ctx: CanvasRenderingContext2D, p: number) {
  const W = PANEL_PX_W;
  const H = PANEL_PX_H;
  ctx.clearRect(0, 0, W, H);

  // header
  avatar(ctx, 96, 74, 32, true);
  ctx.fillStyle = GREEN;
  ctx.beginPath();
  ctx.arc(120, 98, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = ink(0.72);
  rr(ctx, 148, 50, 200, 20, 10);
  ctx.fill();
  ctx.fillStyle = ink(0.28);
  rr(ctx, 148, 80, 120, 14, 7);
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = ink(0.2);
    ctx.beginPath();
    ctx.arc(W - 92 + i * 30, 74, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = ink(0.08);
  ctx.fillRect(40, 132, W - 80, 2);

  // user bubble (royal blue)
  const u = ramp(p, 0.712, 0.738);
  if (u > 0.01) {
    ctx.save();
    ctx.globalAlpha = u;
    const ux = W - 480 + (1 - u) * 40;
    const ug = ctx.createLinearGradient(ux, 168, ux + 420, 264);
    ug.addColorStop(0, BLUE);
    ug.addColorStop(1, ROYAL);
    ctx.fillStyle = ug;
    rr(ctx, ux, 168, 420, 96, 34);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    rr(ctx, ux + 34, 192, 300, 14, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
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
        ctx.fillStyle = ink(li === 0 ? 0.66 : 0.46 + ((k * 7) % 5) * 0.03);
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
          ctx.fillStyle = 'rgba(59,130,246,0.16)';
          rr(ctx, cx, cy, cw, ch, ch / 2);
          ctx.fill();
          ctx.strokeStyle = ROYAL;
          ctx.lineWidth = 2.5;
          rr(ctx, cx, cy, cw, ch, ch / 2);
          ctx.stroke();
          if (pop > 0.6) {
            ctx.fillStyle = ROYAL;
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
          ctx.fillStyle = ROYAL;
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

  // input bar
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  rr(ctx, 56, H - 150, W - 112, 78, 39);
  ctx.fill();
  ctx.strokeStyle = ink(0.12);
  ctx.lineWidth = 2;
  rr(ctx, 56, H - 150, W - 112, 78, 39);
  ctx.stroke();
  ctx.fillStyle = ink(0.18);
  rr(ctx, 100, H - 121, 220, 18, 9);
  ctx.fill();
  ctx.fillStyle = ROYAL;
  ctx.beginPath();
  ctx.arc(W - 118, H - 111, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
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

/** Ink layer of the glass website mock-up (abstract, no words). */
export function makeBrowserTexture() {
  const W = BROWSER_PX_W;
  const H = BROWSER_PX_H;
  const { c, ctx } = makeCanvas(W, H);
  const rnd = mulberry32(777);
  ctx.clearRect(0, 0, W, H);
  // top bar
  ctx.save();
  rr(ctx, 6, 6, W - 12, H - 12, 36);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fillRect(0, 0, W, 92);
  ctx.fillStyle = ink(0.07);
  ctx.fillRect(0, 92, W, 2);
  ctx.restore();
  const dots = [ink(0.2), ink(0.2), GREEN];
  dots.forEach((d, i) => {
    ctx.fillStyle = d;
    ctx.beginPath();
    ctx.arc(62 + i * 40, 49, i === 2 ? 8 : 10, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  rr(ctx, 210, 24, W - 420, 50, 25);
  ctx.fill();
  ctx.fillStyle = BLUE;
  ctx.beginPath();
  ctx.arc(250, 49, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = ink(0.22);
  rr(ctx, 280, 42, 260, 14, 7);
  ctx.fill();
  // nav
  const lg = ctx.createLinearGradient(70, 134, 118, 182);
  lg.addColorStop(0, BLUE);
  lg.addColorStop(1, ROYAL);
  ctx.fillStyle = lg;
  rr(ctx, 70, 134, 48, 48, 14);
  ctx.fill();
  ctx.fillStyle = ink(0.7);
  rr(ctx, 134, 150, 120, 16, 8);
  ctx.fill();
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = ink(0.28);
    rr(ctx, 700 + i * 130, 150, 90, 14, 7);
    ctx.fill();
  }
  ctx.fillStyle = ROYAL;
  rr(ctx, W - 230, 136, 160, 44, 22);
  ctx.fill();
  // hero block
  ctx.fillStyle = ink(0.82);
  rr(ctx, 70, 270, 560, 44, 22);
  ctx.fill();
  ctx.fillStyle = ink(0.62);
  rr(ctx, 70, 336, 430, 44, 22);
  ctx.fill();
  ctx.fillStyle = ink(0.24);
  for (let i = 0; i < 3; i++) {
    rr(ctx, 70, 424 + i * 30, 520 - i * 70, 14, 7);
    ctx.fill();
  }
  ctx.fillStyle = ROYAL;
  rr(ctx, 70, 540, 200, 60, 30);
  ctx.fill();
  ctx.strokeStyle = ink(0.22);
  ctx.lineWidth = 3;
  rr(ctx, 292, 540, 200, 60, 30);
  ctx.stroke();
  // illustration
  const il = ctx.createLinearGradient(780, 250, W - 70, 620);
  il.addColorStop(0, 'rgba(59,130,246,0.32)');
  il.addColorStop(1, 'rgba(31,95,224,0.1)');
  ctx.fillStyle = il;
  rr(ctx, 780, 250, W - 850, 370, 30);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(1010, 400, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(31,95,224,0.65)';
  rr(ctx, 1100, 470, 230, 24, 12);
  ctx.fill();
  ctx.fillStyle = ink(0.22);
  rr(ctx, 1100, 520, 160, 18, 9);
  ctx.fill();
  // cards
  for (let i = 0; i < 3; i++) {
    const cx = 70 + i * 450;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    rr(ctx, cx, 676, 420, 190, 26);
    ctx.fill();
    ctx.strokeStyle = ink(0.08);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = i === 1 ? ROYAL : 'rgba(59,130,246,0.55)';
    ctx.beginPath();
    ctx.arc(cx + 54, 730, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ink(0.55);
    rr(ctx, cx + 36, 776, 200 + rnd() * 100, 16, 8);
    ctx.fill();
    ctx.fillStyle = ink(0.22);
    rr(ctx, cx + 36, 810, 310, 12, 6);
    ctx.fill();
  }
  return toTexture(c);
}

export function makeBubbleTexture() {
  const { c, ctx } = makeCanvas(256, 256);
  const g = ctx.createLinearGradient(30, 20, 226, 236);
  g.addColorStop(0, '#5C9BFA');
  g.addColorStop(1, ROYAL);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(128, 128, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(128, 128, 115, 0, Math.PI * 2);
  ctx.stroke();
  // speech glyph
  ctx.fillStyle = 'rgba(255,255,255,0.98)';
  rr(ctx, 64, 74, 128, 86, 30);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(88, 150);
  ctx.lineTo(84, 188);
  ctx.lineTo(122, 158);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = ROYAL;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(94 + i * 34, 117, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  // active dot
  ctx.fillStyle = GREEN;
  ctx.beginPath();
  ctx.arc(200, 58, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 6;
  ctx.stroke();
  return toTexture(c);
}

/* ------------------------------------------------------------------ one-line snippet bar */

export const SNIP_PX_W = 1344;
export const SNIP_PX_H = 168;

const SNIP_TOKENS: [number, string][] = [
  [64, ROYAL],
  [26, ink(0.3)],
  [190, BLUE],
  [26, ink(0.3)],
  [120, ink(0.7)],
  [34, ink(0.3)],
  [270, ink(0.55)],
  [34, ink(0.3)],
  [110, ROYAL],
  [26, ink(0.3)],
];

/** Ink layer of the glass snippet bar: "</>" chip, token bars, copy icon, success tick. */
export function drawSnippet(ctx: CanvasRenderingContext2D, p: number) {
  const W = SNIP_PX_W;
  const H = SNIP_PX_H;
  ctx.clearRect(0, 0, W, H);
  // </> chip
  ctx.fillStyle = 'rgba(59,130,246,0.14)';
  rr(ctx, 30, 30, 132, 108, 28);
  ctx.fill();
  ctx.strokeStyle = ROYAL;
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
  // copy icon -> success tick
  const ci = ramp(p, 0.975, 0.995);
  ctx.globalAlpha = 0.3 + 0.7 * (1 - ci);
  ctx.strokeStyle = ink(0.6);
  ctx.lineWidth = 6;
  rr(ctx, W - 118, 56, 44, 52, 9);
  ctx.stroke();
  rr(ctx, W - 98, 44, 44, 52, 9);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fill();
  ctx.stroke();
  ctx.globalAlpha = ci;
  if (ci > 0.01) {
    const s = 0.6 + 0.4 * easeOutBack(ci);
    ctx.fillStyle = GREEN;
    ctx.beginPath();
    ctx.arc(W - 86, 84, 30 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(W - 100, 85);
    ctx.lineTo(W - 90, 95);
    ctx.lineTo(W - 72, 74);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}