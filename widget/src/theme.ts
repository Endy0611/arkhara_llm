export const DEFAULT_PRIMARY = "#3b9ad9";
export type Position = "bottom-right" | "bottom-left";

export interface Theme {
  primary: string;
  onPrimary: string;
  accentLight: string;
  accentDark: string;
  position: Position;
  title: string;
  launcherLabel: string | null;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const LIGHT_BG = "#ffffff";
const DARK_BG = "#1c2026";

export function validColor(v: unknown): string {
  return typeof v === "string" && HEX.test(v.trim()) ? v.trim().toLowerCase() : DEFAULT_PRIMARY;
}

function rgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function toHex(c: [number, number, number]): string {
  return "#" + c.map((n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0")).join("");
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Readable text colour on the given background: white, else dark slate, else black (always >= 4.5:1). */
export function contrastText(bg: string): string {
  if (contrastRatio(bg, "#ffffff") >= 4.5) return "#ffffff";
  if (contrastRatio(bg, "#111827") >= 4.5) return "#111827";
  return "#000000";
}

/** Shift a colour toward black or white until it reaches 4.5:1 on the given surface. */
export function accentOn(hex: string, surface: string): string {
  const target: [number, number, number] = luminance(surface) > 0.5 ? [0, 0, 0] : [255, 255, 255];
  const base = rgb(hex);
  let out = hex;
  for (let step = 0; step <= 10 && contrastRatio(out, surface) < 4.5; step++) {
    const f = step / 10;
    out = toHex([0, 1, 2].map((i) => base[i]! + (target[i]! - base[i]!) * f) as [number, number, number]);
  }
  return out;
}

function str(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().slice(0, max);
  return s || null;
}

export function normalizeTheme(raw: unknown, fallbackTitle: string): Theme {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const primary = validColor(r.primary_color);
  return {
    primary,
    onPrimary: contrastText(primary),
    accentLight: accentOn(primary, LIGHT_BG),
    accentDark: accentOn(primary, DARK_BG),
    position: r.position === "bottom-left" ? "bottom-left" : "bottom-right",
    title: str(r.title, 40) ?? fallbackTitle,
    launcherLabel: str(r.launcher_label, 30),
  };
}