"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { localPhone, phoneCountry, phoneProblem } from "@/lib/phone";

/**
 * A box for a phone number, used like `Input`. Typed the way people write it
 * (0345 1234567); a +92 number turns into 03… on leaving the box, and a mobile
 * with digits missing says so underneath. It only warns: the form still saves.
 *
 * COPIED VERBATIM to the desktop app.
 */
export const PhoneInput = React.forwardRef<HTMLInputElement, React.ComponentProps<typeof Input>>(
  ({ value, onChange, onFocus, onBlur, placeholder, className, ...props }, ref) => {
    const [typing, setTyping] = React.useState(false);
    const id = React.useId();
    const problem = typing ? null : phoneProblem(String(value ?? ""));
    return (
      <div className="w-full min-w-0">
        <Input
          ref={ref}
          inputMode="tel"
          placeholder={placeholder ?? (phoneCountry() === "92" ? "0300 1234567" : undefined)}
          {...props}
          className={cn(problem && "border-warning", className)}
          aria-describedby={problem ? id : undefined}
          value={value}
          onChange={onChange}
          onFocus={(e) => { setTyping(true); onFocus?.(e); }}
          onBlur={(e) => {
            setTyping(false);
            const local = localPhone(e.target.value);
            if (local !== e.target.value) onChange?.({ ...e, target: { value: local } } as unknown as React.ChangeEvent<HTMLInputElement>);
            onBlur?.(e);
          }}
        />
        {problem && <p id={id} role="status" className="mt-1 text-xs text-muted-foreground">{problem} Please check it.</p>}
      </div>
    );
  },
);
PhoneInput.displayName = "PhoneInput";
