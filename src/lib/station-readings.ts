import { markNotificationSeen } from "./notifications";
import type { Actor, State, StationReading } from "./domain";
import { bookStock, lineTotal, localDate, milli, rupees } from "./domain";
import { db } from "./store";
import {
  amount,
  getCustomer,
  id,
  management,
  now,
  numberInput,
  outlet,
  owner,
  postAccount,
  scoped,
  text,
} from "./rules";
import { stationTime } from "./employee-shifts";
import {
  allocateReadingPayments,
  readingPaymentAmounts,
  readingDifference,
} from "./reading-payments";

export function meterReference(s: State, nozzle: string) {
  const reading = s.readings.filter((r) => r.nozzle === nozzle).at(-1);
  if (reading)
    return {
      meter: reading.closing,
      at: reading.at,
      key: `${reading.id}:${reading.revision}`,
    };
  const legacy = s.shifts
    .filter((sh) =>
      sh.lines.some((l) => l.nozzle === nozzle && l.closing !== null),
    )
    .at(-1);
  if (legacy)
    return {
      meter: legacy.lines.find((l) => l.nozzle === nozzle)!.closing!,
      at: legacy.endedAt ?? legacy.startedAt,
      key: `legacy:${legacy.id}:${legacy.revision}`,
    };
  const n = s.nozzles.find((n) => n.id === nozzle);
  if (!n) throw new Error("Nozzle not found.");
  return { meter: n.meter, at: "", key: `initial:${n.id}:${n.meter}` };
}

// The caller's mutation transaction covers every row, including media and credit.
export function stationReadingsCommand(
  s: State,
  a: Actor,
  i: Record<string, unknown>,
) {
  management(a);
  const o = outlet(a, s);
  const rows = i.readings;
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    rows.length > s.nozzles.filter((n) => (n.outlet ?? "main") === o).length
  )
    throw new Error("Select at least one station nozzle.");
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row !== "object" || Array.isArray(row))
      throw new Error("Invalid reading row.");
    const nozzle = scoped(s.nozzles, row.nozzle, a);
    if (seen.has(nozzle.id)) throw new Error("Select each nozzle once.");
    seen.add(nozzle.id);
  }
  const at = i.at
    ? stationTime(i.at)
    : new Date(
        Math.max(
          Date.now(),
          ...rows.map((row) => {
            const prior = meterReference(s, row.nozzle).at;
            return (prior ? Date.parse(prior) : 0) + 1;
          }),
        ),
      ).toISOString();
  let allocations: ReturnType<typeof allocateReadingPayments> | undefined;
  let batch: string | undefined;
  let pendingApproval = false;
  if (i.paymentScope === "combined") {
    const capacities = rows.map((row) => {
      const nozzle = scoped(s.nozzles, row.nozzle, a);
      try {
        const calculated = readingCalculation(s, a, { ...row, at });
        return calculated.netSale - calculated.fleetCredit;
      } catch (error) {
        throw new Error(
          `${nozzle.name}: ${error instanceof Error ? error.message : "Invalid reading."}`,
        );
      }
    });
    const payments = readingPaymentAmounts(i);
    pendingApproval =
      capacities.reduce((sum, value) => sum + value, 0) !==
      Object.values(payments).reduce((sum, value) => sum + value, 0);
    allocations = allocateReadingPayments(capacities, payments, true);
    if (amount(i.digital ?? 0))
      throw new Error("Enter UPI and Card separately.");
    if (amount(i.credit ?? 0)) getCustomer(s, i.customer, a);
    batch = id();
  }
  for (const [index, row] of rows.entries()) {
    const nozzle = scoped(s.nozzles, row.nozzle, a);
    try {
      const allocation = allocations?.[index];
      stationReadingCommand(
        s,
        a,
        "station-reading",
        {
          ...row,
          at,
          ...(allocation
            ? {
                ...Object.fromEntries(
                  Object.entries(allocation).map(([channel, value]) => [
                    channel,
                    (value / 100).toFixed(2),
                  ]),
                ),
                digital: "0",
                customer: i.customer,
              }
            : {}),
        },
        { batch, pendingApproval, suppressAlert: !!batch },
      );
      if (batch) {
        const record = s.readings.at(-1)!;
        record.batch = batch;
        record.paymentAllocation = "proportional";
      }
    } catch (error) {
      throw new Error(
        `${nozzle.name}: ${error instanceof Error ? error.message : "Unable to save reading."}`,
      );
    }
  }
  if (batch && pendingApproval) {
    const records = s.readings.filter((r) => r.batch === batch);
    readingAlert(s, records);
  }
}

function readingAlert(s: State, records: StationReading[]) {
  const difference = records.reduce((sum, r) => sum + readingDifference(r), 0);
  s.alerts.push({
    id: id(),
    outlet: records[0].outlet,
    reading: records[0].id,
    ownerOnly: true,
    seenBy: [],
    text: `Payment mismatch · ${records.length > 1 ? `${records.length} nozzles` : records[0].nozzleName} · ${difference >= 0 ? "Shortage" : "Excess"} ${rupees(Math.abs(difference))} · Owner approval required.`,
    at: now(),
    read: false,
  });
}

export function approveReadingCommand(
  s: State,
  a: Actor,
  i: Record<string, unknown>,
) {
  owner(a);
  const target = i.station
    ? s.readings.find((r) => r.id === i.reading && r.outlet === i.station)
    : undefined;
  const reviewer = i.station ? { ...a, outlet: target?.outlet ?? "" } : a;
  outlet(reviewer, s);
  const reading = scoped(s.readings, i.reading, reviewer);
  if (Number(i.revision) !== reading.revision)
    throw new Error("Reading changed. Refresh before approving.");
  if (reading.approval?.status !== "pending")
    throw new Error("Reading is not awaiting approval.");
  const note = text(i.note, 500);
  const records = reading.batch
    ? s.readings.filter(
        (r) => r.batch === reading.batch && r.approval?.status === "pending",
      )
    : [reading];
  for (const r of records) {
    r.history.push({
      at: now(),
      by: a.id,
      reason: `Payment variance approved: ${note}`,
      snapshot: JSON.stringify(r),
    });
    r.approval = { status: "approved", at: now(), by: a.id, note };
    r.revision++;
  }
  for (const alert of s.alerts)
    if (records.some((r) => r.id === alert.reading))
      markNotificationSeen(alert, a.id);
}

function photo(a: Actor, evidence: unknown) {
  if (!evidence) return undefined;
  const bytes = Buffer.from(String(evidence), "base64");
  const png = bytes
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if ((!png && !jpeg) || bytes.length > 3 * 1024 * 1024)
    throw new Error("Upload a valid PNG or JPEG under 3 MB.");
  const key = id();
  db.prepare("INSERT INTO media VALUES(?,?,?,?,?,?,?)").run(
    key,
    a.tenant,
    a.outlet ?? "main",
    a.id,
    png ? "image/png" : "image/jpeg",
    bytes,
    now(),
  );
  return key;
}

function accounting(s: State, r: StationReading, reverse = false) {
  const sign = reverse ? -1 : 1;
  s.accounting.push({
    id: id(),
    source: `reading:${r.id}:${r.revision}${reverse ? ":reversal" : ""}`,
    kind: reverse ? "station-sales-reversal" : "station-sales",
    amount: sign * (r.sale - r.credit),
    cash: sign * r.cash,
    digital: sign * r.digital,
    difference: sign * readingDifference(r),
    outlet: r.outlet,
    status: "queued",
    at: r.at,
    error: "",
  });
}

function readingCalculation(
  s: State,
  a: Actor,
  i: Record<string, unknown>,
  prior?: StationReading,
) {
  const o = outlet(a, s);
  const n = scoped(s.nozzles, prior?.nozzle ?? i.nozzle, a);
  if (
    s.reservations.some(
      (r) =>
        r.nozzle === n.id &&
        r.status === "reserved" &&
        Date.parse(r.expires) > Date.now(),
    )
  )
    throw new Error(
      "Confirm or cancel pending fleet authorizations for this nozzle before posting its reading.",
    );
  if (
    s.shifts.some(
      (sh) =>
        sh.outlet === o &&
        sh.status !== "approved" &&
        sh.lines.some((l) => l.nozzle === n.id),
    )
  )
    throw new Error(
      "Complete and sign off the legacy reading session for this nozzle first.",
    );
  const p = scoped(s.products, n.product, a);
  const reference = meterReference(s, n.id);
  if (!prior && String(i.baseline ?? "") !== reference.key)
    throw new Error(
      "The nozzle reference changed. Refresh before recording the next reading.",
    );
  const at =
    prior?.at ??
    (i.at
      ? stationTime(i.at)
      : new Date(
          Math.max(
            Date.now(),
            (reference.at ? Date.parse(reference.at) : 0) + 1,
          ),
        ).toISOString());
  if (Date.parse(at) > Date.now() + 60000)
    throw new Error("Future readings are not accepted.");
  if (!prior && reference.at && Date.parse(at) <= Date.parse(reference.at))
    throw new Error("Reading time must follow the previous recorded reading.");
  const opening = prior?.opening ?? reference.meter;
  const closing = numberInput(i.closing),
    testing = numberInput(i.testing ?? 0),
    returned = numberInput(i.returned ?? 0),
    ownUse = numberInput(i.ownUse ?? 0),
    sampling = numberInput(i.sampling ?? 0);
  const resetBefore = String(i.resetBefore ?? "")
      ? numberInput(i.resetBefore)
      : undefined,
    resetAfter = String(i.resetAfter ?? "")
      ? numberInput(i.resetAfter)
      : undefined;
  if (resetBefore !== undefined || resetAfter !== undefined) {
    if (
      resetBefore === undefined ||
      resetAfter === undefined ||
      resetBefore < opening ||
      closing < resetAfter
    )
      throw new Error("Complete valid before/after reset evidence.");
    text(i.reason, 500);
  }
  const price = prior?.price ?? p.price;
  // Snapshot the price at observation time, including a backdated observation.
  const effectivePrice = prior
    ? price
    : ([...(p.prices ?? [])]
        .reverse()
        .find((x) => Date.parse(x.at) <= Date.parse(at))?.price ?? p.price);
  const totals = lineTotal({
    nozzle: n.id,
    operator: a.id,
    opening,
    closing,
    testing,
    returned,
    ownUse,
    sampling,
    resetBefore,
    resetAfter,
    price: effectivePrice,
    unit: p.unit,
  })!;
  const throughput = totals.quantity + testing + ownUse + sampling;
  if (milli(throughput) < 0 || totals.quantity < 0 || returned > testing)
    throw new Error(
      "Closing must follow opening; adjustments cannot exceed throughput and returned testing cannot exceed testing.",
    );
  const fleet = prior
    ? s.creditEvents.filter((e) => prior.fleetEvents?.includes(e.id))
    : s.creditEvents.filter(
        (e) =>
          e.meterNozzle === n.id &&
          !e.reading &&
          e.kind === "sale" &&
          Date.parse(e.at) <= Date.parse(at),
      );
  const fleetCredit = fleet.reduce((sum, e) => sum + e.amount, 0),
    fleetDiscount = fleet.reduce((sum, e) => sum + (e.discount ?? 0), 0);
  if (
    fleet.reduce((sum, e) => sum + milli(e.quantity ?? 0), 0) >
    milli(totals.quantity)
  )
    throw new Error(
      "Meter sales quantity cannot be less than confirmed fleet fueling on this nozzle.",
    );
  const netSale = totals.value - fleetDiscount;
  return {
    n,
    p,
    at,
    opening,
    closing,
    testing,
    returned,
    ownUse,
    sampling,
    resetBefore,
    resetAfter,
    effectivePrice,
    totals,
    fleet,
    fleetCredit,
    fleetDiscount,
    netSale,
  };
}

export function stationReadingCommand(
  s: State,
  a: Actor,
  action: string,
  i: Record<string, unknown>,
  options: {
    batch?: string;
    pendingApproval?: boolean;
    suppressAlert?: boolean;
  } = {},
) {
  management(a);
  const o = outlet(a, s);
  const prior =
    action === "station-reading-correct"
      ? scoped(s.readings, i.reading, a)
      : undefined;
  if (prior) {
    owner(a);
    if (prior.batch && prior.approval?.status === "pending")
      throw new Error(
        "Approve the batch payment variance before correcting individual readings.",
      );
    if (Number(i.revision) !== prior.revision)
      throw new Error("Reading changed. Refresh before correcting.");
    if (
      s.readings.filter((r) => r.nozzle === prior.nozzle).at(-1)?.id !==
      prior.id
    )
      throw new Error(
        "A later reading depends on this record. Only the latest nozzle reading can be corrected.",
      );
    if (
      prior.collections.some((c) =>
        s.settlements.some((x) => x.collectionIds.includes(c.id)),
      )
    )
      throw new Error(
        "Return the matched settlement for review before correcting this reading.",
      );
    text(i.reason, 500);
  }
  const {
    n,
    p,
    at,
    opening,
    closing,
    testing,
    returned,
    ownUse,
    sampling,
    resetBefore,
    resetAfter,
    effectivePrice,
    totals,
    fleet,
    fleetCredit,
    fleetDiscount,
    netSale,
  } = readingCalculation(s, a, i, prior);
  const upi = amount(i.upi ?? 0),
    card = amount(i.card ?? 0),
    legacyDigital = amount(i.digital ?? 0);
  const cash = amount(i.cash ?? 0),
    digital = legacyDigital + upi + card,
    additionalCredit = amount(i.credit ?? 0),
    credit = additionalCredit + fleetCredit;
  const ref = text(i.reference, 100);
  if (
    s.readings.some(
      (r) => r.outlet === o && r.id !== prior?.id && r.reference === ref,
    )
  )
    throw new Error("Reading reference is already recorded in this station.");
  if (prior) {
    accounting(s, prior, true);
    if (prior.accountEvent) {
      const event = s.creditEvents.find((e) => e.id === prior.accountEvent)!;
      postAccount(
        s,
        a,
        getCustomer(s, event.customer, a),
        {
          kind: "reversal",
          amount: -event.amount,
          reference: text(i.reason, 500),
          reading: prior.id,
          reverses: event.id,
        },
        false,
      );
    }
  }
  const record: StationReading = {
    id: prior?.id ?? id(),
    outlet: o,
    nozzle: n.id,
    nozzleName: prior?.nozzleName ?? n.name,
    product: p.id,
    productName: prior?.productName ?? p.name,
    tank: n.tank,
    unit: p.unit,
    opening,
    closing,
    testing,
    returned,
    ownUse,
    sampling,
    resetBefore,
    resetAfter,
    price: effectivePrice,
    quantity: totals.quantity,
    outflow: totals.outflow,
    sale: netSale,
    cash,
    digital,
    upi: i.upi !== undefined || i.card !== undefined ? upi : undefined,
    card: i.upi !== undefined || i.card !== undefined ? card : undefined,
    batch: options.batch ?? prior?.batch,
    approval:
      options.pendingApproval || cash + digital + credit !== netSale
        ? { status: "pending" }
        : undefined,
    credit,
    fleetCredit,
    fleetDiscount,
    fleetEvents: fleet.map((e) => e.id),
    reference: ref,
    at,
    businessDate: localDate(at),
    recordedAt: now(),
    by: a.id,
    revision: prior ? prior.revision + 1 : 0,
    photos: [...(prior?.photos ?? [])],
    history: [...(prior?.history ?? [])],
    collections: [],
  };
  if (prior)
    record.history.push({
      at: now(),
      by: a.id,
      reason: text(i.reason, 500),
      snapshot: JSON.stringify(prior),
    });
  const attachment = photo(a, i.evidence);
  if (attachment) record.photos.push(attachment);
  if (additionalCredit) {
    const c = getCustomer(s, i.customer, a);
    const e = postAccount(s, a, c, {
      amount: additionalCredit,
      kind: "sale",
      reference: ref,
      reading: record.id,
      at,
      product: p.id,
    });
    record.customer = c.id;
    record.accountEvent = e.id;
  }
  for (const [channel, value, method] of [
    ["cash", cash, undefined],
    ["digital", legacyDigital, undefined],
    ["digital", upi, "upi"],
    ["digital", card, "card"],
    ["credit", additionalCredit, undefined],
  ] as const) {
    if (value)
      record.collections.push({
        id: id(),
        shift: `reading:${record.id}`,
        operator: a.id,
        channel,
        method,
        amount: value,
        customer: channel === "credit" ? record.customer : undefined,
        reference: `${ref} ${method ?? channel}`,
        at,
      });
  }
  for (const e of fleet) {
    e.reading = record.id;
    record.collections.push({
      id: id(),
      shift: `reading:${record.id}`,
      operator: e.operator ?? a.id,
      channel: "credit",
      amount: e.amount,
      customer: e.customer,
      reference: e.reference,
      at: e.at,
      discount: e.discount,
    });
  }
  if (prior) s.readings[s.readings.indexOf(prior)] = record;
  else s.readings.push(record);
  if (n.tank && bookStock(s, n.tank) < 0)
    throw new Error(
      "Recorded outflow exceeds book stock. Check readings and deliveries.",
    );
  n.meter = closing;
  accounting(s, record);
  if (prior)
    for (const alert of s.alerts)
      if (alert.reading === prior.id) markNotificationSeen(alert, a.id);
  if (record.approval?.status === "pending" && !options.suppressAlert)
    readingAlert(s, [record]);
}
