"use client"

// One deliberate theme (globals.css), so no next-themes: the toast surface
// reads the popover tokens and its radius off `--radius`.
import { Icons } from "@/lib/icons";
import { Working } from "@/components/motion";
import { Toaster as Sonner, type ToasterProps } from "sonner"

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      position="top-right"
      // Just under the header's bell, so a needs-you toast reads as coming
      // from it.
      offset={{ top: 64, right: 24 }}
      mobileOffset={{ top: 56, right: 16, left: 16 }}
      icons={{
        success: <Icons.Check className="size-4" />,
        info: <Icons.Info className="size-4" />,
        warning: <Icons.Warning className="size-4" />,
        error: <Icons.Error className="size-4" />,
        loading: <Working className="size-4" />,
      }}
      toastOptions={{
        classNames: {
          toast: "font-sans! text-ui! shadow-raised!",
          description: "text-muted-foreground!",
        },
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
