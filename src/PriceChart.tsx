import { type KeyboardEvent, type PointerEvent, useCallback, useState } from "react";
import type { Chart } from "../shared/api.ts";
import { formatAxisTime, formatPrice, formatTime, RangeLabels } from "./format.ts";

const Height = 200;
// 取得単価を含めると縦軸の幅がこの倍率より広がるときは、値動きが潰れるため範囲に含めない
const MaxStretch = 4;
const Margin = { top: 10, right: 8, bottom: 24, left: 52 };
const PlotBottom = Height - Margin.bottom;

/** min〜max に収まる、切りのよい目盛り */
const niceTicks = (min: number, max: number) => {
  const rough = (max - min) / 5;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 5].find((n) => n * magnitude >= rough) ?? 10) * magnitude;
  const first = Math.ceil(min / step);
  const count = Math.floor(max / step) - first + 1;
  const digits = Math.max(0, -Math.floor(Math.log10(step)));
  return Array.from({ length: count }, (_, i) => {
    const value = (first + i) * step;
    return {
      value,
      label: value.toLocaleString("ja-JP", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }),
    };
  });
};

type Props = {
  chart: Chart;
  /** 平均取得単価。保有していなければ null */
  averageCost: number | null;
};

function PriceChart({ chart, averageCost }: Props) {
  const { points, range, symbol } = chart;
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);

  const containerRef = useCallback((element: HTMLDivElement) => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const last = points.length - 1;
  const prices = points.map((point) => point.price);
  const priceLow = Math.min(...prices);
  const priceHigh = Math.max(...prices);
  const costFits =
    averageCost !== null &&
    Math.max(priceHigh, averageCost) - Math.min(priceLow, averageCost) <=
      (priceHigh - priceLow) * MaxStretch;
  const low = costFits ? Math.min(priceLow, averageCost) : priceLow;
  const high = costFits ? Math.max(priceHigh, averageCost) : priceHigh;
  // 値動きがないときに幅が 0 にならないようにする
  const padding = (high - low) * 0.06 || high * 0.01 || 1;
  const min = low - padding;
  const max = high + padding;

  // 夜間や休場日で線が途切れないよう、時刻ではなく順番で等間隔に並べる
  const plotWidth = Math.max(0, width - Margin.left - Margin.right);
  const x = (index: number) => Margin.left + (index / last) * plotWidth;
  const y = (price: number) =>
    Margin.top + ((max - price) / (max - min)) * (PlotBottom - Margin.top);

  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.price)}`).join("");
  const area = `${line}L${x(last)},${PlotBottom}L${x(0)},${PlotBottom}Z`;
  const timeTicks = [0, 1, 2, 3].map((i) => Math.round((last * i) / 3));

  const costY =
    averageCost === null
      ? 0
      : costFits
        ? y(averageCost)
        : averageCost > max
          ? Margin.top
          : PlotBottom;
  const costLabelY = costY < Margin.top + 16 ? costY + 14 : costY - 6;

  // 期間の切り替えで点が減ることがあるため、範囲内に収める
  const activeIndex = active === null ? null : Math.min(active, last);
  const activePoint = activeIndex === null ? null : points[activeIndex];

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (plotWidth === 0) return;
    const offset = event.clientX - event.currentTarget.getBoundingClientRect().left - Margin.left;
    setActive(Math.min(last, Math.max(0, Math.round((offset / plotWidth) * last))));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (step === 0) return;
    event.preventDefault();
    setActive(Math.min(last, Math.max(0, (activeIndex ?? last) + step)));
  };

  return (
    <div
      ref={containerRef}
      className="chart"
      role="group"
      aria-label={`${symbol} の${RangeLabels[range]}の株価。左右キーで値を確認`}
      tabIndex={0}
      onPointerMove={onPointerMove}
      onPointerDown={onPointerMove}
      onPointerLeave={() => setActive(null)}
      onFocus={() => setActive((current) => current ?? last)}
      onBlur={() => setActive(null)}
      onKeyDown={onKeyDown}
    >
      {width > 0 && (
        <svg width={width} height={Height} aria-hidden="true">
          {niceTicks(min, max).map((tick) => (
            <g key={tick.value}>
              <line
                className="grid"
                x1={Margin.left}
                x2={width - Margin.right}
                y1={y(tick.value)}
                y2={y(tick.value)}
              />
              <text x={Margin.left - 8} y={y(tick.value)} dy="0.32em" textAnchor="end">
                {tick.label}
              </text>
            </g>
          ))}
          {timeTicks.map((index, i) => (
            <text
              key={i}
              x={x(index)}
              y={Height - 6}
              textAnchor={i === 0 ? "start" : i === 3 ? "end" : "middle"}
            >
              {formatAxisTime(points[index].time, range)}
            </text>
          ))}
          <path className="area" d={area} />
          {averageCost !== null && costFits && (
            <line
              className="cost"
              x1={Margin.left}
              x2={width - Margin.right}
              y1={costY}
              y2={costY}
            />
          )}
          <path className="line" d={line} />
          {averageCost !== null && (
            <text className="cost-label" x={Margin.left + 6} y={costLabelY}>
              {`取得 ${formatPrice(averageCost)}${costFits ? "" : averageCost > max ? " ↑" : " ↓"}`}
            </text>
          )}
          {activeIndex !== null && activePoint && (
            <>
              <line
                className="crosshair"
                x1={x(activeIndex)}
                x2={x(activeIndex)}
                y1={Margin.top}
                y2={PlotBottom}
              />
              <circle className="dot" cx={x(activeIndex)} cy={y(activePoint.price)} r={5} />
            </>
          )}
        </svg>
      )}
      {activeIndex !== null && activePoint && (
        <div
          className="tooltip"
          role="status"
          style={
            activeIndex > last / 2
              ? { right: width - x(activeIndex) + 12 }
              : { left: x(activeIndex) + 12 }
          }
        >
          <strong>{formatPrice(activePoint.price)}</strong>
          <span>{formatTime(activePoint.time, range)}</span>
        </div>
      )}
    </div>
  );
}

export default PriceChart;
