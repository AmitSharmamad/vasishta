// One chat read back as a run: its outcome, its story in the agent's own
// words, and how each step came from the ones before it.
import { RunReview } from "@/components/chat/review";

export const metadata = { title: "Run review · Vasishta" };

type Ctx = { params: Promise<{ session: string }> };

export default async function ReviewPage({ params }: Ctx) {
  const { session } = await params;
  return <RunReview chat={session} />;
}
