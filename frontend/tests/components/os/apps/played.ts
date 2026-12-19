// What a file app shows when nothing is open in its address: its empty state, or the list of files
// opened here earlier. That list lives for the whole run, and src offers no way to empty it.
import { renderHook } from "@testing-library/react";
import { usePlayed, type AppHref } from "@/components/os/apps/media";

export function shownWithNothingOpen(app: AppHref, label: string): string {
  const { result, unmount } = renderHook(() => usePlayed(app));
  const opened = result.current.length;
  unmount();
  return opened ? "Opened on this desktop" : `Nothing open in ${label}`;
}
