"use client";

interface SeriesSpec {
  label: string;
  color: string;
  values: number[];
  dashed?: boolean;
}

interface ScientificChartProps {
  title: string;
  xLabel: string;
  yLabel: string;
  xValues: number[];
  series: SeriesSpec[];
  shadedRangeX?: [number, number] | null;
  shadedLabel?: string;
  height?: number;
}

export default function ScientificChart({
  title,
  xLabel,
  yLabel,
  xValues,
  series,
  shadedRangeX,
  shadedLabel,
  height = 230,
}: ScientificChartProps) {
  if (!xValues.length || !series.length) return null;

  const W = 680;
  const H = height;
  const padL = 52;
  const padR = 18;
  const padT = 26;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xMin = Math.min(...xValues);
  const xMax = Math.max(...xValues);
  const allY = series.flatMap((s) => s.values);
  let yMin = Math.min(...allY);
  let yMax = Math.max(...allY);
  if (Math.abs(yMax - yMin) < 1e-6) {
    yMin -= 1;
    yMax += 1;
  } else {
    const pad = (yMax - yMin) * 0.08;
    yMin -= pad;
    yMax += pad;
  }

  const sx = (x: number) => padL + ((x - xMin) / Math.max(1e-9, xMax - xMin)) * plotW;
  const sy = (y: number) => padT + plotH - ((y - yMin) / Math.max(1e-9, yMax - yMin)) * plotH;

  const yTicks = [yMin, (yMin + yMax) / 2, yMax];
  const xTicks = [xMin, (xMin + xMax) / 2, xMax];

  return (
    <div className="sr-panel rounded-xl p-3.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="font-display text-xs font-semibold tracking-wide text-[var(--text-primary)]">
          {title}
        </span>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)]">
          {series.map((s) => (
            <span key={s.label} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2 w-3 rounded-sm"
                style={{ backgroundColor: s.color }}
              />
              {s.label}
            </span>
          ))}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label={title}
      >
        {shadedRangeX && (
          <g>
            <rect
              x={sx(Math.max(xMin, shadedRangeX[0]))}
              y={padT}
              width={Math.max(
                0,
                sx(Math.min(xMax, shadedRangeX[1])) - sx(Math.max(xMin, shadedRangeX[0])),
              )}
              height={plotH}
              fill="rgba(232, 145, 60, 0.14)"
            />
            {shadedLabel && (
              <text
                x={(sx(shadedRangeX[0]) + sx(shadedRangeX[1])) / 2}
                y={padT + 14}
                textAnchor="middle"
                fontSize="10"
                fill="var(--accent-amber)"
              >
                {shadedLabel}
              </text>
            )}
          </g>
        )}

        {yTicks.map((yt, i) => (
          <g key={i}>
            <line
              x1={padL}
              y1={sy(yt)}
              x2={W - padR}
              y2={sy(yt)}
              stroke="var(--border-subtle)"
              strokeDasharray="3 3"
            />
            <text
              x={padL - 7}
              y={sy(yt) + 3}
              textAnchor="end"
              fontSize="10"
              fill="var(--text-muted)"
            >
              {yt.toFixed(2)}
            </text>
          </g>
        ))}

        {xTicks.map((xt, i) => (
          <text
            key={i}
            x={sx(xt)}
            y={H - 12}
            textAnchor="middle"
            fontSize="10"
            fill="var(--text-muted)"
          >
            {xt.toFixed(1)}
          </text>
        ))}

        <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="var(--border-subtle)" />
        <line
          x1={padL}
          y1={padT + plotH}
          x2={W - padR}
          y2={padT + plotH}
          stroke="var(--border-subtle)"
        />

        {series.map((s) => {
          const pts = xValues
            .map((xv, idx) => `${sx(xv).toFixed(1)},${sy(s.values[idx] ?? 0).toFixed(1)}`)
            .join(" ");
          return (
            <polyline
              key={s.label}
              fill="none"
              stroke={s.color}
              strokeWidth="2"
              strokeDasharray={s.dashed ? "5 4" : undefined}
              points={pts}
            />
          );
        })}

        <text
          x={padL + plotW / 2}
          y={H - 1}
          textAnchor="middle"
          fontSize="10"
          fill="var(--text-muted)"
        >
          {xLabel}
        </text>
        <text
          x={12}
          y={padT + plotH / 2}
          textAnchor="middle"
          fontSize="10"
          fill="var(--text-muted)"
          transform={`rotate(-90 12 ${padT + plotH / 2})`}
        >
          {yLabel}
        </text>
      </svg>
    </div>
  );
}
