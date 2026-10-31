"use client";

import { RouteError } from "@/components/app/route-error";

export default function ErrorBoundary({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError title="Services" error={error} reset={reset} />;
}
