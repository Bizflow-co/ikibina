"use client";
// Bar and doughnut charts with Chart.js. Bars rise and the doughnut sweeps round
// when they load; people who ask for less motion get a still chart. A hidden table
// gives screen readers the same numbers.
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  DoughnutController,
  Legend,
  LinearScale,
  Tooltip,
} from "chart.js";
import { useEffect, useRef } from "react";
import { formatRWF } from "@/lib/format";
import styles from "./Chart.module.css";

ChartJS.register(BarController, BarElement, CategoryScale, LinearScale, DoughnutController, ArcElement, Tooltip, Legend);

/** Colour names from globals.css, so charts follow the same palette. */
export type ChartColor = "primary" | "accent" | "success-fill" | "pending-fill" | "danger" | "purple-fill" | "muted";

export interface ChartSeries {
  label: string;
  data: number[];
  color: ChartColor;
}

/** Axis labels may use K and M (docs/DESIGN.md §3); tooltips show the full amount. */
function shortRwf(v: number): string {
  if (Math.abs(v) >= 1_000_000) return `${Number((v / 1_000_000).toFixed(1))}M`;
  if (Math.abs(v) >= 1_000) return `${Math.round(v / 1_000)}K`;
  return String(v);
}

function cssColor(name: ChartColor): string {
  return getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim() || "#64748b";
}

export function Chart({
  kind,
  labels,
  series,
  title,
  height = 280,
  sliceColors,
}: {
  kind: "bar" | "doughnut";
  labels: string[];
  series: ChartSeries[];
  /** What the chart shows, for screen readers. */
  title: string;
  height?: number;
  /** Doughnut only: one colour per slice. */
  sliceColors?: ChartColor[];
}) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvas.current) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const text = cssColor("muted");
    const font = { family: getComputedStyle(document.body).fontFamily, size: 13 };
    const name = (label: string | undefined) => (label ? `${label}: ` : "");

    const chart =
      kind === "bar"
        ? new ChartJS(canvas.current, {
            type: "bar",
            data: {
              labels,
              datasets: series.map((s) => ({
                label: s.label,
                data: s.data,
                backgroundColor: cssColor(s.color),
                borderRadius: 6,
                maxBarThickness: 40,
              })),
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              animation: still ? false : { duration: 900, easing: "easeOutQuart", delay: (c) => c.dataIndex * 40 },
              plugins: {
                legend: { display: series.length > 1, labels: { color: text, font, boxWidth: 14 } },
                tooltip: { callbacks: { label: (c) => name(c.dataset.label) + formatRWF(c.parsed.y ?? 0) } },
              },
              scales: {
                x: { grid: { display: false }, ticks: { color: text, font } },
                y: { beginAtZero: true, ticks: { color: text, font, callback: (v) => shortRwf(Number(v)) } },
              },
            },
          })
        : new ChartJS(canvas.current, {
            type: "doughnut",
            data: {
              labels,
              datasets: series.map((s) => ({
                label: s.label,
                data: s.data,
                backgroundColor: (sliceColors ?? []).map(cssColor),
                borderWidth: 2,
                borderColor: "#fff",
              })),
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              cutout: "62%",
              animation: still ? false : { duration: 1000, easing: "easeOutQuart", animateRotate: true },
              plugins: {
                legend: { position: "bottom", labels: { color: text, font, boxWidth: 14, padding: 12 } },
                tooltip: { callbacks: { label: (c) => `${c.label}: ${formatRWF(c.parsed)}` } },
              },
            },
          });
    return () => chart.destroy();
  }, [kind, labels, series, sliceColors]);

  return (
    <figure className={styles.figure}>
      <div className={styles.canvasBox} style={{ height }}>
        <canvas ref={canvas} role="img" aria-label={title} />
      </div>
      <table className="visually-hidden">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col" />
            {series.map((s) => (
              <th key={s.label} scope="col">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((l, i) => (
            <tr key={l}>
              <th scope="row">{l}</th>
              {series.map((s) => (
                <td key={s.label}>{formatRWF(s.data[i] ?? 0)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
