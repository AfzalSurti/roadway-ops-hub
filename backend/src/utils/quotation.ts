/** Our companies' quotation number prefixes, as on the existing quotations. */
export const QUOTATION_COMPANY_PREFIX: Record<string, string> = {
  G: "GDR/P",
  S: "SGT/GJ"
};

/** The number series of a financial year (April to March): GDR/P/DD/26-27/ or, for our work orders, GDR/WO/DD/26-27/ */
export function numberSeries(prefix: string, workCategory: string, date: Date): string {
  const year = date.getUTCMonth() >= 3 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
  const short = (value: number) => String(value % 100).padStart(2, "0");
  return `${prefix}/${workCategory}/${short(year)}-${short(year + 1)}/`;
}

/** The number after the highest one used in the series. */
export function nextNumber(series: string, existing: string[]): string {
  const max = existing.reduce((highest, value) => {
    const last = value.startsWith(series) ? value.slice(series.length).match(/^\d+/) : null;
    return last ? Math.max(highest, Number(last[0])) : highest;
  }, 0);
  return `${series}${String(max + 1).padStart(2, "0")}`;
}
