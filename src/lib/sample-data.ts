import {
  emptyState,
  localDate,
  milli,
  money,
  valueFor,
  bookStock,
  type Actor,
  type State,
  type StationReading,
} from "./domain";

export const SAMPLE_TENANT = "sample-three-pumps";
export const SAMPLE_EMAIL = "arjun@sample.pumpledger.local";
export const MARKET_SOURCES = [
  {
    name: "PPAC metro fuel prices",
    url: "https://ppac.gov.in/retail-selling-price-rsp-of-petrol-diesel-and-domestic-lpg/rsp-of-petrol-and-diesel-in-metro-cities-since-16-6-2017",
  },
  {
    name: "Mumbai March 2024 price change",
    url: "https://timesofindia.indiatimes.com/city/mumbai/fuel-prices-slashed-by-2-petrol-at-104-diesel-92/articleshow/108510094.cms",
  },
  {
    name: "Mumbai June 2024 VAT change",
    url: "https://timesofindia.indiatimes.com/city/mumbai/mumbai-thane-sees-drop-in-petrol-and-diesel-prices-after-government-reduces-vat/articleshow/111355778.cms",
  },
  {
    name: "Mumbai October 2026 fuel prices",
    url: "https://www.ndtv.com/fuel-prices/petrol-price-in-mumbai-city-city",
  },
  {
    name: "Mahanagar Gas current CNG rate",
    url: "https://www.mahanagargas.com/",
  },
  {
    name: "Mumbai October 2023 CNG rate",
    url: "https://www.moneycontrol.com/news/business/companies/mgl-slashes-cng-prices-in-mumbai-effective-today-11461391.html/amp",
  },
];
const DAY = 86400000;
const ist = (day: string, time: string) =>
  new Date(`${day}T${time}+05:30`).toISOString();
const round = (n: number) => Math.round(n * 1000) / 1000;
const stations = [
  {
    id: "sample-andheri",
    name: "Andheri Urban (Sample)",
    city: "Mumbai",
    petrol: 3000,
    diesel: 2300,
    cng: 0,
    digital: 0.62,
  },
  {
    id: "sample-panvel",
    name: "Panvel Highway (Sample)",
    city: "Panvel",
    petrol: 1800,
    diesel: 6000,
    cng: 0,
    digital: 0.49,
  },
  {
    id: "sample-thane",
    name: "Thane CNG Hub (Sample)",
    city: "Thane",
    petrol: 2600,
    diesel: 2100,
    cng: 1600,
    digital: 0.68,
  },
];
// Representative price periods, anchored to published Mumbai prices. These are
// sample tariffs, not an exact historical daily retail-price archive.
const rates = {
  Petrol: [
    ["2023-01-01", 106.31],
    ["2024-03-15", 104.21],
    ["2024-06-29", 103.44],
    ["2026-05-25", 111.21],
  ],
  Diesel: [
    ["2023-01-01", 94.27],
    ["2024-03-15", 92.15],
    ["2024-06-29", 89.97],
    ["2026-05-25", 97.83],
  ],
  CNG: [
    ["2023-01-01", 76],
    ["2024-03-06", 73.5],
    ["2024-07-09", 75],
    ["2024-11-24", 77],
    ["2024-12-26", 78],
    ["2025-05-01", 80],
    ["2026-01-01", 86],
    ["2026-09-01", 88],
  ],
} satisfies Record<string, [string, number][]>;

export function generateSampleData(today = localDate()) {
  const endExclusive = new Date(`${today}T00:00:00Z`);
  const start = new Date(endExclusive);
  start.setUTCFullYear(start.getUTCFullYear() - 3);
  // Leap-day anniversaries use the last available day in February.
  if (start.getUTCMonth() !== endExclusive.getUTCMonth()) start.setUTCDate(0);
  const days = Math.round((+endExclusive - +start) / DAY);
  const s = emptyState();
  s.name = "Triveni Fuels (Sample)";
  s.outlet = stations[0].name;
  s.outlets = stations.map((o) => ({
    id: o.id,
    name: o.name,
    city: o.city,
    state: "Maharashtra",
    address: "Synthetic sample station — Mumbai metropolitan region",
    pincode:
      o.city === "Mumbai"
        ? "400069"
        : o.city === "Panvel"
          ? "410206"
          : "400601",
    active: true,
    revision: 1,
  }));
  const outlets = stations.map((o) => o.id);
  const team: (Actor & { email: string })[] = [
    {
      id: "sample-owner",
      tenant: SAMPLE_TENANT,
      name: "Arjun Mehta",
      role: "owner",
      email: SAMPLE_EMAIL,
      outlets,
      active: true,
    },
    {
      id: "sample-accountant",
      tenant: SAMPLE_TENANT,
      name: "Kavita Shah (Sample)",
      role: "accountant",
      email: "accounts@sample.pumpledger.local",
      outlets,
      active: true,
    },
  ];
  let seed = 20231006;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  let serial = 0;
  const id = (kind: string) => `sample-${kind}-${++serial}`;
  const stock = new Map<string, number>();
  const balances = new Map<string, number>();
  const initialMeters: Record<string, number> = {};
  for (const [index, station] of stations.entries()) {
    const manager = `sample-manager-${index + 1}`;
    team.push({
      id: manager,
      tenant: SAMPLE_TENANT,
      name:
        ["Meera Patil", "Sandeep Kulkarni", "Nisha Desai"][index] + " (Sample)",
      role: "supervisor",
      email: `manager${index + 1}@sample.pumpledger.local`,
      outlets: [station.id],
      active: true,
    });
    const crewSize = station.cng ? 5 : 4;
    for (let e = 0; e < crewSize * 3 + 2; e++)
      team.push({
        id: `sample-staff-${index}-${e}`,
        tenant: SAMPLE_TENANT,
        name: `${station.city} Attendant ${String(e + 1).padStart(2, "0")} (Sample)`,
        role: "operator",
        email: `attendant${index + 1}-${e + 1}@sample.pumpledger.local`,
        outlets: [station.id],
        active: true,
      });
    for (const fuel of [
      "Petrol",
      "Diesel",
      ...(station.cng ? ["CNG"] : []),
    ] as (keyof typeof rates)[]) {
      const product = `${station.id}-${fuel.toLowerCase()}`;
      const prices = rates[fuel].map(([day, price]) => ({
        price,
        at: ist(day, "06:00:00"),
      }));
      s.products.push({
        id: product,
        name: fuel,
        unit: fuel === "CNG" ? "kg" : "L",
        outlet: station.id,
        price: prices.filter((p) => p.at <= ist(today, "00:00:00")).at(-1)!
          .price,
        prices,
      });
      const tank = fuel === "CNG" ? "" : `${product}-tank`;
      if (tank) {
        const capacity = fuel === "Petrol" ? 20000 : 30000,
          opening = capacity * 0.7;
        s.tanks.push({
          id: tank,
          name: `${station.city} · ${fuel} tank`,
          product,
          capacity,
          opening,
          measured: null,
          measuredAt: null,
          outlet: station.id,
          reserve: 5000,
          calibration: [
            { height: 0, volume: 0 },
            { height: 250, volume: capacity },
          ],
        });
        stock.set(tank, milli(opening));
      }
      for (let n = 0; n < (fuel === "CNG" ? 2 : 4); n++) {
        const nozzle = `${product}-n${n + 1}`,
          meter =
            (index + 1) * 100000 +
            (fuel === "Diesel" ? 50000 : fuel === "CNG" ? 80000 : 0) +
            n * 2000;
        s.nozzles.push({
          id: nozzle,
          name: `${station.city} · ${fuel} ${n + 1}`,
          product,
          tank,
          meter,
          outlet: station.id,
        });
        initialMeters[nozzle] = meter;
      }
    }
    for (let c = 0; c < 2; c++) {
      const customer = `${station.id}-customer-${c}`;
      s.customers.push({
        id: customer,
        name: `${station.city} ${c ? "City Taxi Fleet" : "Logistics"} (Sample)`,
        model: "postpaid",
        limit: money(500000),
        threshold: money(50000),
        active: true,
        outlets: [station.id],
        discount: { mode: "none", value: 0 },
        dueDays: 14,
      });
      balances.set(customer, 0);
      for (let v = 0; v < 3; v++)
        s.vehicles.push({
          id: `${customer}-v${v}`,
          customer,
          registration: `MH${["02", "46", "04"][index]}DE${1000 + index * 100 + c * 10 + v}`,
          active: true,
          fuel: `${station.id}-${station.cng && c ? "cng" : "diesel"}`,
          transactionLimit: money(20000),
          dailyLimit: money(40000),
        });
      s.drivers.push({
        id: `${customer}-driver`,
        customer,
        name: `Sample fleet driver ${index + 1}-${c + 1}`,
        active: true,
      });
    }
  }
  for (let dayIndex = 0; dayIndex < days; dayIndex++) {
    const day = new Date(+start + dayIndex * DAY).toISOString().slice(0, 10);
    const date = new Date(`${day}T00:00:00Z`),
      weekday = date.getUTCDay(),
      month = date.getUTCMonth();
    const seasonal = [
      1.04, 1.02, 1.06, 1.03, 1.01, 0.91, 0.87, 0.91, 0.97, 1.06, 1.09, 1.08,
    ][month];
    const growth = 1 + (dayIndex / 365) * 0.035;
    for (const [stationIndex, station] of stations.entries()) {
      const at = ist(day, "23:45:00"),
        manager = `sample-manager-${stationIndex + 1}`,
        digitalIds: string[] = [];
      let digitalGross = 0;
      const crewSize = station.cng ? 5 : 4;
      for (let shift = 0; shift < 3; shift++) {
        const startAt = ist(day, `${String(shift * 8).padStart(2, "0")}:00:00`),
          endsAt = new Date(Date.parse(startAt) + 8 * 3600000).toISOString();
        s.employeeShifts.push({
          id: id("shift"),
          outlet: station.id,
          name: `${["Night", "Morning", "Evening"][shift]} crew · ${day}`,
          employees: Array.from(
            { length: crewSize },
            (_, e) => `sample-staff-${stationIndex}-${shift * crewSize + e}`,
          ),
          startsAt: startAt,
          endsAt,
          status: "completed",
          completedAt: endsAt,
          note: "Synthetic staffing record; readings post separately.",
          revision: 1,
          by: manager,
          history: [],
        });
      }
      const stationFactor = seasonal * growth * (1 + (random() - 0.5) * 0.15);
      for (const product of s.products.filter((p) => p.outlet === station.id)) {
        const fuel = product.name as keyof typeof rates;
        const base =
          fuel === "Petrol"
            ? station.petrol
            : fuel === "Diesel"
              ? station.diesel
              : station.cng;
        const weekend =
          weekday === 0
            ? fuel === "Diesel"
              ? 0.84
              : 1.08
            : weekday === 6
              ? 1.04
              : 1;
        const totalVolume = round(base * stationFactor * weekend);
        const nozzles = s.nozzles.filter((n) => n.product === product.id);
        const testing = fuel === "CNG" ? 0 : 5;
        const tank = s.tanks.find((t) => t.product === product.id);
        if (tank && stock.get(tank.id)! < milli(totalVolume + 5000)) {
          const received =
            Math.floor(
              (tank.capacity * 0.9 - stock.get(tank.id)! / 1000) / 100,
            ) * 100;
          s.receipts.push({
            id: id("delivery"),
            outlet: station.id,
            tank: tank.id,
            quantity: received,
            invoiceQuantity: received,
            supplier: "Sample bulk fuel supplier",
            reference: `SAMPLE-DEL-${stationIndex + 1}-${fuel}-${day}`,
            at: ist(day, "05:00:00"),
          });
          stock.set(tank.id, stock.get(tank.id)! + milli(received));
        }
        const weights = nozzles.map(() => 0.8 + random() * 0.4),
          weightTotal = weights.reduce((a, b) => a + b, 0);
        let assigned = 0;
        for (const [nIndex, nozzle] of nozzles.entries()) {
          const q =
            nIndex === nozzles.length - 1
              ? round(totalVolume - assigned)
              : round((totalVolume * weights[nIndex]) / weightTotal);
          assigned = round(assigned + q);
          const price = product.prices!.filter((p) => p.at <= at).at(-1)!.price,
            sale = valueFor(q, price);
          const credit =
            fuel === "Diesel" && nIndex < 2
              ? Math.round(sale * 0.2)
              : fuel === "CNG" && nIndex === 0
                ? Math.round(sale * 0.12)
                : 0;
          const digitalShare = Math.min(
            0.85,
            station.digital +
              (dayIndex / days) * 0.08 +
              (random() - 0.5) * 0.06,
          );
          const digital = Math.round((sale - credit) * digitalShare),
            cash = sale - credit - digital;
          const reference = `SAMPLE-${stationIndex + 1}-${fuel}-${nIndex + 1}-${day}`,
            readingId = id("reading");
          const r: StationReading = {
            id: readingId,
            outlet: station.id,
            nozzle: nozzle.id,
            product: product.id,
            tank: nozzle.tank,
            productName: fuel,
            nozzleName: nozzle.name,
            unit: product.unit,
            opening: nozzle.meter,
            closing: round(nozzle.meter + q + testing),
            testing,
            returned: testing,
            ownUse: 0,
            sampling: 0,
            price,
            quantity: q,
            outflow: q,
            sale,
            cash,
            digital,
            credit,
            reference,
            at,
            businessDate: day,
            recordedAt: ist(day, "23:55:00"),
            by: manager,
            revision: 1,
            photos: [],
            collections: [],
            history: [],
          };
          for (const channel of ["cash", "digital", "credit"] as const)
            if (r[channel]) {
              const collectionId = id("collection");
              r.collections.push({
                id: collectionId,
                shift: `reading:${r.id}`,
                operator: manager,
                channel,
                amount: r[channel],
                reference: `${reference} ${channel}`,
                at,
              });
              if (channel === "digital") {
                digitalIds.push(collectionId);
                digitalGross += r.digital;
              }
            }
          if (credit) {
            const customer = `${station.id}-customer-${fuel === "CNG" ? 1 : nIndex % 2}`,
              eventId = id("credit");
            r.customer = customer;
            r.accountEvent = eventId;
            r.collections.find((c) => c.channel === "credit")!.customer =
              customer;
            balances.set(customer, balances.get(customer)! + credit);
            s.creditEvents.push({
              id: eventId,
              customer,
              kind: "sale",
              amount: credit,
              at,
              reference,
              outlet: station.id,
              dueAt: new Date(Date.parse(at) + 14 * DAY).toISOString(),
              reading: r.id,
              product: product.id,
            });
            s.accounting.push({
              id: id("posting"),
              source: eventId,
              kind: "sale",
              amount: credit,
              outlet: station.id,
              status: "queued",
              at,
              error: "",
            });
          }
          s.readings.push(r);
          nozzle.meter = r.closing;
          if (nozzle.tank)
            stock.set(nozzle.tank, stock.get(nozzle.tank)! - milli(q));
          s.accounting.push({
            id: id("posting"),
            source: `reading:${r.id}:1`,
            kind: "station-sales",
            amount: cash + digital,
            cash,
            digital,
            difference: 0,
            outlet: station.id,
            status: "queued",
            at,
            error: "",
          });
        }
        if (tank) {
          const book = stock.get(tank.id)! / 1000,
            volume = round(book + (random() - 0.5) * 12);
          const measuredAt = ist(day, "23:50:00");
          s.measurements.push({
            id: id("dip"),
            tank: tank.id,
            outlet: station.id,
            at: measuredAt,
            volume,
            book,
            source: "volume",
            by: manager,
          });
          tank.measured = volume;
          tank.measuredAt = measuredAt;
        }
      }
      // Leave yesterday's receipts available for a manager's next settlement.
      if (dayIndex < days - 1) {
        const fee = Math.round(digitalGross * 0.0015);
        s.settlements.push({
          id: id("settlement"),
          reference: `SAMPLE-BANK-${stationIndex + 1}-${day}`,
          gross: digitalGross,
          fee,
          refund: 0,
          net: digitalGross - fee,
          at: new Date(Date.parse(ist(day, "12:00:00")) + DAY).toISOString(),
          outlet: station.id,
          collectionIds: digitalIds,
          status: "matched",
        });
      }
      if (dayIndex % 7 === 6)
        for (const c of s.customers.filter((c) =>
          c.outlets.includes(station.id),
        )) {
          const amount = -balances.get(c.id)!;
          const eventId = id("repayment"),
            paidAt = ist(day, "23:58:00");
          s.creditEvents.push({
            id: eventId,
            customer: c.id,
            kind: "receipt",
            amount,
            reference: `SAMPLE-RECEIPT-${c.id}-${day}`,
            outlet: station.id,
            at: paidAt,
          });
          s.accounting.push({
            id: id("posting"),
            source: eventId,
            kind: "receipt",
            amount,
            outlet: station.id,
            status: "queued",
            at: paidAt,
            error: "",
          });
          balances.set(c.id, 0);
        }
      if (date.getUTCDate() === 1)
        for (const [name, category, amount] of [
          [
            "Staff payroll",
            "Staff",
            (crewSize * 3 + 2) * 16000 + 28000 + 10000,
          ],
          [
            "Electricity and utilities",
            "Utilities",
            station.cng ? 105000 : 38000,
          ],
          [
            "Routine equipment maintenance",
            "Maintenance",
            station.cng ? 22000 : 14000,
          ],
          ["Office and administration", "Administration", 9500],
        ] as const) {
          const expenseId = id("expense"),
            expenseAt = ist(day, "10:00:00"),
            value = money(Math.round(amount * growth));
          s.expenses.push({
            id: expenseId,
            name: `${name} · ${day.slice(0, 7)} (Sample)`,
            category,
            amount: value,
            outlet: station.id,
            at: expenseAt,
          });
          s.accounting.push({
            id: id("posting"),
            source: expenseId,
            kind: "expense",
            amount: value,
            outlet: station.id,
            status: "queued",
            at: expenseAt,
            error: "",
          });
        }
    }
  }
  const manifest = {
    synthetic: true,
    tenant: SAMPLE_TENANT,
    email: SAMPLE_EMAIL,
    name: s.name,
    from: start.toISOString().slice(0, 10),
    to: new Date(+endExclusive - DAY).toISOString().slice(0, 10),
    days,
    initialMeters,
    assumptions: [
      "Mumbai metropolitan sample network; all people, stations and commercial records are fictional.",
      "4 petrol + 4 diesel nozzles per station; third station adds 2 CNG nozzles (kg).",
      "One end-of-day reading per nozzle; three separate eight-hour employee shifts per station.",
      "Daily station base demand (L petrol/L diesel/kg CNG): urban 3000/2300/0, highway 1800/6000/0, CNG hub 2600/2100/1600; model assumptions, not national averages.",
      "Demand varies by season, weekday, nozzle utilization and deterministic daily noise, growing 3.5% per year.",
      "Tariffs are representative historical price periods using published Mumbai anchors; intermediate periods and some CNG change dates are approximations, not an exact daily price archive.",
      "5 L testing per liquid nozzle/day is returned to tank; no CNG test stock.",
      "Diesel/CNG fleet credit is repaid weekly with 14-day terms and ₹5 lakh limits.",
      "Digital share grows over time. Blended settlement fee 0.15% is a sample assumption (includes zero-fee UPI and card costs). Yesterday remains unsettled.",
      "All accounting postings are queued locally. No external export, bank transaction or provider integration is implied.",
      "Operating expenses exclude fuel purchase costs; gross revenue is not dealer profit.",
    ],
    sources: MARKET_SOURCES,
    counts: {
      stations: s.outlets.length,
      nozzles: s.nozzles.length,
      users: team.length,
      readings: s.readings.length,
      shifts: s.employeeShifts.length,
      deliveries: s.receipts.length,
      measurements: s.measurements.length,
      customers: s.customers.length,
      creditEvents: s.creditEvents.length,
      settlements: s.settlements.length,
      expenses: s.expenses.length,
      accounting: s.accounting.length,
    },
    totals: {
      salesPaise: s.readings.reduce((n, r) => n + r.sale, 0),
      cashPaise: s.readings.reduce((n, r) => n + r.cash, 0),
      digitalPaise: s.readings.reduce((n, r) => n + r.digital, 0),
      creditPaise: s.readings.reduce((n, r) => n + r.credit, 0),
    },
    stations: stations.map((o) => ({
      id: o.id,
      name: o.name,
      nozzles: s.nozzles.filter((n) => n.outlet === o.id).length,
      products: s.products
        .filter((p) => p.outlet === o.id)
        .map((p) => {
          const rows = s.readings.filter((r) => r.product === p.id);
          return {
            name: p.name,
            unit: p.unit,
            quantity: round(rows.reduce((n, r) => n + r.quantity, 0)),
            salesPaise: rows.reduce((n, r) => n + r.sale, 0),
            currentPrice: p.price,
          };
        }),
    })),
  };
  validateSampleData(s, team, manifest);
  return { state: s, team, manifest };
}

export function validateSampleData(
  s: State,
  team: Actor[],
  manifest: {
    from: string;
    to: string;
    days: number;
    initialMeters: Record<string, number>;
  },
) {
  const assert = (ok: boolean, message: string) => {
    if (!ok) throw new Error(`Sample integrity: ${message}`);
  };
  const meters = new Map(
    Object.entries(manifest.initialMeters).map(([id, q]) => [id, milli(q)]),
  );
  const users = new Map(team.map((u) => [u.id, u]));
  const products = new Map(s.products.map((p) => [p.id, p]));
  const collections = new Map<
    string,
    { amount: number; outlet: string; at: string; channel: string }
  >();
  const readingJobs = new Map(s.accounting.map((j) => [j.source, j]));
  const events = new Map(s.creditEvents.map((e) => [e.id, e]));
  const stock = new Map(s.tanks.map((t) => [t.id, milli(t.opening)]));
  const receipts = new Map<string, typeof s.receipts>();
  for (const r of s.receipts) {
    const key = localDate(r.at);
    const list = receipts.get(key) ?? [];
    list.push(r);
    receipts.set(key, list);
  }
  const postedDays = new Set<string>();
  const seen = new Set<string>();
  for (const r of s.readings) {
    assert(!seen.has(r.id), "duplicate reading");
    seen.add(r.id);
    assert(
      r.businessDate >= manifest.from &&
        r.businessDate <= manifest.to &&
        localDate(r.at) === r.businessDate,
      "reading date",
    );
    if (!postedDays.has(r.businessDate)) {
      for (const receipt of receipts.get(r.businessDate) ?? []) {
        const t = s.tanks.find((t) => t.id === receipt.tank)!;
        const next = stock.get(t.id)! + milli(receipt.quantity);
        assert(next <= milli(t.capacity), "tank delivery exceeds capacity");
        stock.set(t.id, next);
      }
      postedDays.add(r.businessDate);
    }
    assert(meters.get(r.nozzle) === milli(r.opening), "meter continuity");
    meters.set(r.nozzle, milli(r.closing));
    const q =
      milli(r.closing) -
      milli(r.opening) -
      milli(r.testing) -
      milli(r.ownUse) -
      milli(r.sampling);
    assert(
      q === milli(r.quantity) &&
        milli(r.outflow) ===
          milli(r.closing) - milli(r.opening) - milli(r.returned),
      "reading quantity",
    );
    assert(
      r.sale === valueFor(r.quantity, r.price) &&
        r.sale === r.cash + r.digital + r.credit,
      "reading payment balance",
    );
    assert(
      [r.sale, r.cash, r.digital, r.credit].every(
        (v) => Number.isSafeInteger(v) && v >= 0,
      ),
      "money precision",
    );
    const p = products.get(r.product)!;
    assert(
      p.outlet === r.outlet &&
        p.unit === r.unit &&
        r.price === p.prices!.filter((p) => p.at <= r.at).at(-1)!.price,
      "product/price snapshot",
    );
    assert(
      users.get(r.by)?.outlets?.includes(r.outlet) ?? false,
      "manager permission",
    );
    for (const c of r.collections) {
      assert(!collections.has(c.id), "duplicate collection");
      collections.set(c.id, { ...c, outlet: r.outlet });
    }
    assert(
      r.collections.reduce((n, c) => n + c.amount, 0) === r.sale,
      "collection balance",
    );
    if (r.credit)
      assert(
        events.get(r.accountEvent!)?.amount === r.credit &&
          events.get(r.accountEvent!)?.reading === r.id,
        "credit link",
      );
    const j = readingJobs.get(`reading:${r.id}:${r.revision}`);
    assert(
      j?.amount === r.cash + r.digital &&
        j.cash === r.cash &&
        j.digital === r.digital,
      "sales accounting balance",
    );
    if (r.tank) {
      const next = stock.get(r.tank)! - milli(r.outflow);
      assert(next >= 0, "negative tank stock");
      stock.set(r.tank, next);
    }
  }
  assert(
    postedDays.size === manifest.days &&
      s.readings.length === s.nozzles.length * manifest.days,
    "daily coverage",
  );
  for (const n of s.nozzles)
    assert(milli(n.meter) === meters.get(n.id), "latest nozzle meter");
  for (const t of s.tanks)
    assert(milli(bookStock(s, t.id)) === stock.get(t.id), "closing book stock");
  const claimed = new Set<string>();
  for (const x of s.settlements) {
    assert(
      x.net === x.gross - x.fee - x.refund && x.net >= 0,
      "settlement net",
    );
    let gross = 0;
    for (const id of x.collectionIds) {
      const c = collections.get(id);
      assert(
        !!c &&
          c.channel === "digital" &&
          c.outlet === x.outlet &&
          c.at <= x.at &&
          !claimed.has(id),
        "settlement receipt",
      );
      claimed.add(id);
      gross += c!.amount;
    }
    assert(gross === x.gross, "settlement matching");
  }
  const debts = new Map<string, number>();
  for (const e of s.creditEvents) {
    const debt = (debts.get(e.customer) ?? 0) + e.amount,
      customer = s.customers.find((c) => c.id === e.customer)!;
    assert(debt >= 0 && debt <= customer.limit, "customer credit limit");
    debts.set(e.customer, debt);
    assert(readingJobs.get(e.id)?.amount === e.amount, "credit accounting");
  }
  for (const sh of s.employeeShifts)
    assert(
      sh.employees.every((id) => users.get(id)?.outlets?.includes(sh.outlet)) &&
        Date.parse(sh.endsAt) > Date.parse(sh.startsAt),
      "shift employees/times",
    );
}
