// Retired: a service no longer has a page of its own — it opens as the side
// panel over the Services list (`/services?open=<slug>`). Old addresses
// (bookmarks, chat links, a sign-in bounced back with `?error=`) land there.
import { redirect } from "next/navigation";
import { serviceHref } from "@/lib/gate";

type Ctx = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ServiceRedirect({ params, searchParams }: Ctx) {
  const { slug } = await params;
  const { error } = await searchParams;
  redirect(serviceHref(slug, (Array.isArray(error) ? error[0] : error) || undefined));
}
