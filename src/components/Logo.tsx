import { cn } from "@/lib/utils";

interface LogoProps {
  /** Tailwind size class for the icon container, e.g. "size-9" */
  size?: "sm" | "md" | "lg";
  className?: string;
}

const sizeMap = {
  sm: { box: "size-8 rounded-lg", icon: "size-5" },
  md: { box: "size-9 rounded-xl", icon: "size-6" },
  lg: { box: "size-11 rounded-xl", icon: "size-7" },
};

/** The magnet U (ucultra web: public/brand/ucultra-mark.svg), in the current text colour. */
export const BrandMark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 100 100" fill="currentColor" className={className} aria-hidden="true">
    <path d="M16 30 V56 A34 34 0 0 0 84 56 V30 H63 V56 A13 13 0 0 1 37 56 V30 Z" />
    <path d="M16 25 V14 Q16 10 20 10 H33 Q37 10 37 14 V25 ZM63 25 V14 Q63 10 67 10 H80 Q84 10 84 14 V25 Z" />
  </svg>
);

/**
 * The unified UC Ultra brand mark used across the app
 * (sidebar, mobile nav, auth screens, landing, etc.).
 * Keep it in sync everywhere by using this component.
 */
export const Logo = ({ size = "md", className }: LogoProps) => {
  const s = sizeMap[size];
  return (
    <div
      className={cn(
        "bg-gradient-primary flex items-center justify-center shadow-glow",
        s.box,
        className
      )}
      aria-hidden="true"
    >
      <BrandMark className={cn("text-primary-foreground", s.icon)} />
    </div>
  );
};

interface LogoLockupProps {
  size?: "sm" | "md" | "lg";
  className?: string;
  name?: string;
  tagline?: string;
}

/** Logo + brand text lockup (used in sidebar/auth headers). */
export const LogoLockup = ({
  size = "md",
  className,
  name = "UC Ultra",
  tagline = "Unified Commerce Ultra",
}: LogoLockupProps) => {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <Logo size={size} />
      <div>
        <div className="font-bold text-base leading-tight">{name}</div>
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
          {tagline}
        </div>
      </div>
    </div>
  );
};
