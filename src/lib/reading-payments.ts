import { money, numberInput } from "./domain";

export const READING_CHANNELS = ["cash", "upi", "card", "credit"] as const;
export type ReadingChannel = (typeof READING_CHANNELS)[number];
export type ReadingPaymentValues = Record<ReadingChannel, string> & {
  customer: string;
  digital?: string;
};
export function readingFleetAmounts(
  nozzle: {
    fleetPayments?: { amount: number; discount: number; at: string }[];
    fleetCredit?: number;
    fleetDiscount?: number;
  },
  at = Date.now(),
) {
  if (!nozzle.fleetPayments)
    return {
      credit: nozzle.fleetCredit ?? 0,
      discount: nozzle.fleetDiscount ?? 0,
    };
  return nozzle.fleetPayments
    .filter((payment) => Date.parse(payment.at) <= at)
    .reduce(
      (sum, payment) => ({
        credit: sum.credit + payment.amount,
        discount: sum.discount + payment.discount,
      }),
      { credit: 0, discount: 0 },
    );
}
export const readingPaymentAmounts = (values: Record<string, unknown>) =>
  Object.fromEntries(
    READING_CHANNELS.map((channel) => [
      channel,
      money(
        numberInput(values[channel] === "" ? "0" : (values[channel] ?? "0"), 2),
      ),
    ]),
  ) as Record<ReadingChannel, number>;

// Largest-remainder allocation in paise. Every row and every channel conserves its total.
export function allocateReadingPayments(
  capacities: number[],
  payments: Record<ReadingChannel, number>,
  allowMismatch = false,
) {
  if (
    capacities.some((value) => !Number.isSafeInteger(value) || value < 0) ||
    Object.values(payments).some(
      (value) => !Number.isSafeInteger(value) || value < 0,
    )
  )
    throw new Error("Invalid payment amounts.");
  const total = capacities.reduce((sum, value) => sum + value, 0);
  const paymentTotal = Object.values(payments).reduce(
    (sum, value) => sum + value,
    0,
  );
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(paymentTotal))
    throw new Error("Invalid payment amounts.");
  if (allowMismatch && total !== paymentTotal) {
    if (!capacities.length) throw new Error("Select at least one nozzle.");
    const weights = total ? capacities : capacities.map(() => 1);
    const weightTotal = weights.reduce((sum, value) => sum + value, 0);
    const shares = weights.map((weight, index) => {
      const numerator = BigInt(weight) * BigInt(paymentTotal);
      return {
        index,
        value: Number(numerator / BigInt(weightTotal)),
        remainder: numerator % BigInt(weightTotal),
      };
    });
    let extras =
      paymentTotal - shares.reduce((sum, share) => sum + share.value, 0);
    for (const share of [...shares].sort((a, b) =>
      a.remainder === b.remainder
        ? a.index - b.index
        : a.remainder > b.remainder
          ? -1
          : 1,
    )) {
      if (extras > 0) {
        share.value++;
        extras--;
      }
    }
    return allocateReadingPayments(
      shares.map((share) => share.value),
      payments,
    );
  }
  if (
    !Number.isSafeInteger(total) ||
    total !== Object.values(payments).reduce((sum, value) => sum + value, 0)
  )
    throw new Error("Payments must total combined sales.");
  const remaining = [...capacities];
  const rows = capacities.map(() => ({ cash: 0, upi: 0, card: 0, credit: 0 }));
  for (const channel of READING_CHANNELS) {
    const pool = remaining.reduce((sum, value) => sum + value, 0);
    const amount = payments[channel];
    if (!amount) continue;
    const shares = remaining.map((value, index) => {
      const numerator = BigInt(value) * BigInt(amount);
      return {
        index,
        value: Number(numerator / BigInt(pool)),
        remainder: numerator % BigInt(pool),
      };
    });
    let extras = amount - shares.reduce((sum, share) => sum + share.value, 0);
    for (const share of [...shares].sort((a, b) =>
      a.remainder === b.remainder
        ? a.index - b.index
        : a.remainder > b.remainder
          ? -1
          : 1,
    )) {
      if (extras && share.value < remaining[share.index]) {
        share.value++;
        extras--;
      }
    }
    for (const share of shares) {
      rows[share.index][channel] = share.value;
      remaining[share.index] -= share.value;
    }
  }
  return rows;
}

export const readingDifference = (reading: {
  sale: number;
  cash: number;
  digital: number;
  credit: number;
}) => reading.sale - reading.cash - reading.digital - reading.credit;
