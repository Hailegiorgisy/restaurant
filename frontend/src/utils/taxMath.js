function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function calculateForward({ baseAmount, serviceRate = 0.10, vatRate = 0.15, includesService = true, vatOnService = true }) {
  const base = Math.max(0, round2(baseAmount));
  const serviceAmount = includesService ? round2(base * serviceRate) : 0;
  const taxable = vatOnService ? round2(base + serviceAmount) : base;
  const vatAmount = round2(taxable * vatRate);
  const totalAmount = round2(base + serviceAmount + vatAmount);
  return { baseAmount: base, serviceAmount, vatAmount, totalAmount, includesService, vatOnService };
}
