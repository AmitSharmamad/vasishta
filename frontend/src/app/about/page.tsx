// About Vasishta as a page (components/vasishta/about.tsx), for anywhere off the
// desktop; on the desktop it is the system menu's modal. Its facts: lib/about.ts.
import type { Metadata } from "next";
import { aboutFacts } from "@/lib/about";
import { Page, PageBody } from "@/components/app/page";
import { About } from "@/components/vasishta/about";

export const metadata: Metadata = {
  title: "About · Vasishta",
  description: "Vasishta's version, what it runs on, and who makes it.",
};

export const dynamic = "force-dynamic";

export default async function AboutPage() {
  return (
    <Page>
      <PageBody>
        <About facts={await aboutFacts()} />
      </PageBody>
    </Page>
  );
}
