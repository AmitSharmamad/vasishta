"use client";

// The error boundary every leaf segment shares: a render that threw shows the
// leaf's frame with one plain sentence, what went wrong, and a retry — never
// the framework's bare error page.
import { useEffect } from "react";
import { Icons } from "@/lib/icons";
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { ErrorState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";

export function RouteError({
  title,
  error,
  reset,
}: {
  title: string;
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <Page>
      <PageHeader
        title={title}
        actions={
          <Button variant="outline" size="sm" onClick={reset}>
            <Icons.Retry /> Try again
          </Button>
        }
      />
      <PageBody>
        <ErrorState
          title="Something went wrong."
          message={error.message || "The page couldn’t load."}
          hint={error.digest ? `Error ID ${error.digest}` : "Try again. If it keeps happening, check the server logs."}
        />
      </PageBody>
    </Page>
  );
}
