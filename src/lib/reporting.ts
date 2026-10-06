import {
  localDate,
  lineTotal,
  shiftTotals,
  milli,
  type State,
  type Collection,
  type Customer,
} from "./domain";

export type PeriodQuery = {
  period?: string;
  from?: string;
  to?: string;
  days?: string;
};
export type BusinessPeriod = {
  from: string;
  to: string;
  days: number;
  preset: string;
  label: string;
  error?: string;
};
const DAY = 86400000;
export const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY)
    .toISOString()
    .slice(0, 10);
export function validBusinessDate(date: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(`${date}T12:00:00Z`)) &&
    new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) === date
  );
}
export function resolvePeriod(
  s: State,
  q: PeriodQuery = {},
  fallback = "30",
  today = localDate(),
  historyDates?: string[],
): BusinessPeriod {
  const requested =
    q.period ?? (q.from || q.to ? "custom" : (q.days ?? fallback));
  const preset = [
    "today",
    "yesterday",
    "7",
    "14",
    "30",
    "90",
    "365",
    "fy",
    "all",
    "custom",
  ].includes(requested)
    ? requested
    : fallback;
  let from = today,
    to = today;
  let first = today,
    latest = today;
  if (preset === "all" || (preset === "custom" && !q.from)) {
    const dates = historyDates ?? [
      ...s.readings.map((r) => r.businessDate),
      ...s.shifts.map((sh) => sh.businessDate ?? localDate(sh.startedAt)),
    ];
    for (const date of dates) {
      if (date < first) first = date;
      if (date > latest) latest = date;
    }
  }
  if (/^\d+$/.test(preset)) from = addDays(today, 1 - Number(preset));
  if (preset === "yesterday") from = to = addDays(today, -1);
  if (preset === "all") {
    from = first;
    to = latest;
  }
  if (preset === "fy")
    from = `${Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < 4 ? 1 : 0)}-04-01`;
  if (preset === "custom") {
    from = q.from || first;
    to = q.to || today;
  }
  const error =
    !validBusinessDate(from) || !validBusinessDate(to)
      ? "Choose valid business dates."
      : from > to
        ? "From date is after To date. Choose a valid range."
        : undefined;
  const days = error
    ? 0
    : Math.round(
        (Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY,
      ) + 1;
  const label =
    (
      {
        today: "Today",
        yesterday: "Yesterday",
        fy: "Financial year",
        all: "All history",
        custom: "Custom period",
      } as Record<string, string>
    )[preset] ?? `Last ${preset} days`;
  return { from, to, days, preset, label, error };
}
export const inPeriod = (date: string, p: BusinessPeriod) =>
  !p.error && date >= p.from && date <= p.to;
export function previousPeriod(p: BusinessPeriod): BusinessPeriod {
  if (p.error) return { ...p, label: "Previous equal period" };
  return {
    ...p,
    from: addDays(p.from, -p.days),
    to: addDays(p.from, -1),
    label: "Previous equal period",
  };
}
export function salesSummary(s: State, p: BusinessPeriod) {
  const fuels = new Map<
    string,
    { name: string; unit: string; quantityMilli: number; sale: number }
  >();
  const stations = new Map<
    string,
    {
      outlet: string;
      sale: number;
      cash: number;
      digital: number;
      credit: number;
      records: number;
      litresMilli: number;
      kilogramsMilli: number;
      latest: string;
    }
  >();
  const daily = new Map<string, number>();
  let sale = 0,
    cash = 0,
    digital = 0,
    credit = 0,
    records = 0;
  const fuel = (name: string, unit: string, q: number, amount: number) => {
    const key = `${name.toLowerCase()}:${unit}`;
    const prior = fuels.get(key) ?? { name, unit, quantityMilli: 0, sale: 0 };
    prior.quantityMilli += milli(q);
    prior.sale += amount;
    fuels.set(key, prior);
  };
  const entry = (
    outlet: string,
    date: string,
    amounts: { sale: number; cash: number; digital: number; credit: number },
    volumes: { unit: string; quantity: number }[],
  ) => {
    const row = stations.get(outlet) ?? {
      outlet,
      sale: 0,
      cash: 0,
      digital: 0,
      credit: 0,
      records: 0,
      litresMilli: 0,
      kilogramsMilli: 0,
      latest: "",
    };
    sale += amounts.sale;
    cash += amounts.cash;
    digital += amounts.digital;
    credit += amounts.credit;
    records++;
    row.sale += amounts.sale;
    row.cash += amounts.cash;
    row.digital += amounts.digital;
    row.credit += amounts.credit;
    row.records++;
    row.latest = row.latest > date ? row.latest : date;
    for (const v of volumes)
      if (v.unit === "kg") row.kilogramsMilli += milli(v.quantity);
      else row.litresMilli += milli(v.quantity);
    stations.set(outlet, row);
    daily.set(date, (daily.get(date) ?? 0) + amounts.sale);
  };
  for (const r of s.readings)
    if (inPeriod(r.businessDate, p)) {
      fuel(r.productName, r.unit, r.quantity, r.sale);
      entry(r.outlet, r.businessDate, r, [r]);
    }
  for (const sh of s.shifts) {
    const date = sh.businessDate ?? localDate(sh.startedAt);
    if (!inPeriod(date, p)) continue;
    const totals = shiftTotals(sh),
      lines = sh.lines.map((l) => ({
        line: l,
        totals: lineTotal(l),
        product: s.products.find(
          (p) => p.id === s.nozzles.find((n) => n.id === l.nozzle)?.product,
        ),
      }));
    const gross = lines.reduce((n, l) => n + (l.totals?.value ?? 0), 0);
    let allocated = 0;
    lines.forEach((l, index) => {
      const amount =
        index === lines.length - 1
          ? totals.sale - allocated
          : gross
            ? Math.round((totals.sale * (l.totals?.value ?? 0)) / gross)
            : 0;
      allocated += amount;
      fuel(
        l.product?.name ?? "Legacy fuel",
        l.line.unit,
        l.totals?.quantity ?? 0,
        amount,
      );
    });
    const collected = sh.collections?.filter((c) => !c.voided);
    const channel = (channel: "cash" | "digital") =>
      collected
        ? collected
            .filter((c) => c.channel === channel)
            .reduce((n, c) => n + c.amount, 0)
        : sh.handovers.reduce((n, h) => n + h[channel], 0);
    entry(
      sh.outlet ?? "main",
      date,
      {
        sale: totals.sale,
        cash: channel("cash"),
        digital: channel("digital"),
        credit: totals.credit,
      },
      lines.map((l) => ({
        unit: l.line.unit,
        quantity: l.totals?.quantity ?? 0,
      })),
    );
  }
  return {
    sale,
    cash,
    digital,
    credit,
    records,
    fuels: [...fuels.values()].map((f) => ({
      name: f.name,
      unit: f.unit,
      quantity: f.quantityMilli / 1000,
      sale: f.sale,
    })),
    stations: [...stations.values()].sort((a, b) => b.sale - a.sale),
    daily,
  };
}
export function salesBuckets(
  summary: ReturnType<typeof salesSummary>,
  p: BusinessPeriod,
) {
  if (p.error) return [];
  const granularity =
    p.days <= 31
      ? "day"
      : p.days <= 93
        ? "week"
        : p.days <= 1130
          ? "month"
          : "year";
  const key = (date: string) =>
    granularity === "month"
      ? date.slice(0, 7)
      : granularity === "year"
        ? date.slice(0, 4)
        : granularity === "week"
          ? addDays(
              p.from,
              Math.floor(
                (Date.parse(`${date}T12:00:00Z`) -
                  Date.parse(`${p.from}T12:00:00Z`)) /
                  DAY /
                  7,
              ) * 7,
            )
          : date;
  const rows = new Map<
    string,
    { date: string; from: string; to: string; sale: number; label: string }
  >();
  let cursor = p.from;
  while (cursor <= p.to) {
    const date = key(cursor);
    const next =
      granularity === "month"
        ? new Date(
            Date.UTC(Number(cursor.slice(0, 4)), Number(cursor.slice(5, 7)), 1),
          )
            .toISOString()
            .slice(0, 10)
        : granularity === "year"
          ? `${Number(cursor.slice(0, 4)) + 1}-01-01`
          : addDays(cursor, granularity === "week" ? 7 : 1);
    const to = addDays(next, -1) < p.to ? addDays(next, -1) : p.to;
    const label =
      granularity === "month"
        ? new Intl.DateTimeFormat("en-IN", {
            month: "short",
            year: "2-digit",
            timeZone: "UTC",
          }).format(new Date(`${cursor}T12:00:00Z`))
        : granularity === "year"
          ? cursor.slice(0, 4)
          : new Intl.DateTimeFormat("en-IN", {
              day: "numeric",
              month: "short",
              timeZone: "UTC",
            }).format(new Date(`${cursor}T12:00:00Z`));
    rows.set(date, { date, from: cursor, to, sale: 0, label });
    cursor = next;
  }
  for (const [date, amount] of summary.daily) {
    const row = rows.get(key(date));
    if (row) row.sale += amount;
  }
  return [...rows.values()];
}
export function availableDigitalReceipts(s: State): Collection[] {
  const used = new Set(s.settlements.flatMap((x) => x.collectionIds));
  return [
    ...s.shifts.flatMap((sh) => sh.collections ?? []),
    ...s.readings
      .filter((r) => r.approval?.status !== "pending")
      .flatMap((r) => r.collections),
  ].filter((c) => c.channel === "digital" && !c.voided && !used.has(c.id));
}
// FIFO credits consume the oldest positive account events. This supports partial
// receipts and reversals, rather than summing every historically overdue sale.
export function customerAging(
  s: State,
  customer: Customer,
  today = localDate(),
) {
  if (customer.model !== "postpaid")
    return { outstanding: 0, overdue: 0, oldestDue: "" };
  const source = s.creditEvents.filter((e) => e.customer === customer.id);
  const byId = new Map(source.map((e) => [e.id, e]));
  const effective = new Map<string, (typeof source)[number]>();
  for (const e of source) {
    let root = e;
    const visited = new Set([e.id]);
    while (
      root.reverses &&
      byId.has(root.reverses) &&
      !visited.has(root.reverses)
    ) {
      visited.add(root.reverses);
      root = byId.get(root.reverses)!;
    }
    const prior = effective.get(root.id);
    effective.set(root.id, {
      ...root,
      amount: (prior?.amount ?? 0) + e.amount,
    });
  }
  const events = [...effective.values()]
    .filter((e) => e.amount !== 0)
    .sort((a, b) => a.at.localeCompare(b.at));
  const lots: { amount: number; due: string }[] = [];
  let availableCredit = 0;
  for (const e of events) {
    if (e.amount > 0) {
      const applied = Math.min(e.amount, availableCredit);
      availableCredit -= applied;
      lots.push({
        amount: e.amount - applied,
        due: localDate(
          e.dueAt ??
            new Date(Date.parse(e.at) + customer.dueDays * DAY).toISOString(),
        ),
      });
    } else {
      let receipt = -e.amount;
      for (const lot of lots) {
        const applied = Math.min(lot.amount, receipt);
        lot.amount -= applied;
        receipt -= applied;
        if (!receipt) break;
      }
      availableCredit += receipt;
    }
  }
  const open = lots.filter((l) => l.amount > 0),
    overdue = open.filter((l) => l.due < today);
  return {
    outstanding: Math.max(
      0,
      open.reduce((n, l) => n + l.amount, 0) - availableCredit,
    ),
    overdue: overdue.reduce((n, l) => n + l.amount, 0),
    oldestDue: overdue.map((l) => l.due).sort()[0] ?? "",
  };
}
export function stockCover(s: State, tank: string, today = localDate()) {
  const p = resolvePeriod(
    s,
    { period: "custom", from: addDays(today, -7), to: addDays(today, -1) },
    "7",
    today,
  );
  const outflow =
    s.readings
      .filter((r) => r.tank === tank && inPeriod(r.businessDate, p))
      .reduce((n, r) => n + milli(r.outflow), 0) / 1000;
  const legacy =
    s.shifts
      .filter((sh) => inPeriod(sh.businessDate ?? localDate(sh.startedAt), p))
      .flatMap((sh) => sh.lines)
      .filter((l) => s.nozzles.find((n) => n.id === l.nozzle)?.tank === tank)
      .reduce((n, l) => n + milli(lineTotal(l)?.outflow ?? 0), 0) / 1000;
  return (outflow + legacy) / 7;
}
