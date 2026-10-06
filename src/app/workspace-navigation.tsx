"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowUpRight,
  Search,
  X,
  Fuel,
  LayoutDashboard,
  Users,
  ScanLine,
  Boxes,
  ChartNoAxesCombined,
  Wallet,
  BookOpen,
  Truck,
  Gift,
  Settings2,
  ClipboardList,
  ShieldCheck,
  ClipboardCheck,
} from "lucide-react";

export type NavigationItem = { href: string; label: string; count?: number };
const icons: Record<string, typeof Fuel> = {
  "/": LayoutDashboard,
  "/approvals": ClipboardCheck,
  "/notifications": ShieldCheck,
  "/shifts": Users,
  "/readings": ScanLine,
  "/stock": Boxes,
  "/reports": ChartNoAxesCombined,
  "/analytics": ChartNoAxesCombined,
  "/customers": Users,
  "/finance": Wallet,
  "/accounting": BookOpen,
  "/fleet": Truck,
  "/loyalty": Gift,
  "/deliveries": Truck,
  "/settings": Settings2,
  "/setup": Settings2,
  "/onboarding": ClipboardList,
  "/portal": Fuel,
  "/my-rewards": ShieldCheck,
};
export function NavigationIcon({
  href,
  size = 19,
}: {
  href: string;
  size?: number;
}) {
  const Icon = icons[href] ?? Fuel;
  return <Icon size={size} aria-hidden="true" />;
}
const groups = [
  { label: "Workspace", paths: ["/", "/approvals", "/portal", "/my-rewards"] },
  { label: "Station operations", paths: ["/shifts", "/readings", "/stock"] },
  {
    label: "Customer business",
    paths: ["/customers", "/fleet", "/loyalty", "/deliveries"],
  },
  {
    label: "Finance & insights",
    paths: ["/finance", "/accounting", "/reports", "/analytics"],
  },
  {
    label: "Workspace management",
    paths: ["/setup", "/onboarding", "/settings"],
  },
];
export default function WorkspaceNavigation({
  items,
  active,
}: {
  items: NavigationItem[];
  active: string;
}) {
  const [query, setQuery] = useState("");
  const visible = items.filter((item) =>
    item.label.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <div className="workspace-nav-container">
      <div className="navigation-search">
        <Search size={16} aria-hidden="true" />
        <input
          aria-label="Find a section"
          placeholder="Find a section…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          type="search"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear section search"
            onClick={() => setQuery("")}
          >
            <X size={15} />
          </button>
        )}
      </div>
      <nav aria-label="Workspace">
        {groups.map((group) => {
          const links = visible.filter((item) =>
            group.paths.includes(item.href),
          );
          return links.length ? (
            <div className="nav-group" key={group.label}>
              <span className="nav-section-label">{group.label}</span>
              {links.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={active === item.href ? "active" : ""}
                  aria-current={active === item.href ? "page" : undefined}
                >
                  <NavigationIcon href={item.href} />
                  {item.label}
                  {!!item.count && (
                    <span
                      className="nav-count"
                      aria-label={`${item.count} pending approvals`}
                    >
                      {item.count}
                    </span>
                  )}
                  {active === item.href && (
                    <ArrowUpRight size={15} aria-hidden="true" />
                  )}
                </Link>
              ))}
            </div>
          ) : null;
        })}
        {!visible.length && (
          <p className="navigation-empty" role="status">
            No sections found.
          </p>
        )}
      </nav>
    </div>
  );
}
