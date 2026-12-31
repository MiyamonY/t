import { useEffect, useState } from "react";
import type { Chart, Range, Ticker } from "../shared/api.ts";
import { fetchChart } from "./api.ts";
import {
  formatFetchedAt,
  formatPercent,
  formatPrice,
  formatSigned,
  formatTime,
  RangeLabels,
} from "./format.ts";
import PriceChart from "./PriceChart.tsx";

type Props = {
  ticker: Ticker;
  range: Range;
  onDelete: (symbol: string) => void;
};

/** 基準の値からの騰落 */
function Change({ chart }: { chart: Chart }) {
  const diff = chart.price - chart.basePrice;
  const direction = diff > 0 ? "up" : diff < 0 ? "down" : "flat";
  const mark = { up: "▲ ", down: "▼ ", flat: "" }[direction];
  return (
    <p className={`change ${direction}`}>
      {`${mark}${formatSigned(diff)} (${formatPercent(diff / chart.basePrice)})`}
      <span>{chart.range === "1d" ? "前日比" : RangeLabels[chart.range]}</span>
    </p>
  );
}

function PriceTable({ chart }: { chart: Chart }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>数値で見る</summary>
      {open && (
        <div className="table" tabIndex={0} role="group" aria-label={`${chart.symbol} の株価一覧`}>
          <table>
            <thead>
              <tr>
                <th scope="col">日時</th>
                <th scope="col">株価</th>
              </tr>
            </thead>
            <tbody>
              {chart.points.toReversed().map((point) => (
                <tr key={point.time}>
                  <td>{formatTime(point.time, chart.range)}</td>
                  <td>{formatPrice(point.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}

function TickerCard({ ticker, range, onDelete }: Props) {
  const { symbol, name } = ticker;
  const [chart, setChart] = useState<Chart | null>(null);
  const [failure, setFailure] = useState<{ range: Range; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchChart(symbol, range, controller.signal).then(
      (next) => {
        if (controller.signal.aborted) return;
        setChart(next);
        setFailure(null);
      },
      (error: Error) => {
        if (!controller.signal.aborted) setFailure({ range, message: error.message });
      },
    );
    return () => controller.abort();
  }, [symbol, range, attempt]);

  // 別の期間で起きたエラーは表示しない
  const error = failure?.range === range ? failure.message : null;
  const hasPoints = chart !== null && chart.points.length > 1;

  return (
    <article className="card" aria-busy={!error && chart?.range !== range}>
      <header>
        <div className="title">
          <h2>{symbol}</h2>
          <p>{name}</p>
        </div>
        <button
          type="button"
          className="delete"
          aria-label={`${symbol} を削除`}
          title="削除"
          onClick={() => onDelete(symbol)}
        >
          ×
        </button>
      </header>
      {error ? (
        <div className="message" role="alert">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => {
              setFailure(null);
              setAttempt((n) => n + 1);
            }}
          >
            再試行
          </button>
        </div>
      ) : hasPoints ? (
        <div className={chart.range === range ? "content" : "content stale"}>
          <p className="price">
            {formatPrice(chart.price)}
            <span>{formatFetchedAt(chart.fetchedAt)} 取得</span>
          </p>
          <Change chart={chart} />
          <PriceChart chart={chart} />
          <PriceTable chart={chart} />
        </div>
      ) : (
        <p className="message">{chart ? "この期間の株価がありません" : "読み込み中…"}</p>
      )}
    </article>
  );
}

export default TickerCard;
