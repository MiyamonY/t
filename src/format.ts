import type { Range, Span } from "../shared/api.ts";

export const RangeLabels: Record<Range, string> = {
  "5y": "5年",
  "1y": "1年",
  "3mo": "3ヶ月",
  "1mo": "1ヶ月",
  "7d": "7日",
  "1d": "1日",
};

export const SpanLabels: Record<Span, string> = {
  "1w": "1週間",
  "2w": "2週間",
  "1mo": "1ヶ月",
  "3mo": "3ヶ月",
};

const twoDigits = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
const price = new Intl.NumberFormat("ja-JP", twoDigits);
const per = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 0 });
const eps = new Intl.NumberFormat("ja-JP", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const signed = new Intl.NumberFormat("ja-JP", { ...twoDigits, signDisplay: "exceptZero" });
const percent = new Intl.NumberFormat("ja-JP", {
  ...twoDigits,
  style: "percent",
  signDisplay: "exceptZero",
});

const minutes = {
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
} as const;
// 取引日がずれないよう、株価の日時は米国東部時間で表示する
const timeZone = "America/New_York";
const date = new Intl.DateTimeFormat("ja-JP", { timeZone, dateStyle: "medium" });
const dateTime = new Intl.DateTimeFormat("ja-JP", { timeZone, ...minutes });
const yearMonth = new Intl.DateTimeFormat("ja-JP", {
  timeZone,
  year: "numeric",
  month: "numeric",
});
const monthDay = new Intl.DateTimeFormat("ja-JP", { timeZone, month: "numeric", day: "numeric" });
const hourMinute = new Intl.DateTimeFormat("ja-JP", {
  timeZone,
  hour: "numeric",
  minute: "2-digit",
});
// 取得した時刻は、見ている人の時間で表示する
const localDateTime = new Intl.DateTimeFormat("ja-JP", minutes);

export const formatShares = (value: number) =>
  `${value.toLocaleString("ja-JP", { maximumFractionDigits: 6 })}株`;
const yen = new Intl.NumberFormat("ja-JP", {
  maximumFractionDigits: 0,
  signDisplay: "exceptZero",
});
export const formatSignedYen = (value: number) => `${yen.format(value)}円`;
export const formatRate = (value: number) => `1ドル = ${price.format(value)}円`;
export const formatPrice = (value: number) => `$${price.format(value)}`;
export const formatPer = (value: number) => `${per.format(value)}倍`;
export const formatEps = (value: number) =>
  `${value < 0 ? "-" : ""}$${eps.format(Math.abs(value))}`;
export const formatPercent = (value: number) => percent.format(value);
export const formatSigned = (value: number) => signed.format(value);

export const formatTime = (time: number, range: Range) => {
  const value = new Date(time * 1000);
  if (range === "7d" || range === "1d") return `${dateTime.format(value)} ET`;
  // 5 年は週ごとの値で、時刻は週の始まりを指す
  return range === "5y" ? `${date.format(value)} の週` : date.format(value);
};

const axisFormats: Record<Range, Intl.DateTimeFormat> = {
  "5y": yearMonth,
  "1y": yearMonth,
  "3mo": monthDay,
  "1mo": monthDay,
  "7d": monthDay,
  "1d": hourMinute,
};

export const formatDay = (time: number) => monthDay.format(new Date(time * 1000));

export const formatAxisTime = (time: number, range: Range) =>
  axisFormats[range].format(new Date(time * 1000));

export const formatFetchedAt = (time: number) => localDateTime.format(new Date(time * 1000));
