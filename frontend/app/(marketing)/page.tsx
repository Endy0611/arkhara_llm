import type { Metadata } from "next";

import { AuthStateProvider } from "@/components/landing/auth-cta";
import { LandingHeader, SkipLink } from "@/components/landing/landing-header";
import { ScrollStory } from "@/components/landing/scroll-story";
import { Faq, Features, FinalCta, HowItWorks, LandingFooter, Security } from "@/components/landing/sections";
import { landingEn } from "@/lib/i18n-landing";

const TITLE = landingEn["landing.meta.title"];
const DESCRIPTION = landingEn["landing.meta.description"];
const IMAGE = { url: "/frames/hero/poster.webp", width: 1600, height: 900, alt: "អក្ខរា" };

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  openGraph: { type: "website", title: TITLE, description: DESCRIPTION, siteName: "អក្ខរា", images: [IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [IMAGE.url] },
};

/** Public landing page. Static: the only dynamic parts (sign-in state, frames) load in client islands. */
export default function LandingPage() {
  return (
    <AuthStateProvider>
      <div className="landing overflow-x-clip">
        <SkipLink />
        <LandingHeader />
        <main id="main" tabIndex={-1} className="-mt-14 outline-none">
          <ScrollStory />
          <Features />
          <HowItWorks />
          <Security />
          <Faq />
          <FinalCta />
        </main>
        <LandingFooter />
      </div>
    </AuthStateProvider>
  );
}