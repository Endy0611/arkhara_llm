import type { Source } from "./api";

export interface Message {
  id: number;
  role: "user" | "assistant";
  content: string;
  sources: Source[];
  streaming: boolean;
  stopped: boolean;
  welcome: boolean;
  error: { text: string; retry: string | null } | null;
}

export type ConfigStatus = "loading" | "ready" | "error" | "fatal";

export interface State {
  open: boolean;
  config: ConfigStatus;
  busy: boolean;
  historyLoaded: boolean;
  notice: { text: string; retry: boolean } | null;
  messages: Message[];
}

export type Listener<T> = (state: T, prev: T) => void;

export function createStore<T extends object>(initial: T) {
  let state = initial;
  const listeners = new Set<Listener<T>>();
  return {
    get: () => state,
    set(patch: Partial<T>) {
      const prev = state;
      state = { ...state, ...patch };
      listeners.forEach((l) => l(state, prev));
    },
    subscribe(l: Listener<T>) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    clear() {
      listeners.clear();
    },
  };
}

let nextId = 1;

export function newMessage(role: Message["role"], content: string, extra: Partial<Message> = {}): Message {
  return { id: nextId++, role, content, sources: [], streaming: false, stopped: false, welcome: false, error: null, ...extra };
}

export function patchMessage(list: Message[], id: number, patch: Partial<Message>): Message[] {
  return list.map((m) => (m.id === id ? { ...m, ...patch } : m));
}