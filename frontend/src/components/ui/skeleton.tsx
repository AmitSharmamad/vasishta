import { cn } from "@/lib/utils"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("placeholder-breathe rounded-md bg-wash", className)}
      {...props}
    />
  )
}

export { Skeleton }
