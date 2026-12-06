export type Lang = "en" | "km";

const en = {
  assistant: "Assistant",
  you: "You",
  open: "Open chat",
  close: "Close chat",
  launcher: "Chat",
  placeholder: "Ask a question...",
  send: "Send",
  stop: "Stop",
  stopped: "Stopped",
  thinking: "Thinking",
  tryAsking: "Try asking",
  sources: "Sources",
  page: "p.",
  retry: "Try again",
  tooLong: "Your question is too long (max {n} characters).",
  errNetwork: "Could not reach the assistant. Check your connection and try again.",
  errRate: "Too many messages. Please wait {n} seconds and try again.",
  errRateShort: "Too many messages. Please wait a moment and try again.",
  errBusy: "The assistant is busy right now. Please try again in a moment.",
  errUnavailable: "This assistant is not available right now.",
  errGeneric: "Something went wrong. Please try again.",
  disabledPlaceholder: "Chat is not available",
} as const;

export type Key = keyof typeof en;

const km: Record<Key, string> = {
  assistant: "ជំនួយការ",
  you: "អ្នក",
  open: "បើកការជជែក",
  close: "បិទការជជែក",
  launcher: "ជជែក",
  placeholder: "សួរសំណួរ...",
  send: "ផ្ញើ",
  stop: "ឈប់",
  stopped: "បានឈប់",
  thinking: "កំពុងគិត",
  tryAsking: "សាកសួរ",
  sources: "ប្រភព",
  page: "ទំ.",
  retry: "ព្យាយាមម្តងទៀត",
  tooLong: "សំណួររបស់អ្នកវែងពេក (អតិបរមា {n} តួអក្សរ)។",
  errNetwork: "មិនអាចភ្ជាប់ទៅជំនួយការបានទេ។ សូមពិនិត្យការតភ្ជាប់ហើយព្យាយាមម្តងទៀត។",
  errRate: "សារច្រើនពេក។ សូមរង់ចាំ {n} វិនាទី ហើយព្យាយាមម្តងទៀត។",
  errRateShort: "សារច្រើនពេក។ សូមរង់ចាំបន្តិច ហើយព្យាយាមម្តងទៀត។",
  errBusy: "ជំនួយការកំពុងរវល់។ សូមព្យាយាមម្តងទៀតបន្តិចក្រោយ។",
  errUnavailable: "ជំនួយការនេះមិនអាចប្រើបានទេនៅពេលនេះ។",
  errGeneric: "មានបញ្ហាកើតឡើង។ សូមព្យាយាមម្តងទៀត។",
  disabledPlaceholder: "ការជជែកមិនអាចប្រើបាន",
};

const tables: Record<Lang, Record<Key, string>> = { en, km };

function fromTag(tag: string | undefined | null): Lang | null {
  const s = (tag || "").trim().toLowerCase();
  if (!s) return null;
  return s === "km" || s.startsWith("km-") || s.startsWith("km_") ? "km" : "en";
}

/** `auto` uses the page language, then the browser language; anything unknown is English. */
export function resolveLang(setting: string, docLang: string | undefined | null, navLang: string | undefined | null): Lang {
  if (setting === "en" || setting === "km") return setting;
  return fromTag(docLang) ?? fromTag(navLang) ?? "en";
}

export function t(lang: Lang, key: Key, vars?: Record<string, string | number>): string {
  let s = tables[lang][key];
  if (vars) for (const k of Object.keys(vars)) s = s.split("{" + k + "}").join(String(vars[k]));
  return s;
}