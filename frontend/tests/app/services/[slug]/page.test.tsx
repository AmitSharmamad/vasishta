// An old service address goes to the service's panel in Applications, a failed sign-in's reason with it.
import "@/components/os/apps";
import { expect, test } from "bun:test";
import ServiceRedirect from "@/app/services/[slug]/page";

test("the service's panel opens, with the reason when there is one", async () => {
  await expect(ServiceRedirect({ params: Promise.resolve({ slug: "gh" }), searchParams: Promise.resolve({}) })).rejects.toThrow(
    "redirect /applications?open=gh",
  );
  await expect(ServiceRedirect({ params: Promise.resolve({ slug: "gh" }), searchParams: Promise.resolve({ error: ["denied"] }) })).rejects.toThrow(
    "redirect /applications?open=gh&error=denied",
  );
});
