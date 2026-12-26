import * as React from "react"
import { Input } from "@/components/ui/input"

// 금액 칸: 숫자는 오른쪽에 맞추고 칸 안에 단위를 보인다. 단위는 라벨에도 있어 화면 읽기 프로그램에는 숨긴다.
function MoneyInput({ unit = "만 원", ...props }: Omit<React.ComponentProps<typeof Input>, "className" | "type"> & { unit?: string }) {
  return (
    <div className="relative min-w-0 flex-1">
      <Input type="number" inputMode="numeric" className="[appearance:textfield] pr-16 text-right tabular-nums [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" {...props} />
      <span aria-hidden className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-muted-foreground">{unit}</span>
    </div>
  )
}

export { MoneyInput }
