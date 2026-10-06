"use client";
import { money, numberInput, rupees } from "@/lib/domain";

export default function ReadingPaymentFields({
  values,
  set,
  sale,
  fleetCredit,
  customers,
}: {
  values: Record<string, string>;
  set: (values: Record<string, string>) => void;
  sale: number | undefined;
  fleetCredit: number;
  customers: { id: string; name: string }[];
}) {
  let entered: number | undefined, legacy: number | undefined;
  try {
    entered = ["cash", "upi", "card", "credit"].reduce(
      (sum, channel) => sum + money(numberInput(values[channel] || "0", 2)),
      0,
    );
    legacy = money(numberInput(values.digital || "0", 2));
  } catch {}
  const allocated =
    entered !== undefined && legacy !== undefined
      ? entered + legacy + fleetCredit
      : undefined;
  const remaining =
    sale !== undefined && allocated !== undefined
      ? sale - allocated
      : undefined;
  return (
    <>
      <div className="payment-amounts reading-payment-grid">
        {(
          [
            ["Cash (₹)", "cash"],
            ["UPI (₹)", "upi"],
            ["Card (₹)", "card"],
            ["Customer credit (₹)", "credit"],
          ] as const
        ).map(([label, key]) => (
          <label key={key}>
            {label}
            <input
              name={key}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              required
              value={values[key]}
              onChange={(e) => {
                set({ ...values, [key]: e.target.value });
              }}
            />
          </label>
        ))}
      </div>
      <input type="hidden" name="digital" value={values.digital || "0"} />
      {Number(values.credit) > 0 && (
        <label className="credit-customer-picker">
          Credit customer
          <select
            name="customer"
            aria-label="Credit customer"
            required
            value={values.customer}
            onChange={(e) => set({ ...values, customer: e.target.value })}
          >
            <option value="">Select customer</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {!!legacy && (
        <div className="fleet-existing-note">
          Legacy digital: {rupees(legacy)}{" "}
          <button
            type="button"
            className="text-link"
            onClick={() => set({ ...values, digital: "0" })}
          >
            Reallocate
          </button>
        </div>
      )}
      {!!fleetCredit && (
        <p className="fleet-existing-note">
          Confirmed fleet credit: {rupees(fleetCredit)}
        </p>
      )}
      <div
        className="payment-balance capture-balance reading-payment-total"
        data-testid="payment-balance"
        data-state={
          remaining === undefined
            ? "incomplete"
            : remaining === 0
              ? "balanced"
              : remaining > 0
                ? "short"
                : "over"
        }
        aria-live="polite"
      >
        <div className="reading-payment-total-values">
          <span>
            Payment total
            <strong data-testid="entered-payment-total">
              {entered === undefined ? "—" : rupees(entered)}
            </strong>
          </span>
          <span>
            Sales<strong>{sale === undefined ? "—" : rupees(sale)}</strong>
          </span>
          <span>
            {remaining === 0
              ? "Matched"
              : remaining !== undefined && remaining < 0
                ? "Excess"
                : "Shortage"}
            <strong>
              {remaining === undefined ? "—" : rupees(Math.abs(remaining))}
            </strong>
          </span>
        </div>
        {(fleetCredit > 0 || !!legacy) && (
          <small>
            Allocated total {allocated === undefined ? "—" : rupees(allocated)}
          </small>
        )}
      </div>
      <ReadingMismatchNotice difference={remaining} />
    </>
  );
}

export function ReadingMismatchNotice({ difference }: { difference?: number }) {
  if (difference === undefined || difference === 0) return null;
  return (
    <div className="reading-mismatch-notice" role="status">
      <strong>
        Payment mismatch · {difference > 0 ? "Shortage" : "Excess"}{" "}
        {rupees(Math.abs(difference))}
      </strong>
      <span>Owner approval required.</span>
    </div>
  );
}
