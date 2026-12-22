"use client";
// A number that counts up from 0 when the page opens. The server sends the final
// value, so it is right even before JavaScript runs. People who ask for less motion
// see the final value at once. Screen readers always get the final value.
import { useEffect, useState } from "react";
import { formatRWF } from "@/lib/format";

const DURATION_MS = 900;

export type CountFormat = "rwf" | "number";

function show(value: number, format: CountFormat): string {
  return format === "rwf" ? formatRWF(value) : value.toLocaleString("en-US");
}

export function CountUp({ value, format = "number" }: { value: number; format?: CountFormat }) {
  const [shown, setShown] = useState(value);

  useEffect(() => {
    if (value === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / DURATION_MS);
      const eased = 1 - (1 - p) ** 3;
      // Display only: the real amount is always the whole number passed in.
      setShown(p === 1 ? value : Math.round(value * eased));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return (
    <>
      <span aria-hidden="true">{show(shown, format)}</span>
      <span className="visually-hidden">{show(value, format)}</span>
    </>
  );
}
