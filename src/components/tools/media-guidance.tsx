"use client";

import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";

const wrap = "min-w-0 text-sm leading-snug [overflow-wrap:anywhere]";

export function InputGuidance({ children }: { children: ReactNode }) {
  return <p className={wrap + " text-orange-800 dark:text-orange-300"}>{children}</p>;
}

export function InlineValidationMessage({ id, children }: { id?: string; children: ReactNode }) {
  return <span id={id} role="alert" className={wrap + " text-[var(--error)] dark:text-red-300"}>{children}</span>;
}

export function SuccessFeedback({ children }: { children: ReactNode }) {
  return <p role="status" className={wrap + " text-[var(--success)] dark:text-green-300"}>{children}</p>;
}

// Keep native min/max/step checks and form submission behavior, including Enter.
export function GuidedInput({ error, optional, ...props }: ComponentProps<"input"> & {
  error?: string; optional?: boolean;
}) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const touched = useRef(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const input = ref.current!;
    input.setCustomValidity(error || "");
    const reason = !touched.current && input.validity.valueMissing && !error ? "" : input.validationMessage;
    if (!reason || input !== document.activeElement) {
      setMessage(reason);
      return;
    }
    setMessage("");
    const timer = setTimeout(() => setMessage(reason), 450);
    return () => clearTimeout(timer);
  }, [props.value, props.min, props.max, props.step, error, optional]);
  return <>
    <input {...props} ref={ref} onInput={() => { touched.current = true; }} required={!optional}
      aria-invalid={message ? true : undefined} aria-describedby={message ? id : undefined}
      onBlur={e => setMessage(e.currentTarget.validationMessage)}
      onInvalid={e => setMessage(e.currentTarget.validationMessage)} />
    {message && <InlineValidationMessage id={id}>{message}</InlineValidationMessage>}
  </>;
}

export function segment(start: string, end: string, duration: number, blankEnd = false) {
  const s = Number(start), e = blankEnd && !end ? duration : Number(end);
  const startError = !start || !Number.isFinite(s) || s < 0 || s >= duration
    ? "Enter a start time from 0 to just before " + duration + " seconds." : "";
  const endError = (!end && !blankEnd) || !Number.isFinite(e) || e < 0 ? "Enter a non-negative end time."
    : e > duration ? "Enter an end time of " + duration + " seconds or less."
    : !startError && e <= s ? "End time must be greater than start time." : "";
  return { startError, endError, length: startError || endError ? undefined : e - s };
}

export function MediaDurationDisplay({ duration, audio, length, expected }: {
  duration: number; audio?: boolean; length?: number; expected?: number;
}) {
  const display = (seconds: number) => Number(seconds.toPrecision(6));
  return <p className={wrap + " tabular-nums"} aria-live="polite">
    {audio ? "Audio" : "Video"} duration: {duration} s
    {length !== undefined && <> · Selected: {display(length)} s</>}
    {expected !== undefined && Number.isFinite(expected) && expected > 0 && <> · Expected output: ≈ {display(expected)} s</>}
  </p>;
}

export function RecommendedRangeHint({ duration, apply }: { duration: number; apply: () => void }) {
  const end = Math.min(duration, 10);
  return <div className="grid min-w-0 gap-2">
    <InputGuidance>For smaller GIFs and faster conversion, try {end <= 3 ? "up to " + end : "3–" + end} seconds at 8 fps and 320 px wide.</InputGuidance>
    <button type="button" className="btn btn-soft justify-self-start whitespace-normal px-3 py-2" onClick={apply}>Use recommended settings</button>
  </div>;
}
