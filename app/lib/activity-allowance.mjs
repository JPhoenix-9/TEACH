// Both subscription plans have the same monthly allowance. Always use
// that full amount as the denominator, including for carried-over usage.
export const monthlyAllowance = 120;
export function allowancePercent(amount) {
  const percent = amount * 100 / monthlyAllowance;
  if (percent > 0 && percent < 1) return '<1%';
  return Math.round(percent) + '%';
}
