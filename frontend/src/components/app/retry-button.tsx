"use client";

// Try again, for a server leaf whose read failed: the server reads it again.
import { useRouter } from "next/navigation";
import { Icons } from "@/lib/icons";
import { Button } from "@/components/ui/button";

export function RetryButton() {
  const router = useRouter();
  return (
    <Button variant="outline" size="sm" onClick={() => router.refresh()}>
      <Icons.Retry /> Try again
    </Button>
  );
}
