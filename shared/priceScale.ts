// 取得単価を含めると縦軸の幅がこの倍率より広がるときは、値動きが潰れるため範囲に含めない
const MaxStretch = 4;

/** チャートの縦軸の範囲。costFits は取得単価が範囲に入っているか */
export const priceScale = (prices: number[], averageCost: number | null) => {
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
  return { min: low - padding, max: high + padding, costFits };
};
