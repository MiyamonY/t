import { useEffect, useState } from "react";
import { type Performance, type SectorReport, type Span, Spans } from "../shared/api.ts";
import { fetchSectorReport } from "./api.ts";
import { formatDay, formatFetchedAt, formatPercent, SpanLabels } from "./format.ts";

const directionOf = (change: number) => (change > 0 ? "up" : change < 0 ? "down" : "flat");

type RankingProps = {
  span: Span;
  /** 騰落の基準にした取引日。UNIX 時間(秒) */
  since: number;
  items: Performance[];
  /** items の数え方(セクターか業種) */
  unit: string;
  /** 比較のために並べる値動き */
  benchmark: Performance;
  /** items の名前を押したとき。なければ押せない */
  onSelect?: (symbol: string) => void;
};

/** 1 つの期間の騰落率を、高い順に並べる */
function Ranking({ span, since, items, unit, benchmark, onSelect }: RankingProps) {
  const changeOf = (item: Performance) => item.changes[span];
  const rows = [...items, benchmark].sort((a, b) => changeOf(b) - changeOf(a));
  const rising = items.filter((item) => changeOf(item) > 0).length;

  // 棒は 0 の位置から、上昇なら右、下落なら左に伸ばす
  const max = Math.max(0, ...rows.map(changeOf));
  const min = Math.min(0, ...rows.map(changeOf));
  const toPercent = (value: number) => (max > min ? (value / (max - min)) * 100 : 0);
  const zero = toPercent(-min);

  return (
    <section className="card">
      <h2>{SpanLabels[span]}</h2>
      <p className="summary">
        <strong>
          {items.length} {unit}中 {rising} が上昇
        </strong>
        {formatDay(since)} の終値から
      </p>
      <ol className="ranking">
        {rows.map((item) => {
          const change = changeOf(item);
          const width = toPercent(Math.abs(change));
          return (
            <li key={item.symbol} className={item === benchmark ? "benchmark" : undefined}>
              <span className="name">
                {onSelect && item !== benchmark ? (
                  <button type="button" onClick={() => onSelect(item.symbol)}>
                    {item.name}
                  </button>
                ) : (
                  item.name
                )}
                <small>{item.symbol}</small>
              </span>
              <span className="track" aria-hidden="true">
                <span
                  className={`bar ${directionOf(change)}`}
                  style={{ left: `${change < 0 ? zero - width : zero}%`, width: `${width}%` }}
                />
                <span className="zero" style={{ left: `${zero}%` }} />
              </span>
              <span className={`value ${directionOf(change)}`}>{formatPercent(change)}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const AllIndustries = "all";

function Report({ report }: { report: SectorReport }) {
  const { sectors, since, fetchedAt } = report;
  /** 業種を表示するセクターの symbol か AllIndustries。セクターを表示するときは null */
  const [scope, setScope] = useState<string | null>(null);

  const sector = sectors.find((item) => item.symbol === scope);
  const showsSectors = scope === null;
  const items = showsSectors
    ? sectors
    : (sector?.industries ?? sectors.flatMap((item) => item.industries));
  const benchmark = sector ?? report.benchmark;

  return (
    <>
      <div className="toolbar">
        <fieldset className="ranges">
          <legend>分類</legend>
          <label>
            <input
              type="radio"
              name="level"
              checked={showsSectors}
              onChange={() => setScope(null)}
            />
            セクター
          </label>
          <label>
            <input
              type="radio"
              name="level"
              checked={!showsSectors}
              onChange={() => setScope(AllIndustries)}
            />
            業種
          </label>
        </fieldset>
        {!showsSectors && (
          <select
            aria-label="業種を表示するセクター"
            value={scope}
            onChange={(event) => setScope(event.target.value)}
          >
            <option value={AllIndustries}>すべてのセクター</option>
            {sectors.map(({ symbol, name }) => (
              <option key={symbol} value={symbol}>
                {name}
              </option>
            ))}
          </select>
        )}
      </div>
      <p className="lead">
        {showsSectors ? "セクター名を押すと、その中の業種を表示します。" : ""}
        連動する ETF の騰落率(配当は含まない)。灰色は比較用の{benchmark.name}。
        <span>{formatFetchedAt(fetchedAt)} 取得</span>
      </p>
      <div className="rankings">
        {Spans.map((span) => (
          <Ranking
            key={span}
            span={span}
            since={since[span]}
            items={items}
            unit={showsSectors ? "セクター" : "業種"}
            benchmark={benchmark}
            onSelect={showsSectors ? setScope : undefined}
          />
        ))}
      </div>
    </>
  );
}

function SectorsPage() {
  const [report, setReport] = useState<SectorReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchSectorReport(controller.signal).then(
      (next) => {
        if (controller.signal.aborted) return;
        setReport(next);
        setError(null);
      },
      (reason: Error) => {
        if (!controller.signal.aborted) setError(reason.message);
      },
    );
    return () => controller.abort();
  }, [attempt]);

  if (error) {
    return (
      <div className="message" role="alert">
        <p>{error}</p>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setAttempt((n) => n + 1);
          }}
        >
          再試行
        </button>
      </div>
    );
  }
  return report ? <Report report={report} /> : <p className="message">読み込み中…</p>;
}

export default SectorsPage;
