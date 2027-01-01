import {
  type Performance,
  type PricePoint,
  type SectorReport,
  type Span,
  Spans,
} from "../shared/api.ts";
import { fetchDailyCloses } from "./yahoo.ts";

const CacheSeconds = 5 * 60;
const DaySeconds = 24 * 60 * 60;

type Etf = { symbol: string; name: string };

const Benchmark: Etf = { symbol: "SPY", name: "S&P 500" };
// S&P 500 の 11 セクターと、その中の主な業種に連動する ETF。業種の ETF は運用会社が異なり、
// セクターの ETF に含まれない銘柄も入っている
const Sectors: (Etf & { industries: Etf[] })[] = [
  {
    symbol: "XLK",
    name: "情報技術",
    industries: [
      { symbol: "SMH", name: "半導体" },
      { symbol: "IGV", name: "ソフトウェア" },
      { symbol: "CIBR", name: "セキュリティ" },
      { symbol: "SKYY", name: "クラウド" },
    ],
  },
  {
    symbol: "XLC",
    name: "通信サービス",
    industries: [
      { symbol: "IYZ", name: "通信会社" },
      { symbol: "SOCL", name: "SNS" },
      { symbol: "ESPO", name: "ゲーム" },
    ],
  },
  {
    symbol: "XLY",
    name: "一般消費財",
    industries: [
      { symbol: "XRT", name: "小売" },
      { symbol: "ONLN", name: "ネット通販" },
      { symbol: "XHB", name: "住宅建設" },
      { symbol: "PEJ", name: "レジャー" },
    ],
  },
  {
    symbol: "XLP",
    name: "生活必需品",
    industries: [{ symbol: "PBJ", name: "食品・飲料" }],
  },
  {
    symbol: "XLE",
    name: "エネルギー",
    industries: [
      { symbol: "XOP", name: "石油・ガス開発" },
      { symbol: "OIH", name: "油田サービス" },
      { symbol: "CRAK", name: "石油精製" },
      { symbol: "AMLP", name: "パイプライン" },
    ],
  },
  {
    symbol: "XLF",
    name: "金融",
    industries: [
      { symbol: "KBE", name: "銀行" },
      { symbol: "KRE", name: "地方銀行" },
      { symbol: "KIE", name: "保険" },
      { symbol: "IAI", name: "証券・取引所" },
      { symbol: "FINX", name: "フィンテック" },
    ],
  },
  {
    symbol: "XLV",
    name: "ヘルスケア",
    industries: [
      { symbol: "XBI", name: "バイオ" },
      { symbol: "PPH", name: "製薬" },
      { symbol: "IHI", name: "医療機器" },
      { symbol: "IHF", name: "医療サービス" },
    ],
  },
  {
    symbol: "XLI",
    name: "資本財",
    industries: [
      { symbol: "ITA", name: "航空宇宙・防衛" },
      { symbol: "IYT", name: "運輸" },
      { symbol: "JETS", name: "航空会社" },
      { symbol: "PAVE", name: "インフラ建設" },
      { symbol: "ROBO", name: "ロボット" },
    ],
  },
  {
    symbol: "XLB",
    name: "素材",
    industries: [
      { symbol: "GDX", name: "金鉱" },
      { symbol: "COPX", name: "銅鉱" },
      { symbol: "XME", name: "金属・鉱業" },
      { symbol: "LIT", name: "リチウム・電池" },
      { symbol: "WOOD", name: "木材" },
      { symbol: "MOO", name: "農業関連" },
    ],
  },
  {
    symbol: "XLRE",
    name: "不動産",
    industries: [
      { symbol: "REZ", name: "住宅" },
      { symbol: "SRVR", name: "データセンター" },
    ],
  },
  {
    symbol: "XLU",
    name: "公益事業",
    industries: [
      { symbol: "NLR", name: "原子力" },
      { symbol: "ICLN", name: "再生エネルギー" },
      { symbol: "CGW", name: "水道" },
    ],
  },
];

const perSpan = <T>(get: (span: Span) => T) =>
  Object.fromEntries(Spans.map((span) => [span, get(span)])) as Record<Span, T>;

/** time の日から span だけ前の日の終わり。UNIX 時間(秒)。米国の取引時間は UTC でも同じ日になる */
const endOfBaseDay = (time: number, span: Span) => {
  const date = new Date(time * 1000);
  date.setUTCHours(0, 0, 0, 0);
  if (span === "1w" || span === "2w") {
    date.setUTCDate(date.getUTCDate() - (span === "1w" ? 7 : 14));
  } else {
    const dayOfMonth = date.getUTCDate();
    date.setUTCMonth(date.getUTCMonth() - (span === "1mo" ? 1 : 3));
    // 5/31 の 3 ヶ月前が 3/3 にならないよう、その月の末日にする
    if (date.getUTCDate() !== dayOfMonth) date.setUTCDate(0);
  }
  return date.getTime() / 1000 + DaySeconds;
};

/** end より前の最後の終値。その日が休場日なら、その前の取引日になる */
const closeBefore = (points: PricePoint[], end: number) =>
  points.findLast((point) => point.time < end);

const fetchReport = async (): Promise<SectorReport> => {
  const etfs = [Benchmark, ...Sectors.flatMap((sector) => [sector, ...sector.industries])];
  const closes = await fetchDailyCloses(etfs.map((etf) => etf.symbol));

  // 比べる日を揃えるため、どの ETF も S&P 500 の最後の取引日から数える
  const benchmarkPoints = closes.get(Benchmark.symbol) ?? [];
  const last = benchmarkPoints.at(-1);
  if (!last) throw new Error(`${Benchmark.symbol} の株価を取得できませんでした`);
  const ends = perSpan((span) => endOfBaseDay(last.time, span));

  /** 株価が足りなければ空。上場廃止などで 1 つ欠けても、ほかは表示できるようにする */
  const measure = ({ symbol, name }: Etf): Performance[] => {
    const points = closes.get(symbol) ?? [];
    const price = points.at(-1)?.price;
    const bases = perSpan((span) => closeBefore(points, ends[span])?.price);
    if (!price || Spans.some((span) => !bases[span])) {
      console.error(`${symbol} の株価が足りません`);
      return [];
    }
    return [{ symbol, name, changes: perSpan((span) => price / (bases[span] ?? price) - 1) }];
  };

  const [benchmark] = measure(Benchmark);
  const sectors = Sectors.flatMap((sector) =>
    measure(sector).map((performance) => ({
      ...performance,
      industries: sector.industries.flatMap(measure),
    })),
  );
  if (!benchmark || sectors.length === 0) {
    throw new Error("セクターの株価を取得できませんでした");
  }
  return {
    fetchedAt: Math.floor(Date.now() / 1000),
    since: perSpan((span) => closeBefore(benchmarkPoints, ends[span])?.time ?? ends[span]),
    benchmark,
    sectors,
  };
};

/** セクターと業種の騰落率。取得できないときは、古くても最後に取得した値を返す */
export const loadSectorReport = async (db: D1Database): Promise<SectorReport> => {
  const data = await db
    .prepare("SELECT data FROM sector_reports WHERE id = 1")
    .first<string>("data");
  const cached = data === null ? null : (JSON.parse(data) as SectorReport);
  if (cached && Date.now() / 1000 - cached.fetchedAt < CacheSeconds) return cached;

  try {
    const report = await fetchReport();
    await db
      .prepare(
        `INSERT INTO sector_reports (id, fetched_at, data) VALUES (1, ?, ?)
         ON CONFLICT (id) DO UPDATE SET fetched_at = excluded.fetched_at, data = excluded.data`,
      )
      .bind(report.fetchedAt, JSON.stringify(report))
      .run();
    return report;
  } catch (error) {
    if (!cached) throw error;
    console.error(error);
    return cached;
  }
};
