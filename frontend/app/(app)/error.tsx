"use client";

import { ErrorState } from "@/components/shared/states";

export default function RouteError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 md:py-8 lg:px-8">
      <ErrorState
        title="This page failed to load"
        message="An unexpected error occurred while rendering this page."
        onRetry={reset}
      />
    </div>
  );
}
