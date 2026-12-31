import type { Eps } from "../shared/api.ts";
import type { Split } from "./yahoo.ts";

type Fact = { start: string; end: string; val: number; filed: string };

const DayMs = 24 * 60 * 60 * 1000;
const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DayMs;
// 会計期間は 52 週や 53 週のことがあり、年によって数日ずれる
const isNear = (days: number, expected: number) => Math.abs(days - expected) <= 10;

const latest = (facts: Fact[]) =>
  facts.reduce<Fact | null>((a, b) => (a && a.end >= b.end ? a : b), null);

/** 同じ期間の値は最後に開示されたものだけを残し、開示後の株式分割を反映する */
const normalize = (facts: Fact[], splits: Split[]) => {
  const byPeriod = new Map<string, Fact>();
  for (const fact of facts) {
    const key = `${fact.start}/${fact.end}`;
    const current = byPeriod.get(key);
    if (!current || current.filed <= fact.filed) byPeriod.set(key, fact);
  }
  return [...byPeriod.values()].map((fact) => ({
    ...fact,
    val: splits
      .filter((split) => split.date > fact.filed)
      .reduce((val, split) => val / split.ratio, fact.val),
  }));
};

/** 直近 12 ヶ月の EPS。通期に今期の累計を足し、前年同期の累計を引いて求める */
export const trailingEps = (
  rawFacts: Fact[],
  splits: Split[],
  today: string,
): Pick<Eps, "eps" | "periodEnd"> => {
  const none = { eps: null, periodEnd: null };
  const facts = normalize(rawFacts, splits);

  const annual = latest(facts.filter((f) => isNear(daysBetween(f.start, f.end), 365)));
  if (!annual) return none;

  const current = latest(
    facts.filter((f) => f.end > annual.end && isNear(daysBetween(annual.end, f.start), 1)),
  );
  const periodEnd = (current ?? annual).end;
  // 開示をやめた会社などの古い値は使わない
  if (daysBetween(periodEnd, today) > 200) return none;
  if (!current) return { eps: annual.val, periodEnd };

  const previous = facts.find(
    (f) =>
      isNear(daysBetween(annual.start, f.start), 0) && isNear(daysBetween(f.end, current.end), 365),
  );
  return previous ? { eps: annual.val + current.val - previous.val, periodEnd } : none;
};

// SEC は、連絡先を含む User-Agent を求めている
const requestHeaders = (contact: string) => ({ "User-Agent": `stock-chart ${contact}` });

/** SEC での会社の番号(CIK)を、ティッカーから引けるようにして返す */
export const fetchCiks = async (contact: string): Promise<Map<string, number>> => {
  const response = await fetch("https://www.sec.gov/files/company_tickers.json", {
    headers: requestHeaders(contact),
    // 全社分の一覧で大きく、ほとんど変わらない
    cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 86_400, "300-599": -1 } },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`SEC の銘柄一覧が ${response.status} を返しました`);
  const companies = await response.json<Record<string, { cik_str: number; ticker: string }>>();
  return new Map(Object.values(companies).map((company) => [company.ticker, company.cik_str]));
};

// SEC は、連絡先を含む User-Agent を求めている
const requestSec = (url: string, contact: string) =>
  fetch(url, {
    headers: { "User-Agent": `stock-chart ${contact}` },
    signal: AbortSignal.timeout(10_000),
  });

/** SEC での会社の番号を調べる。全社分の大きな一覧を読むため、結果を保存して使い回すこと */
export const fetchCik = async (symbol: string, contact: string) => {
  const response = await requestSec("https://www.sec.gov/files/company_tickers.json", contact);
  if (!response.ok) throw new Error(`SEC の銘柄一覧が ${response.status} を返しました`);
  const companies = await response.json<Record<string, { cik_str: number; ticker: string }>>();
  return Object.values(companies).find((company) => company.ticker === symbol)?.cik_str ?? null;
};

/** SEC から希薄化後の EPS の開示を取得する。開示がなければ空 */
export const fetchEpsFacts = async (cik: number, contact: string): Promise<Fact[]> => {
  const response = await requestSec(
    `https://data.sec.gov/api/xbrl/companyconcept/CIK${String(cik).padStart(10, "0")}/us-gaap/EarningsPerShareDiluted.json`,
    contact,
  );
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`SEC の EPS が ${response.status} を返しました`);
  const { units } = await response.json<{ units: Record<string, Fact[] | undefined> }>();
  return units["USD/shares"] ?? [];
};
