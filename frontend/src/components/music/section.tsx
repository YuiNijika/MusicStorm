import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

type SectionProps = {
    title: string
    description?: string
    action?: ReactNode
    children: ReactNode
    className?: string
    variant?: "default" | "listen"
}

function Section({
    title,
    description,
    action,
    children,
    className,
    variant = "default",
}: SectionProps) {
    return (
        <section
            className={cn(
                variant === "listen" ? "space-y-3" : "space-y-3",
                className,
            )}
        >
            <div className="section-heading">
                <div className="min-w-0">
                    <h2 className="truncate">{title}</h2>
                    {description ? (
                        <p className="truncate">{description}</p>
                    ) : null}
                </div>
                {action}
            </div>
            {children}
        </section>
    )
}

export { Section }
