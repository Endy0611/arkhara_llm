import { ApiError, isAbort, isFatal, type Api, type BotConfig, type Source } from "./api";
import { resolveLang, t, type Key, type Lang } from "./i18n";
import { renderMarkdown, tidyCitations } from "./markdown";
import { createStore, newMessage, patchMessage, type Message, type State } from "./state";
import { CSS } from "./styles";
import { normalizeTheme, type Theme } from "./theme";

export const MAX_QUESTION = 1000;
const MAX_ANSWER = 40000;
const SVG_NS = "http://www.w3.org/2000/svg";

type Win = Window & typeof globalThis;

export interface MountOptions {
  doc: Document;
  win: Win;
  api: Api;
  visitorId: string;
}

export interface Widget {
  host: HTMLElement;
  open(): void;
  close(): void;
  destroy(): void;
}

const ICONS: Record<string, string> = {
  chat: "M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.7-.8L3 21l1.9-5.1A8.4 8.4 0 1 1 21 11.5z",
  close: "M6 6l12 12M18 6L6 18",
  send: "M22 2L11 13M22 2l-7 20-4-9-9-4z",
  stop: "M7 7h10v10H7z",
};

function mk<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const el = doc.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

function icon(doc: Document, name: string): SVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("fill", name === "stop" ? "currentColor" : "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  const path = doc.createElementNS(SVG_NS, "path");
  path.setAttribute("d", ICONS[name]!);
  svg.appendChild(path);
  return svg;
}

interface View {
  el: HTMLElement;
  body: HTMLElement;
  sources: HTMLElement;
  extra: HTMLElement;
  last: Message | null;
  rendered: string;
}

export function mountWidget(o: MountOptions): Widget {
  const { doc, win, api, visitorId } = o;
  const life = new AbortController();
  const store = createStore<State>({ open: false, config: "loading", busy: false, historyLoaded: false, notice: null, messages: [] });

  let destroyed = false;
  let started = false;
  let pendingOpen = false;
  let lang: Lang = resolveLang("auto", doc.documentElement.lang, win.navigator.language);
  let theme: Theme = normalizeTheme(null, t(lang, "assistant"));
  let showSources = false;
  let suggestions: string[] = [];
  let welcomeId = 0;
  let sendAbort: AbortController | null = null;
  const tr = (k: Key, v?: Record<string, string | number>) => t(lang, k, v);

  // ---- DOM (built once, text only via textContent) ----
  const host = mk(doc, "div");
  host.setAttribute("data-akkhara", "");
  for (const [k, v] of [
    ["display", "block"], ["position", "fixed"], ["inset", "auto"], ["bottom", "0"], ["right", "0"],
    ["width", "0"], ["height", "0"], ["margin", "0"], ["padding", "0"], ["border", "0"], ["z-index", "2147483646"],
  ] as const) host.style.setProperty(k, v, "important");
  const shadow = host.attachShadow({ mode: "open" });
  try {
    const sheet = new (win as unknown as { CSSStyleSheet: new () => CSSStyleSheet }).CSSStyleSheet();
    sheet.replaceSync(CSS);
    (shadow as unknown as { adoptedStyleSheets: CSSStyleSheet[] }).adoptedStyleSheets = [sheet];
  } catch {
    shadow.appendChild(mk(doc, "style", undefined, CSS));
  }

  const root = mk(doc, "div", "root");
  const panel = mk(doc, "section", "panel");
  panel.id = "panel";
  panel.setAttribute("role", "dialog");
  const header = mk(doc, "header");
  const titleEl = mk(doc, "h2");
  const closeBtn = mk(doc, "button", "icon");
  closeBtn.type = "button";
  closeBtn.appendChild(icon(doc, "close"));
  header.append(titleEl, closeBtn);

  const log = mk(doc, "div", "log");
  const live = mk(doc, "div", "sr");
  live.setAttribute("aria-live", "polite");
  live.setAttribute("aria-atomic", "true");
  const notice = mk(doc, "div", "notice");
  notice.setAttribute("role", "alert");
  notice.hidden = true;
  const suggestEl = mk(doc, "div", "suggest");
  suggestEl.hidden = true;

  const form = mk(doc, "form");
  const input = mk(doc, "textarea");
  input.rows = 1;
  input.maxLength = MAX_QUESTION;
  input.autocomplete = "off";
  const sendBtn = mk(doc, "button", "act");
  sendBtn.type = "submit";
  sendBtn.appendChild(icon(doc, "send"));
  const stopBtn = mk(doc, "button", "act");
  stopBtn.type = "button";
  stopBtn.hidden = true;
  stopBtn.appendChild(icon(doc, "stop"));
  form.append(input, sendBtn, stopBtn);
  panel.append(header, log, live, notice, suggestEl, form);

  const launcher = mk(doc, "button", "launcher");
  launcher.type = "button";
  launcher.hidden = true;
  launcher.setAttribute("aria-controls", "panel");
  launcher.setAttribute("aria-expanded", "false");
  const launcherIcon = icon(doc, "chat");
  const launcherText = mk(doc, "span");
  launcher.append(launcherIcon, launcherText);

  root.append(panel, launcher);
  shadow.appendChild(root);
  (doc.body || doc.documentElement).appendChild(host);

  // ---- strings & theme ----
  function launcherName(): string {
    if (store.get().open) return tr("close");
    return theme.launcherLabel ? theme.launcherLabel + " - " + tr("open") : tr("open");
  }

  function applyStrings(): void {
    titleEl.textContent = theme.title;
    panel.setAttribute("aria-label", theme.title);
    closeBtn.setAttribute("aria-label", tr("close"));
    input.setAttribute("aria-label", tr("placeholder"));
    sendBtn.setAttribute("aria-label", tr("send"));
    stopBtn.setAttribute("aria-label", tr("stop"));
    launcherText.textContent = theme.launcherLabel || "";
    launcherText.hidden = !theme.launcherLabel;
    launcher.setAttribute("aria-label", launcherName());
    root.setAttribute("data-pos", theme.position);
    root.style.setProperty("--p", theme.primary);
    root.style.setProperty("--on", theme.onPrimary);
    root.style.setProperty("--ac-l", theme.accentLight);
    root.style.setProperty("--ac-d", theme.accentDark);
    host.setAttribute("lang", lang);
    input.placeholder = store.get().config === "fatal" ? tr("disabledPlaceholder") : tr("placeholder");
  }

  function applyConfig(c: BotConfig): void {
    lang = resolveLang(c.language, doc.documentElement.lang, win.navigator.language);
    theme = normalizeTheme(c.theme, tr("assistant"));
    showSources = c.show_sources;
    suggestions = c.suggested_questions;
    host.setAttribute("lang", lang);
    suggestEl.replaceChildren();
    if (suggestions.length) {
      suggestEl.appendChild(mk(doc, "p", undefined, tr("tryAsking")));
      for (const q of suggestions) {
        const b = mk(doc, "button", undefined, q);
        b.type = "button";
        b.addEventListener("click", () => void send(q));
        suggestEl.appendChild(b);
      }
    }
    const list = store.get().messages;
    if (c.welcome_message.trim() && !welcomeId) {
      const w = newMessage("assistant", c.welcome_message, { welcome: true });
      welcomeId = w.id;
      store.set({ messages: [w, ...list] });
    }
    applyStrings();
  }

  // ---- messages ----
  const views = new Map<number, View>();

  function dots(): HTMLElement {
    const d = mk(doc, "span", "dots");
    d.append(mk(doc, "i"), mk(doc, "i"), mk(doc, "i"), mk(doc, "span", "sr", tr("thinking")));
    return d;
  }

  function createView(m: Message): View {
    const el = mk(doc, "div", "msg " + m.role);
    const body = mk(doc, "div", "bubble");
    const sources = mk(doc, "div", "sources");
    const extra = mk(doc, "div");
    el.append(mk(doc, "span", "sr", tr(m.role === "user" ? "you" : "assistant")), body, sources, extra);
    return { el, body, sources, extra, last: null, rendered: "\u0000" };
  }

  function chip(s: Source): HTMLElement {
    const parts = [s.label, s.document_name];
    if (s.page_number !== null) parts.push(tr("page") + " " + s.page_number);
    const text = parts.join(" \u00b7 ");
    const c = mk(doc, "span", "chip", text);
    c.title = text;
    return c;
  }

  function updateView(v: View, m: Message): void {
    const key = m.content + (m.streaming ? "\u0001" : "");
    if (v.rendered !== key) {
      v.rendered = key;
      v.body.replaceChildren();
      if (m.role === "user") v.body.textContent = m.content;
      else if (m.content) v.body.appendChild(renderMarkdown(m.content, doc));
      else if (m.streaming) v.body.appendChild(dots());
    }
    v.body.hidden = !m.content && !m.streaming;
    if (!v.last || v.last.sources !== m.sources) {
      v.sources.replaceChildren(...(showSources ? m.sources.map(chip) : []));
      v.sources.hidden = !v.sources.childNodes.length;
    }
    v.extra.replaceChildren();
    if (m.error) {
      const e = mk(doc, "div", "error", m.error.text);
      e.setAttribute("role", "alert");
      if (m.error.retry) {
        const q = m.error.retry;
        const b = mk(doc, "button", undefined, tr("retry"));
        b.type = "button";
        b.addEventListener("click", () => retry(m.id, q));
        e.appendChild(b);
      }
      v.extra.appendChild(e);
    } else if (m.stopped && m.content) {
      v.extra.appendChild(mk(doc, "div", "stopped", tr("stopped")));
    }
    v.last = m;
  }

  function syncMessages(list: Message[]): void {
    const near = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    const ids = new Set(list.map((m) => m.id));
    for (const [id, v] of views) {
      if (!ids.has(id)) {
        v.el.remove();
        views.delete(id);
      }
    }
    let prev: Element | null = null;
    for (const m of list) {
      let v = views.get(m.id);
      if (!v) {
        v = createView(m);
        views.set(m.id, v);
      }
      const expected: Element | null = prev ? prev.nextElementSibling : log.firstElementChild;
      if (expected !== v.el) log.insertBefore(v.el, expected);
      prev = v.el;
      if (v.last !== m) updateView(v, m);
    }
    const lastMsg = list[list.length - 1];
    if (near || (lastMsg && lastMsg.role === "user")) log.scrollTop = log.scrollHeight;
  }

  function patch(id: number, p: Partial<Message>): void {
    store.set({ messages: patchMessage(store.get().messages, id, p) });
  }

  function remove(id: number): void {
    store.set({ messages: store.get().messages.filter((m) => m.id !== id) });
  }

  // ---- rendering from state ----
  function render(s: State, prev: State | null): void {
    const changed = (k: keyof State) => !prev || s[k] !== prev[k];
    if (changed("open")) {
      if (s.open) root.setAttribute("data-open", "");
      else root.removeAttribute("data-open");
      launcher.setAttribute("aria-expanded", String(s.open));
      launcher.setAttribute("aria-label", launcherName());
    }
    if (changed("config") || changed("busy")) {
      const usable = s.config === "ready";
      input.disabled = !usable;
      sendBtn.disabled = !usable;
      input.placeholder = s.config === "fatal" ? tr("disabledPlaceholder") : tr("placeholder");
      launcher.hidden = !started;
    }
    if (changed("busy")) {
      sendBtn.hidden = s.busy;
      stopBtn.hidden = !s.busy;
    }
    if (changed("notice")) {
      notice.replaceChildren();
      notice.hidden = !s.notice;
      if (s.notice) {
        notice.appendChild(doc.createTextNode(s.notice.text));
        if (s.notice.retry) {
          const b = mk(doc, "button", undefined, tr("retry"));
          b.type = "button";
          b.addEventListener("click", () => void loadConfig());
          notice.appendChild(b);
        }
      }
    }
    if (changed("messages")) syncMessages(s.messages);
    suggestEl.hidden = !(s.config === "ready" && suggestions.length > 0 && !s.busy && s.messages.every((m) => m.welcome));
  }
  store.subscribe(render);

  // ---- network flows ----
  function errorText(e: unknown): string {
    if (e instanceof ApiError) {
      if (e.code === "RATE_LIMITED" || e.status === 429) return e.retryAfter ? tr("errRate", { n: e.retryAfter }) : tr("errRateShort");
      if (e.code === "BOT_BUSY" || e.status === 503) return tr("errBusy");
      if (e.code === "NETWORK" || e.code === "STREAM_INTERRUPTED") return tr("errNetwork");
      if (isFatal(e)) return tr("errUnavailable");
    }
    return tr("errGeneric");
  }

  async function loadConfig(): Promise<void> {
    store.set({ config: "loading", notice: null });
    try {
      const c = await api.config(life.signal);
      if (destroyed) return;
      applyConfig(c);
      started = true;
      store.set({ config: "ready" });
      if (store.get().open) void loadHistory();
    } catch (e) {
      if (destroyed || isAbort(e)) return;
      started = true;
      applyStrings();
      store.set(isFatal(e) ? { config: "fatal", notice: { text: tr("errUnavailable"), retry: false } } : { config: "error", notice: { text: errorText(e), retry: true } });
    }
    if (pendingOpen && !destroyed) {
      pendingOpen = false;
      open();
    }
  }

  async function loadHistory(): Promise<void> {
    if (store.get().historyLoaded) return;
    store.set({ historyLoaded: true });
    try {
      const items = await api.history(visitorId, life.signal);
      if (destroyed || !items.length) return;
      const restored = items.map((i) => newMessage(i.role, i.content));
      const cur = store.get().messages;
      const at = cur.findIndex((m) => m.welcome) + 1;
      store.set({ messages: [...cur.slice(0, at), ...restored, ...cur.slice(at)] });
      log.scrollTop = log.scrollHeight;
    } catch (e) {
      if (destroyed || isAbort(e)) return;
      if (isFatal(e)) store.set({ config: "fatal", notice: { text: tr("errUnavailable"), retry: false } });
    }
  }

  function retry(botId: number, question: string): void {
    const list = store.get().messages;
    const i = list.findIndex((m) => m.id === botId);
    const drop = new Set([botId]);
    if (i > 0 && list[i - 1]!.role === "user") drop.add(list[i - 1]!.id);
    store.set({ messages: list.filter((m) => !drop.has(m.id)) });
    void send(question);
  }

  async function send(raw: string): Promise<void> {
    const s = store.get();
    const q = raw.trim();
    if (s.busy || s.config !== "ready" || !q) return;
    if (q.length > MAX_QUESTION) {
      store.set({ notice: { text: tr("tooLong", { n: MAX_QUESTION }), retry: false } });
      return;
    }
    const userMsg = newMessage("user", q);
    const bot = newMessage("assistant", "", { streaming: true });
    const ctl = new AbortController();
    sendAbort = ctl;
    store.set({ busy: true, notice: null, messages: [...s.messages, userMsg, bot] });
    input.value = "";
    autosize();
    let acc = "";
    try {
      await api.chat(
        q,
        visitorId,
        {
          onToken: (c) => {
            acc = (acc + c).slice(0, MAX_ANSWER);
            patch(bot.id, { content: acc });
          },
          onSources: (items) => patch(bot.id, { sources: items }),
          onDone: (content) => {
            if (content) acc = content.slice(0, MAX_ANSWER);
            patch(bot.id, { content: acc, streaming: false });
            live.textContent = tidyCitations(acc).slice(0, 1500);
          },
        },
        ctl.signal,
      );
    } catch (e) {
      if (destroyed) return;
      if (isAbort(e)) {
        if (acc) patch(bot.id, { streaming: false, stopped: true });
        else remove(bot.id);
      } else if (isFatal(e)) {
        if (acc) patch(bot.id, { streaming: false });
        else remove(bot.id);
        store.set({ config: "fatal", notice: { text: errorText(e), retry: false } });
      } else {
        patch(bot.id, { streaming: false, error: { text: errorText(e), retry: acc ? null : q } });
      }
    } finally {
      sendAbort = null;
      if (!destroyed) {
        store.set({ busy: false });
        if (store.get().open && !input.disabled) input.focus();
      }
    }
  }

  function autosize(): void {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 120) + "px";
  }

  // ---- open / close ----
  function open(): void {
    if (destroyed) return;
    if (!started) {
      pendingOpen = true;
      return;
    }
    const s = store.get();
    if (!s.open) {
      store.set({ open: true });
      log.scrollTop = log.scrollHeight;
      if (s.config === "error") void loadConfig();
      else if (s.config === "ready") void loadHistory();
    }
    (input.disabled ? closeBtn : input).focus();
  }

  function close(): void {
    pendingOpen = false;
    if (destroyed || !store.get().open) return;
    const hadFocus = !!shadow.activeElement && panel.contains(shadow.activeElement);
    store.set({ open: false });
    if (hadFocus) launcher.focus();
  }

  launcher.addEventListener("click", () => (store.get().open ? close() : open()));
  closeBtn.addEventListener("click", close);
  panel.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    void send(input.value);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      void send(input.value);
    }
  });
  input.addEventListener("input", autosize);
  stopBtn.addEventListener("click", () => sendAbort?.abort());

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    sendAbort?.abort();
    life.abort();
    store.clear();
    views.clear();
    host.remove();
  }

  render(store.get(), null);
  applyStrings();
  void loadConfig();
  return { host, open, close, destroy };
}