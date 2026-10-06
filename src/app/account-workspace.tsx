"use client";
import { useState, type ReactNode } from "react";
import { Building2 } from "lucide-react";

export default function AccountWorkspace({
  accounts,
  children,
}: {
  accounts: { id: string; name: string; vehicles: number; drivers: number }[];
  children: ReactNode[];
}) {
  const [selected, select] = useState(accounts[0]?.id ?? "");
  const active = accounts.find((a) => a.id === selected) ?? accounts[0];
  if (!active) return null;
  return (
    <div className="account-workspace">
      <div className="account-workspace-heading">
        <Building2 size={20} aria-hidden="true" />
        <label>
          Fleet account
          <select
            aria-label="Fleet account"
            value={active.id}
            onChange={(e) => select(e.target.value)}
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <span>
          {active.vehicles} vehicles · {active.drivers} drivers
        </span>
      </div>
      {children.map((child, index) => (
        <div key={accounts[index].id} hidden={accounts[index].id !== active.id}>
          {child}
        </div>
      ))}
    </div>
  );
}
