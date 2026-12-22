const percent = new Intl.NumberFormat("tr-TR", {
  style:"percent",minimumFractionDigits:1,maximumFractionDigits:1,
});

/** Keep rounded estimates distinct from impossible or certain events. */
export function formatPercent(value?:number|null) {
  if (value==null||!Number.isFinite(value)||value<0||value>1) return "—";
  const rounded=Math.round(value*1000);
  if (value>0&&rounded===0) return "%0,1’den az";
  if (value<1&&rounded===1000) return "%99,9’dan fazla";
  return percent.format(value);
}
