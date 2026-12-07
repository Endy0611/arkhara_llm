import type { MessageKey } from "@/lib/i18n";

/** Anchor targets of the landing header and footer. */
export const LANDING_SECTIONS: [id: string, label: MessageKey][] = [
  ["story", "landing.nav.home"],
  ["features", "landing.nav.features"],
  ["how", "landing.nav.how"],
  ["security", "landing.nav.security"],
  ["faq", "landing.nav.faq"],
];