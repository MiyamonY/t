import { useEffect, useState } from "react";
import type { Chart, ChartWithHigh, Eps, Holding, Range, Ticker } from "../shared/api.ts";
import { fetchChart, fetchEps } from "./api.ts";
import {
  formatFetchedAt,
  formatPercent,
  formatEps,
  formatPer,
  formatPrice,
  formatShares,
  formatSignedYen,
  formatSigned,
  RangeLabels,
} from "./format.ts";
import PriceChart from "./PriceChart.tsx";

type Props = {
  ticker: Ticker;
  range: Range;
  /** 1 米ドルあたりの円。取得できていなければ null */
  usdJpy: number | null;
  onHeldChange: (symbol: string, held: boolean) => void;
  onDelete: (symbol: string) => void;
};

const directionOf = (diff: number) => (diff > 0 ? "up" : diff < 0 ? "down" : "flat");
const Marks = { up: "▲ ", down: "▼ ", flat: "" };
/** base に対する増減の割合 */
const ratio = (diff: number, base: number) => (base > 0 ? ` (${formatPercent(diff / base)})` : "");

/** 基準の値からの騰落 */
function Change({ chart }: { chart: Chart }) {
  const diff = chart.price - chart.basePrice;
  const direction = directionOf(diff);
  return (
    <p className={`change ${direction}`}>
      {`${Marks[direction]}${formatSigned(diff)}${ratio(diff, chart.basePrice)}`}
      <span>{chart.range === "1d" ? "前日比" : RangeLabels[chart.range]}</span>
    </p>
  );
}

type PositionProps = { holding: Holding; price: number; usdJpy: number | null };

/** 保有数量・取得単価・評価損益。円は今のレートで換算する */
function Position({ holding, price, usdJpy }: PositionProps) {
  const { shares, averageCost } = holding;
  const profit = shares * (price - averageCost);
  const direction = directionOf(profit);
  return (
    <div className="position">
      <dl className="valuation">
        <div>
          <dt>保有</dt>
          <dd>{formatShares(shares)}</dd>
        </div>
        <div>
          <dt>取得単価</dt>
          <dd>{formatPrice(averageCost)}</dd>
        </div>
        <div>
          <dt>評価額</dt>
          <dd>{formatPrice(shares * price)}</dd>
        </div>
      </dl>
      <p className={`profit ${direction}`}>
        <span>評価損益</span>
        <strong>
          {Marks[direction]}
          {/* 為替レートを取得できないときは、割合だけを表示する */}
          {usdJpy !== null && formatSignedYen(profit * usdJpy)}
          {ratio(profit, shares * averageCost)}
        </strong>
      </p>
    </div>
  );
}

/** PER と EPS。price は今の株価 */
function Valuation({ symbol, price }: { symbol: string; price: number }) {
  const [state, setState] = useState<Eps | "loading" | "failed">("loading");

  useEffect(() => {
    const controller = new AbortController();
    fetchEps(symbol, controller.signal).then(
      (next) => !controller.signal.aborted && setState(next),
      () => !controller.signal.aborted && setState("failed"),
    );
    return () => controller.abort();
  }, [symbol]);

  if (state === "loading") return <p className="valuation">PER・EPS を読み込み中…</p>;
  if (state === "failed") return <p className="valuation">PER・EPS を取得できませんでした</p>;

  const { eps } = state;
  return (
    <dl className="valuation">
      <div>
        <dt>PER</dt>
        {/* 赤字のときは PER に意味がない */}
        <dd>{eps !== null && eps > 0 ? formatPer(price / eps) : "—"}</dd>
      </div>
      <div>
        <dt>EPS</dt>
        <dd>{eps === null ? "—" : formatEps(eps)}</dd>
      </div>
    </dl>
  );
}

function TickerCard({ ticker, range, usdJpy, onHeldChange, onDelete }: Props) {
  const { symbol, name, held, holding } = ticker;
  const [chart, setChart] = useState<ChartWithHigh | null>(null);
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
          <h3>{symbol}</h3>
          <p>{name}</p>
        </div>
        <label className="held">
          <input
            type="checkbox"
            checked={held}
            onChange={(event) => onHeldChange(symbol, event.target.checked)}
          />
          保有中
        </label>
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
          <Valuation symbol={symbol} price={chart.price} />
          {holding && <Position holding={holding} price={chart.price} usdJpy={usdJpy} />}
          <PriceChart chart={chart} averageCost={holding?.averageCost ?? null} />
        </div>
      ) : (
        <p className="message">{chart ? "この期間の株価がありません" : "読み込み中…"}</p>
      )}
    </article>
  );
}

export default TickerCard;
