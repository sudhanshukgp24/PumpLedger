import NotificationCenter from "./notification-center";
import { notificationFeed } from "@/lib/notifications";
import { pendingReadingGroups } from "@/lib/approvals";
import { Children, isValidElement } from "react";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import {
  Fuel,
  LayoutDashboard,
  ClipboardList,
  Boxes,
  ChartNoAxesCombined,
  Settings2,
  LogOut,
  ArrowUpRight,
  ShieldCheck,
  ClipboardCheck,
  Users,
  Wallet,
  Truck,
  Gift,
  ScanLine,
  BookOpen,
} from "lucide-react";
import WorkspaceNavigation from "./workspace-navigation";
import WorkspaceSidebar from "./workspace-sidebar";
import ServerStatus from "./server-status";
import OfflineQueue from "./offline-queue";
import MutationForm from "./mutation-form";
import { logout, switchOutlet } from "./actions";
import { readState } from "@/lib/store";
import { requireUser } from "@/lib/auth";
import { type Actor, rupees, compactRupees } from "@/lib/domain";
export function MoneyMetric({ value }: { value: number }) {
  return (
    <strong title={rupees(value)} aria-label={rupees(value)}>
      {compactRupees(value)}
    </strong>
  );
}
export function Shell({
  user,
  outlet,
  active,
  children,
}: {
  user: Actor;
  outlet: string;
  active: string;
  children: React.ReactNode;
}) {
  const nav: [string, string, typeof Fuel][] = [
    ["/", "Overview", LayoutDashboard],
    ["/shifts", "Shifts", Users],
  ];
  if (["owner", "supervisor", "accountant"].includes(user.role))
    nav.push(
      ["/readings", "Readings", ScanLine],
      ["/stock", "Tank stock", Boxes],
      ["/reports", "Reports", ChartNoAxesCombined],
      ["/analytics", "Analytics", ChartNoAxesCombined],
    );
  if (["owner", "supervisor", "accountant"].includes(user.role))
    nav.push(
      ["/customers", "Customers", Users],
      ["/finance", "Finance", Wallet],
      ["/accounting", "Accounting", BookOpen],
    );
  if (["owner", "supervisor", "operator"].includes(user.role))
    nav.push(["/fleet", "Fleet fueling", Truck], ["/loyalty", "Rewards", Gift]);
  if (["owner", "supervisor"].includes(user.role))
    nav.push(["/deliveries", "Deliveries", Truck]);
  if (user.role === "fleet") {
    nav.splice(0);
    nav.push(["/portal", "Fleet account", Fuel]);
  }
  if (user.role === "customer") {
    nav.splice(0);
    nav.push(["/my-rewards", "My rewards", ShieldCheck]);
  }
  nav.push(["/settings", "My settings", Settings2]);
  if (user.role === "owner")
    nav.push(
      ["/setup", "Station setup", Settings2],
      ["/onboarding", "Launch checklist", ClipboardList],
    );
  const organization = readState(user.tenant);
  if (user.role === "owner")
    nav.push(["/approvals", "Approvals", ClipboardCheck]);
  const pendingApprovals =
    user.role === "owner"
      ? pendingReadingGroups(organization.readings).length
      : 0;
  const items = nav.map(([href, label]) => ({
    href,
    label,
    count: href === "/approvals" ? pendingApprovals : undefined,
  }));
  const displayOutlet =
    user.outlet === "all"
      ? "All pumps"
      : (organization.outlets.find((o) => o.id === user.outlet)?.name ??
        outlet);
  const allowed = organization.outlets.filter(
    (o) => user.role === "owner" || user.outlets?.includes(o.id),
  );
  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <WorkspaceSidebar
        items={items}
        active={active}
        brand={
          <Link className="brand" href="/">
            <span className="brand-icon">
              <Fuel size={24} />
            </span>
            <span>
              Pump<span className="brand-light">Ledger</span>
              <small>STATION OPERATIONS</small>
            </span>
          </Link>
        }
        workspace={
          <div className="workspace">
            <span className="eyebrow">YOUR WORKSPACE</span>
            <strong>{displayOutlet}</strong>
            <form action={switchOutlet} className="outlet-switch">
              <input type="hidden" name="back" value={active} />
              <select
                name="outlet"
                aria-label="Select pump"
                defaultValue={user.outlet ?? "main"}
              >
                {user.role === "owner" && (
                  <option value="all">All pumps</option>
                )}
                {allowed.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
              <button className="secondary">Switch</button>
            </form>
            <small>
              <i className="dot" />{" "}
              {process.env.NODE_ENV === "production"
                ? "Secure workspace"
                : "Local development"}
            </small>
          </div>
        }
      >
        <WorkspaceNavigation items={items} active={active} />
        <div className="side-note">
          <ShieldCheck size={20} />
          <strong>Every reading, accounted for.</strong>
          <p>
            Capture at the source.
            <br />
            Review with confidence.
          </p>
        </div>
        <div className="profile">
          <span className="avatar">
            {user.name
              .split(" ")
              .map((n) => n[0])
              .slice(0, 2)
              .join("")}
          </span>
          <div>
            <strong>{user.name}</strong>
            <small>{user.role}</small>
          </div>
          <form action={logout}>
            <button className="icon-button" aria-label="Sign out">
              <LogOut size={18} />
            </button>
          </form>
        </div>
      </WorkspaceSidebar>
      <main>
        <header className="topbar">
          <span>
            {displayOutlet}{" "}
            <span className="muted">
              /{" "}
              {nav.find(([href]) => href === active)?.[1] ??
                (active === "/notifications" ? "Notifications" : "Workspace")}
            </span>
          </span>
          <div className="header-tools">
            <ServerStatus />
            {user.role === "owner" && (
              <NotificationCenter
                initial={notificationFeed(organization, user, "all", 1, 6)}
                scope={`${user.tenant}:${user.outlet}:${user.id}`}
              />
            )}
            <form action={logout}>
              <button
                className="icon-button"
                aria-label="Sign out of workspace"
              >
                <LogOut size={17} />
              </button>
            </form>
          </div>
        </header>
        <div className="content" id="main-content" tabIndex={-1}>
          {organization.name === "Triveni Fuels (Sample)" && (
            <details className="sample-note">
              <summary>
                Sample workspace · Representative three-year history
              </summary>
              <div className="notice">
                Sample workspace · Fictional station, staffing and financial
                records. Historical tariffs and demand are representative
                estimates.
              </div>
            </details>
          )}
          {organization.outlets.find((o) => o.id === user.outlet)?.active ===
            false && (
            <div className="notice">
              This station is archived. Historical records are available; new
              activity is blocked until the owner restores it.
            </div>
          )}
          <OfflineQueue scope={`${user.tenant}:${user.outlet}:${user.id}`} />
          {children}
        </div>
        <footer>
          Pump Ledger{" "}
          <span>
            {process.env.NODE_ENV === "production"
              ? "Station operations"
              : "Local build · v0.3"}
          </span>
        </footer>
      </main>
    </div>
  );
}
export function Notice({ error, saved }: { error?: string; saved?: string }) {
  return (
    <>
      {error && (
        <div role="alert" className="notice error">
          {error}
        </div>
      )}
      {saved && (
        <div role="status" className="notice success">
          Saved.
        </div>
      )}
    </>
  );
}
export async function Form({
  action,
  back,
  children,
  className,
}: {
  action: string;
  back: string;
  children: React.ReactNode;
  className?: string;
}) {
  const user = await requireUser();
  const request = randomUUID();
  const parts: string[] = [];
  function visit(nodes: React.ReactNode) {
    Children.forEach(nodes, (node) => {
      if (
        isValidElement<{
          type?: string;
          name?: string;
          value?: unknown;
          children?: React.ReactNode;
        }>(node)
      ) {
        if (
          node.type === "input" &&
          node.props.type === "hidden" &&
          !["revision"].includes(node.props.name ?? "")
        )
          parts.push(`${node.props.name}:${node.props.value}`);
        if (node.props.children) visit(node.props.children);
      }
    });
  }
  visit(children);
  const identity = `${user.tenant}:${user.outlet}:${user.id}:${action}:${back}:${parts.join("|")}`;
  return (
    <MutationForm
      key={identity}
      request={request}
      action={action}
      back={back}
      className={className}
      scope={`${user.tenant}:${user.outlet}:${user.id}`}
    >
      {children}
    </MutationForm>
  );
}
export function Field({
  label,
  name,
  type = "text",
  defaultValue,
  required = true,
  step,
  min,
}: {
  label: string;
  name: string;
  type?: string;
  defaultValue?: string | number;
  required?: boolean;
  step?: string;
  min?: string;
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        type={type}
        defaultValue={defaultValue}
        required={required}
        step={step}
        min={min}
      />
    </label>
  );
}
export function Badge({ status }: { status: string }) {
  return (
    <span className={`badge ${status}`}>
      {status === "open"
        ? "Active shift"
        : status === "closed"
          ? "Awaiting approval"
          : status === "approved"
            ? "Signed off"
            : status}
    </span>
  );
}
