"use client";

import { useEffect, useId, useRef, useState } from "react";

export type TrendPoint = { label: string; value: number | null };

const DEFAULT_WIDTH = 320;
const HEIGHT = 150;
const PAD = { top: 12, right: 14, bottom: 22, left: 30 };

function niceMax(value: number): number {
  if (value <= 4) return 4;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((candidate) => candidate * magnitude >= value) ?? 10;
  return step * magnitude;
}

/**
 * One measure over time as a thin line with point markers. Hovering (or focusing) a week shows
 * its exact value; a visually hidden table carries the same data for assistive technology.
 */
export function TrendChart({
  title,
  points,
  max,
  unit = "",
}: {
  title: string;
  points: TrendPoint[];
  max?: number;
  unit?: string;
}) {
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  const hasData = points.some((point) => point.value !== null);
  // The drawing is sized to the pixels it actually occupies, so labels stay at their real font size.
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0) setWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasData]);
  const defined = points
    .map((point, index) => ({ ...point, index }))
    .filter((point): point is { label: string; value: number; index: number } => point.value !== null);
  const top = max ?? niceMax(Math.max(1, ...defined.map((point) => point.value)));
  const innerWidth = width - PAD.left - PAD.right;
  const innerHeight = HEIGHT - PAD.top - PAD.bottom;
  const x = (index: number) =>
    PAD.left + (points.length <= 1 ? innerWidth / 2 : (index / (points.length - 1)) * innerWidth);
  const y = (value: number) => PAD.top + innerHeight - (value / top) * innerHeight;
  const path = defined
    .map((point, i) => `${i === 0 ? "M" : "L"}${x(point.index).toFixed(1)},${y(point.value).toFixed(1)}`)
    .join(" ");
  const last = defined[defined.length - 1];
  const activePoint = active !== null ? defined.find((point) => point.index === active) : undefined;
  const format = (value: number) => `${Number.isInteger(value) ? value : value.toFixed(1)}${unit}`;

  function onMove(event: React.PointerEvent<SVGSVGElement>) {
    if (defined.length === 0) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const position = ((event.clientX - bounds.left) / bounds.width) * width;
    const nearest = defined.reduce((best, point) =>
      Math.abs(x(point.index) - position) < Math.abs(x(best.index) - position) ? point : best,
    );
    setActive(nearest.index);
  }

  return (
    <figure className="relative">
      <figcaption id={id} className="mb-1 flex items-baseline justify-between text-[13px]">
        <span className="font-medium">{title}</span>
        <span className="tabular text-muted-foreground">
          {last ? `${format(last.value)} now` : "No data yet"}
        </span>
      </figcaption>
      {defined.length === 0 ? (
        <p className="border-border text-muted-foreground flex h-[150px] items-center justify-center rounded-md border border-dashed text-xs">
          Recorded weekly once there is something to measure.
        </p>
      ) : (
        <>
          <div ref={frame}>
            <svg
              viewBox={`0 0 ${width} ${HEIGHT}`}
              width={width}
              height={HEIGHT}
              className="block max-w-full touch-none"
              role="img"
              aria-labelledby={id}
              onPointerMove={onMove}
              onPointerLeave={() => setActive(null)}
            >
              {[0, 0.5, 1].map((fraction) => (
                <g key={fraction}>
                  <line
                    x1={PAD.left}
                    x2={width - PAD.right}
                    y1={y(top * fraction)}
                    y2={y(top * fraction)}
                    stroke="var(--border)"
                    strokeWidth={1}
                  />
                  <text
                    x={PAD.left - 6}
                    y={y(top * fraction) + 3}
                    textAnchor="end"
                    className="fill-[var(--subtle-foreground)] text-[10px]"
                  >
                    {format(top * fraction)}
                  </text>
                </g>
              ))}
              {points.map((point, index) =>
                index === 0 || index === points.length - 1 ? (
                  <text
                    key={point.label}
                    x={x(index)}
                    y={HEIGHT - 6}
                    textAnchor={points.length === 1 ? "middle" : index === 0 ? "start" : "end"}
                    className="fill-[var(--subtle-foreground)] text-[10px]"
                  >
                    {point.label}
                  </text>
                ) : null,
              )}
              {activePoint ? (
                <line
                  x1={x(activePoint.index)}
                  x2={x(activePoint.index)}
                  y1={PAD.top}
                  y2={PAD.top + innerHeight}
                  stroke="var(--border-strong)"
                  strokeWidth={1}
                />
              ) : null}
              <path
                d={path}
                fill="none"
                stroke="var(--series-1)"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {defined.map((point) => (
                <circle
                  key={point.index}
                  cx={x(point.index)}
                  cy={y(point.value)}
                  r={activePoint?.index === point.index || defined.length === 1 ? 4.5 : 3}
                  fill="var(--series-1)"
                  stroke="var(--surface)"
                  strokeWidth={2}
                />
              ))}
            </svg>
          </div>
          {activePoint ? (
            <div
              className="border-border bg-surface pointer-events-none absolute z-10 -translate-x-1/2 rounded-md border px-2 py-1 text-xs whitespace-nowrap shadow-sm"
              style={{ left: `${(x(activePoint.index) / width) * 100}%`, top: 14 }}
            >
              <span className="text-muted-foreground">Week of {activePoint.label}: </span>
              <span className="tabular font-medium">{format(activePoint.value)}</span>
            </div>
          ) : null}
          <table className="sr-only">
            <caption>{title} by week</caption>
            <thead>
              <tr>
                <th scope="col">Week of</th>
                <th scope="col">{title}</th>
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.label}>
                  <td>{point.label}</td>
                  <td>{point.value === null ? "No data" : format(point.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </figure>
  );
}
