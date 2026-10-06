import { rupees } from "@/lib/domain";
export default function PaymentMix({
  cash,
  digital,
  credit,
}: {
  cash: number;
  digital: number;
  credit: number;
}) {
  const total = Math.max(0, cash) + Math.max(0, digital) + Math.max(0, credit);
  const rows = [
    ["Cash", cash, "cash"],
    ["Digital", digital, "digital"],
    ["Credit sales", credit, "credit"],
  ] as const;
  return (
    <div className="payment-mix">
      <div className="payment-mix-track" aria-hidden="true">
        {rows.map(([label, value, kind]) => (
          <i
            key={label}
            className={kind}
            style={{
              width: `${total ? (Math.max(0, value) / total) * 100 : 0}%`,
            }}
          />
        ))}
      </div>
      {rows.map(([label, value, kind]) => (
        <div className="payment-mix-row" key={label}>
          <span>
            <i className={kind} />
            {label}
          </span>
          <b>{rupees(value)}</b>
          <small>
            {total ? ((Math.max(0, value) / total) * 100).toFixed(1) : "0"}%
          </small>
        </div>
      ))}
      <p className="muted">
        Digital receipts are recorded payments; bank settlement is tracked
        separately.
      </p>
    </div>
  );
}
