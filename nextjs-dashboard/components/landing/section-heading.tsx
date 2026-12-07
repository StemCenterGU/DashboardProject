import { cn } from "@/lib/utils"

export function SectionHeading({
  id,
  eyebrow,
  title,
  description,
  align = "left",
  className,
}: {
  id?: string
  eyebrow: string
  title: string
  description?: string
  align?: "left" | "center"
  className?: string
}) {
  return (
    <div className={cn("max-w-3xl", align === "center" && "mx-auto text-center [&>p:last-child]:mx-auto", className)}>
      <p className="text-lg font-semibold text-primary">{eyebrow}</p>
      <h2 id={id} className="mt-3 [text-wrap:balance] text-4xl font-semibold leading-tight tracking-tight text-foreground sm:text-5xl lg:text-[3.25rem]">
        {title}
      </h2>
      {description ? (
        <p className="mt-4 max-w-2xl text-xl leading-relaxed text-stone-800 lg:text-2xl">{description}</p>
      ) : null}
    </div>
  )
}
