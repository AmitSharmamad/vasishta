// The frame outside the rail: the brand, then whatever the door holds (the
// sign-in form, the first-run flow). Centred on an otherwise empty page.
import { Icons } from "@/lib/icons";
export function Door({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen w-full flex-col items-center justify-center gap-8 px-6 py-12">
      <div className="flex items-center gap-3">
        <Icons.Rings aria-hidden className="size-8 text-foreground" />
        <span>
          <span className="block font-display text-lg leading-6 text-foreground">Vasishta</span>
          <span className="block text-xs leading-4 text-muted-foreground">
            operator agent over a finite action space
          </span>
        </span>
      </div>
      {children}
    </main>
  );
}
