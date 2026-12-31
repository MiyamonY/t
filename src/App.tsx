import { type ChangeEvent, type SubmitEvent, useEffect, useState } from "react";
import { type Range, Ranges, type Ticker } from "../shared/api.ts";
import {
  addTicker,
  deleteTicker,
  fetchTickers,
  fetchUsdJpy,
  importHoldings,
  updateHeld,
} from "./api.ts";
import { formatRate, RangeLabels } from "./format.ts";
import { parseHoldingsCsv } from "./holdingsCsv.ts";
import TickerCard from "./TickerCard.tsx";

const toMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

function App() {
  const [tickers, setTickers] = useState<Ticker[] | null>(null);
  const [range, setRange] = useState<Range>("1y");
  const [usdJpy, setUsdJpy] = useState<number | null>(null);
  const [input, setInput] = useState("");
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchTickers().then(setTickers, (reason) => setError(toMessage(reason)));
  }, []);

  const hasHoldings = tickers?.some((ticker) => ticker.holding) ?? false;
  useEffect(() => {
    if (!hasHoldings) return;
    fetchUsdJpy().then(setUsdJpy, (reason) =>
      setError(`円換算を表示できません: ${toMessage(reason)}`),
    );
  }, [hasHoldings]);

  const add = async (event: SubmitEvent) => {
    event.preventDefault();
    setAdding(true);
    setError(null);
    try {
      const added = await addTicker(input.trim());
      setTickers((current) =>
        current?.some((ticker) => ticker.symbol === added.symbol)
          ? current
          : [...(current ?? []), added],
      );
      setInput("");
    } catch (reason) {
      setError(toMessage(reason));
    } finally {
      setAdding(false);
    }
  };

  const importCsv = async (event: ChangeEvent<HTMLInputElement>) => {
    const { files } = event.target;
    const file = files?.[0];
    if (!file) return;
    setImporting(true);
    setError(null);
    setNotice(null);
    try {
      const holdings = parseHoldingsCsv(await file.arrayBuffer());
      setTickers(await importHoldings(holdings));
      setNotice(`${holdings.length} 銘柄の保有株を取り込みました`);
    } catch (reason) {
      setError(toMessage(reason));
    } finally {
      setImporting(false);
    }
  };

  const changeHeld = async (symbol: string, held: boolean) => {
    setError(null);
    try {
      const updated = await updateHeld(symbol, held);
      setTickers(
        (current) =>
          current?.map((ticker) => (ticker.symbol === updated.symbol ? updated : ticker)) ?? null,
      );
    } catch (reason) {
      setError(toMessage(reason));
    }
  };

  const remove = async (symbol: string) => {
    setError(null);
    try {
      await deleteTicker(symbol);
      setTickers((current) => current?.filter((ticker) => ticker.symbol !== symbol) ?? null);
    } catch (reason) {
      setError(toMessage(reason));
    }
  };

  const section = (title: string, held: boolean) => {
    const cards = (tickers ?? [])
      .filter((ticker) => ticker.held === held)
      .map((ticker) => (
        <TickerCard
          key={ticker.symbol}
          ticker={ticker}
          range={range}
          usdJpy={usdJpy}
          onHeldChange={(symbol, next) => void changeHeld(symbol, next)}
          onDelete={(symbol) => void remove(symbol)}
        />
      ));
    // ティッカーと重ならない key にする
    return cards.length > 0
      ? [
          <h2 key={`section:${title}`}>
            {title}
            {held && hasHoldings && usdJpy !== null && <span>{formatRate(usdJpy)}</span>}
          </h2>,
          ...cards,
        ]
      : [];
  };

  return (
    <main>
      <h1>米国株チャート</h1>
      <div className="toolbar">
        <fieldset className="ranges">
          <legend>期間</legend>
          {Ranges.map((value) => (
            <label key={value}>
              <input
                type="radio"
                name="range"
                checked={range === value}
                onChange={() => setRange(value)}
              />
              {RangeLabels[value]}
            </label>
          ))}
        </fieldset>
        <form onSubmit={(event) => void add(event)}>
          <input
            aria-label="ティッカー"
            placeholder="ティッカー(例: AAPL)"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            required
          />
          <button type="submit" disabled={adding || !input.trim()}>
            {adding ? "追加中…" : "追加"}
          </button>
        </form>
        <label className="import">
          <input
            // 同じファイルをもう一度選べるよう、取り込むたびに作り直す
            key={String(importing)}
            type="file"
            accept=".csv,text/csv"
            disabled={importing}
            onChange={(event) => void importCsv(event)}
          />
          {importing ? "取り込み中…" : "保有株の CSV を取り込む"}
        </label>
      </div>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {tickers?.length === 0 && (
        <p className="message">ティッカーを追加すると、ここに株価が表示されます</p>
      )}
      {/* 保有状態を変えてもカードを作り直さないよう、見出しとカードを同じ階層に並べる */}
      <div className="cards">
        {[...section("保有中", true), ...section("保有していない", false)]}
      </div>
    </main>
  );
}

export default App;
