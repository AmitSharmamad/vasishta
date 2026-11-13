// Where a document opens: as a file does, in its default app (Text Editor).
import { appHref } from "@/components/os/apps/media";

export function docHref({ id }: { id: string }): string {
  return appHref("Document", { type: "Document", props: { id } });
}
