import type { ImportedHolding } from "../shared/api.ts";

const Columns = {
  symbol: "ティッカー",
  name: "銘柄名",
  shares: "保有数量［株］",
  averageCost: "平均取得価額［USドル］",
};

/** 引用符で囲まれた値に対応した CSV の 1 行の分割 */
const splitRow = (line: string) =>
  [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((match) =>
    (match[1]?.replaceAll('""', '"') ?? match[2]).trim(),
  );

const toNumber = (value: string | undefined) => Number(value?.replaceAll(",", "") || Number.NaN);

/** 楽天証券は Shift_JIS のこともある */
const decode = (bytes: ArrayBuffer) => {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("shift_jis").decode(bytes);
  }
};

/** 楽天証券の「保有商品一覧(米国株式)」の CSV を読み取る。複数の口座にある銘柄は合算する */
export const parseHoldingsCsv = (bytes: ArrayBuffer): ImportedHolding[] => {
  const holdings = new Map<string, ImportedHolding>();
  let header: string[] | null = null;

  for (const line of decode(bytes).split(/\r?\n/)) {
    const cells = splitRow(line);
    // 口座ごとに見出しの行がある
    if (cells[0] === Columns.symbol) {
      header = cells;
      const missing = Object.values(Columns).filter((column) => !cells.includes(column));
      if (missing.length > 0) {
        throw new Error(
          `CSV に ${missing.join("、")} の列がありません(ドル表示で出力してください)`,
        );
      }
      continue;
    }
    if (!header) continue;
    if (cells.length < header.length) {
      header = null;
      continue;
    }

    const cell = (column: string) => cells[header!.indexOf(column)];
    // Yahoo Finance の表記に揃える(BRK B → BRK-B)
    const symbol = cell(Columns.symbol)
      .toUpperCase()
      .replaceAll(/[\s./]+/g, "-");
    const shares = toNumber(cell(Columns.shares));
    const averageCost = toNumber(cell(Columns.averageCost));
    if (!symbol || !(shares > 0) || !(averageCost >= 0)) {
      throw new Error(`CSV の ${cell(Columns.symbol) || "銘柄"} の行を読み取れませんでした`);
    }

    const other = holdings.get(symbol);
    const total = shares + (other?.shares ?? 0);
    holdings.set(symbol, {
      symbol,
      name: cell(Columns.name) || symbol,
      shares: total,
      averageCost: (shares * averageCost + (other ? other.shares * other.averageCost : 0)) / total,
    });
  }

  if (holdings.size === 0) throw new Error("CSV に保有中の米国株が見つかりませんでした");
  return [...holdings.values()];
};
