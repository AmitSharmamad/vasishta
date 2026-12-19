// A chat's run review page hands the chat to the review.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import ReviewPage from "@/app/chat/[session]/review/page";
import { RunReview } from "@/components/chat/review";

test("the review is of the chat in the address", async () => {
  const element = await ReviewPage({ params: Promise.resolve({ session: "c1" }) });
  expect(element.type).toBe(RunReview);
  expect(element.props).toEqual({ chat: "c1" });
});
