import type { Metadata } from "next";
import { Suspense } from "react";

import { DocumentDetailView } from "@/components/documents/document-detail-view";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Document" };

async function Detail({ params }: { params: PageProps<"/documents/[id]">["params"] }) {
  const { id } = await params;
  return <DocumentDetailView documentId={id} />;
}

export default function DocumentPage(props: PageProps<"/documents/[id]">) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-6 sm:px-6 md:py-8 lg:px-8">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-40 w-full" />
        </div>
      }
    >
      <Detail params={props.params} />
    </Suspense>
  );
}
