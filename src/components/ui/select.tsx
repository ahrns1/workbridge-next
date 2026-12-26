import * as React from "react"
import { ChevronDown } from "lucide-react"

// 선택칸: 원본처럼 오른쪽 여백 48 안에 화살표를 둔다.
function Select({ children, ...props }: Omit<React.ComponentProps<"select">, "className">) {
  return (
    <div className="relative">
      <select
        className="h-12 w-full appearance-none rounded-lg border border-input bg-background pr-12 pl-4 text-base leading-6 focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
        {...props}
      >
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  )
}

export { Select }
