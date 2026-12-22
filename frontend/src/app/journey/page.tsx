// The journey: every chat on one axis, days first, a day opening into its
// hours, each chat opening its chat view, and the links between chats,
// memories and cited documents drawn once something is in focus. The page
// reads the whole story from the agent's server once and hands it to
// <JourneyTimeline/>; `?day=YYYY-MM-DD` opens on that day's hours.
import type { Metadata } from "next";
import { AgentError, readJourney, type Journey } from "@/lib/agent";
import { Page, PageBody, PageHeader } from "@/components/app/page";
import { ErrorState } from "@/components/app/empty-state";
import { JourneyTimeline } from "@/components/vasishta/journey";

export const metadata: Metadata = {
  title: "Timeline · Vasishta",
  description: "Your chats over time, and the memories and documents that connect them.",
};

export const dynamic = "force-dynamic";

const TAGLINE = "Your chats over time, and the memories and documents that connect them.";
type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const isDay = (v: string) => v.length === 10 && !Number.isNaN(Date.parse(`${v}T12:00:00`));

export default async function JourneyPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const day = one(params.day).trim();
  let story: Journey;
  try {
    story = await readJourney();
  } catch (error) {
    const message = error instanceof AgentError ? error.message : "the timeline could not be read";
    return (
      <Page>
        <PageHeader title="Timeline" description={TAGLINE} />
        <PageBody>
          <ErrorState title="Couldn’t load your timeline." message={message} />
        </PageBody>
      </Page>
    );
  }
  return (
    <Page width="wide">
      <PageHeader title="Timeline" description={TAGLINE} />
      <PageBody width="wide" className="lg:pb-6">
        <JourneyTimeline key={day} story={story} initialDay={isDay(day) ? day : undefined} />
      </PageBody>
    </Page>
  );
}
