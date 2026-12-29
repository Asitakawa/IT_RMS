import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  // Whitespace-nowrap: Badges should never wrap.
  // hover-elevate: adds subtle dark overlay on hover for interactive feedback
  "whitespace-nowrap inline-flex items-center rounded-sm border px-2 py-0.5 text-xs font-medium hover-elevate",
  {
    variants: {
      variant: {
        default:
          // Jade tint chip
          "border-transparent bg-primary/15 text-violet",
        secondary:
          // Light gray fill for secondary information
          "border-transparent bg-secondary text-secondary-foreground",
        destructive:
          // Danger red tint chip
          "border-transparent bg-destructive/10 text-destructive",
        // White card outline badge
        outline: "border-border bg-card text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants }
