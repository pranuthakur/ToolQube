"use client";

import { Field } from "./expansion-shared";
import { Control, type Input } from "./mission-550-shared";
import { GuidedInput } from "./media-guidance";

export function MediaControl({ field, value, change, error }: {
  field: Input; value: string; change: (value: string) => void; error?: string;
}) {
  if (field.type !== "number" && field.name !== "times") return <Control field={field} value={value} change={change} />;
  return <Field label={field.label}>
    <GuidedInput className="input w-full min-w-0" type={field.type ?? "text"} maxLength={field.limit}
      min={field.min} max={field.max} step={field.step ?? "any"} error={error}
      value={value} onChange={event => change(event.target.value)} />
  </Field>;
}
