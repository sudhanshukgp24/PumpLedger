"use client";
import { useState } from "react";
import { rupees, dateTime } from "@/lib/domain";
export default function SettlementReceipts({
  receipts,
  gross,
}: {
  receipts: { id: string; reference: string; amount: number; at: string }[];
  gross: number;
}) {
  const [ids, setIds] = useState(""),
    [search, setSearch] = useState("");
  const selected = new Set(
    ids
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
  const total = receipts
    .filter((r) => selected.has(r.id))
    .reduce((n, r) => n + r.amount, 0);
  const shown = receipts
    .filter((r) =>
      `${r.reference} ${r.id}`.toLowerCase().includes(search.toLowerCase()),
    )
    .slice(0, 30);
  return (
    <fieldset className="settlement-picker">
      <legend>Select available digital receipts</legend>
      <label>
        Find receipt
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Reference or receipt ID"
        />
      </label>
      <div className="receipt-options">
        {shown.map((r) => (
          <label key={r.id}>
            <input
              type="checkbox"
              checked={selected.has(r.id)}
              onChange={(e) => {
                const next = new Set(selected);
                if (e.target.checked) next.add(r.id);
                else next.delete(r.id);
                setIds([...next].join(","));
              }}
            />
            <span>
              {r.reference}
              <small>{dateTime(r.at)}</small>
            </span>
            <b>{rupees(r.amount)}</b>
          </label>
        ))}
      </div>
      <p className={total !== gross ? "muted" : "status-good"}>
        Selected {rupees(total)} / settlement gross {rupees(gross)} · Difference{" "}
        {rupees(gross - total)}. Final matching is checked when saved.
      </p>
      <label>
        Receipt IDs (comma-separated)
        <input
          name="collections"
          value={ids}
          onChange={(e) => setIds(e.target.value)}
          required
        />
      </label>
      <small className="muted">
        Showing up to 30 receipts. Search to find older entries or paste their
        IDs.
      </small>
    </fieldset>
  );
}
