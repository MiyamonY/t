import { type KeyboardEvent, type PointerEvent, useCallback, useState } from "react";
import type { ChartWithHigh } from "../shared/api.ts";
import { priceScale } from "../shared/priceScale.ts";
import { formatAxisTime, formatPrice, formatTime, RangeLabels } from "./format.ts";

const Height = 200;
const Margin = { top: 16, right: 8, bottom: 24, left: 52 };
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
  chart: ChartWithHigh;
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
  // 保存した後に更新された最高値は、今の株価から補う
  const high =
    chart.allTimeHigh === null ? null : Math.max(chart.allTimeHigh, chart.price, ...prices);
  // 文字が重ならないよう、左右に分ける
  const references = [
    { label: "取得", price: averageCost, onRight: false },
    { label: "最高値", price: high, onRight: true },
  ].flatMap(({ price, ...rest }) => (price === null ? [] : [{ ...rest, price }]));
  const { min, max } = priceScale(
    prices,
    references.map((reference) => reference.price),
  );

  // 夜間や休場日で線が途切れないよう、時刻ではなく順番で等間隔に並べる
  const plotWidth = Math.max(0, width - Margin.left - Margin.right);
  const x = (index: number) => Margin.left + (index / last) * plotWidth;
  const y = (price: number) =>
    Margin.top + ((max - price) / (max - min)) * (PlotBottom - Margin.top);

  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.price)}`).join("");
  const area = `${line}L${x(last)},${PlotBottom}L${x(0)},${PlotBottom}Z`;
  const timeTicks = [0, 1, 2, 3].map((i) => Math.round((last * i) / 3));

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
          {references
            .filter(({ price }) => price >= min && price <= max)
            .map(({ label, price }) => (
              <line
                key={label}
                className="reference"
                x1={Margin.left}
                x2={width - Margin.right}
                y1={y(price)}
                y2={y(price)}
              />
            ))}
          <path className="line" d={line} />
          {references.map(({ label, price, onRight }) => (
            <text
              key={label}
              className="reference-label"
              x={onRight ? width - Margin.right - 6 : Margin.left + 6}
              // 範囲の外にあるときは、その方向の端に置く
              y={y(Math.min(max, Math.max(min, price))) - 6}
              textAnchor={onRight ? "end" : "start"}
            >
              {`${label} ${formatPrice(price)}${price > max ? " ↑" : price < min ? " ↓" : ""}`}
            </text>
          ))}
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
