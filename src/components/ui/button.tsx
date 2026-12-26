import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariantsRaw = cva(
  "group/button inline-flex shrink-0 items-center justify-center min-w-12 rounded-lg border border-transparent text-base leading-6 font-semibold whitespace-nowrap transition-colors outline-none select-none focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring active:not-aria-[haspopup]:translate-y-px disabled:not-aria-busy:pointer-events-none disabled:not-aria-busy:border-dashed disabled:not-aria-busy:border-input disabled:not-aria-busy:bg-background disabled:not-aria-busy:text-foreground aria-busy:cursor-progress [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-hover",
        outline:
          "border-input bg-background text-foreground hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "bg-background text-primary underline hover:bg-muted aria-expanded:bg-muted dark:hover:bg-muted/50",
        destructive:
          "border-destructive bg-background text-destructive hover:bg-destructive/10",
        link: "text-primary underline-offset-4 hover:underline",
      },
      // 하이파이 원본(.btn)은 크기와 관계없이 높이가 48이다. sm은 좁은 자리에서 좌우 여백만 12로 줄인다.
      size: {
        default: "h-12 gap-2 px-5",
        sm: "h-12 gap-2 px-3",
        icon: "size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariantsRaw>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={buttonVariants({ variant, size, className })}
      {...props}
    />
  )
}

// Link 같은 다른 요소에 버튼 모양을 줄 때도 충돌하는 클래스(border-transparent와 border-border 등)를 정리한다.
function buttonVariants(props?: Parameters<typeof buttonVariantsRaw>[0]): string {
  return cn(buttonVariantsRaw(props))
}

export { Button, buttonVariants }
