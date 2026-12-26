import * as React from "react"
import { cn } from "cn"

function Textarea({ className, rows = 4, style, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      rows={rows}
      // 내용에 맞춰 늘어나되 처음 높이는 rows만큼 둔다(줄 24, 위아래 여백 24, 테두리 2).
      style={{ minHeight: rows * 24 + 26, ...style }}
      className={cn(
        "flex field-sizing-content w-full rounded-lg border border-input bg-background px-4 py-3 text-base leading-6 text-foreground transition-colors outline-none placeholder:text-muted-foreground focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-2 aria-invalid:border-destructive dark:bg-input/30 dark:disabled:bg-input/80",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
