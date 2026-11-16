// A link that leads nowhere lands in the leaf's frame, not the framework's
// bare page: what happened, and the two ways back.
import Link from "next/link";
import { Icons } from "@/lib/icons";
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Not found · Vasishta" };

export default function NotFound() {
  return (
    <Page>
      <PageHeader title="Not found" />
      <PageBody>
        <EmptyState
          icon={Icons.NotFound}
          title="This page doesn’t exist."
          description="It may have moved, or what it pointed to was deleted."
          action={
            <>
              <Button asChild size="sm">
                <Link href="/">Go home</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/applications">Browse services</Link>
              </Button>
            </>
          }
        />
      </PageBody>
    </Page>
  );
}
