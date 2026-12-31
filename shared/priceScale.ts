// 取得単価などを含めると縦軸の幅がこの倍率より広がるときは、値動きが潰れるため範囲に含めない
const MaxStretch = 4;

/** チャートの縦軸の範囲。references は線を引きたい値で、離れすぎていれば範囲の外になる */
export const priceScale = (prices: number[], references: number[]) => {
  const priceLow = Math.min(...prices);
  const priceHigh = Math.max(...prices);
  const included = references.filter(
    (value) =>
      Math.max(priceHigh, value) - Math.min(priceLow, value) <= (priceHigh - priceLow) * MaxStretch,
  );
  const low = Math.min(priceLow, ...included);
  const high = Math.max(priceHigh, ...included);
  // 値動きがないときに幅が 0 にならないようにする
  const padding = (high - low) * 0.06 || high * 0.01 || 1;
  return { min: low - padding, max: high + padding };
};
