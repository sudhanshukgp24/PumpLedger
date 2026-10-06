import { markNotificationSeen } from "./notifications";
import {
  type Actor,
  type State,
  bowserStock,
  bookStock,
  shiftTotals,
} from "./domain";
import {
  id,
  now,
  text,
  amount,
  allow,
  owner,
  management,
  finance,
  outlet,
  scoped,
  getShift,
  editable,
  changed,
  getCustomer,
  postAccount,
  accountBalance,
  netPrice,
  pointsBalance,
  expireRewards,
  valueFor,
  numberInput,
} from "./rules";
import { rewardLots } from "./reward-lots";
import { vehicleAllowance } from "./fleet-controls";
import { db } from "./store";
export function extension(
  s: State,
  a: Actor,
  action: string,
  i: Record<string, unknown>,
): boolean {
  const o = a.outlet ?? "main";
  switch (action) {
    case "customer": {
      finance(a);
      const model = i.model === "prepaid" ? "prepaid" : "postpaid";
      s.customers.push({
        id: id(),
        name: text(i.name),
        model,
        limit: model === "postpaid" ? amount(i.limit) : 0,
        threshold: amount(i.threshold ?? 0),
        active: true,
        outlets: [outlet(a, s)],
        discount: { mode: "none", value: 0 },
        dueDays: numberInput(i.dueDays ?? 30, 0),
      });
      break;
    }
    case "customer-settings": {
      finance(a);
      const c = getCustomer(s, i.customer, a);
      c.active = i.active === "yes";
      c.limit = amount(i.limit);
      c.threshold = amount(i.threshold);
      const mode = text(i.mode) as typeof c.discount.mode;
      if (!["none", "percent", "flat", "unit"].includes(mode))
        throw new Error("Invalid discount mode.");
      const value = numberInput(i.value, 2);
      if (mode === "percent" && value > 100)
        throw new Error("Percentage cannot exceed 100.");
      c.discount = { mode, value };
      break;
    }
    case "customer-outlet": {
      owner(a);
      const c = s.customers.find((c) => c.id === i.customer);
      if (!c || !s.outlets.some((x) => x.id === i.outletId))
        throw new Error("Customer or outlet not found.");
      c.outlets = [...new Set([...c.outlets, text(i.outletId)])];
      break;
    }
    case "customer-payment": {
      finance(a);
      const c = getCustomer(s, i.customer, a);
      const value = amount(i.amount);
      if (!value) throw new Error("Receipt must be positive.");
      const reference = text(i.reference);
      if (
        s.creditEvents.some(
          (e) => e.customer === c.id && e.reference === reference,
        )
      )
        throw new Error("Receipt reference already recorded.");
      postAccount(
        s,
        a,
        c,
        { kind: "receipt", amount: -value, reference },
        false,
      );
      break;
    }
    case "customer-refund": {
      finance(a);
      const c = getCustomer(s, i.customer, a);
      const value = amount(i.amount);
      if (
        !value ||
        c.model !== "prepaid" ||
        accountBalance(s, c).available < value
      )
        throw new Error("Refund exceeds available prepaid funds.");
      const reference = text(i.reference);
      if (
        s.creditEvents.some(
          (e) => e.customer === c.id && e.reference === reference,
        )
      )
        throw new Error("Refund reference already recorded.");
      postAccount(s, a, c, { kind: "refund", amount: value, reference });
      break;
    }
    case "vehicle": {
      allow(a, ["owner", "supervisor", "fleet"]);
      const c = getCustomer(s, i.customer, a);
      const registration = text(i.registration).toUpperCase();
      if (
        s.vehicles.some(
          (v) => v.customer === c.id && v.registration === registration,
        )
      )
        throw new Error("Vehicle already exists.");
      s.vehicles.push({
        id: id(),
        customer: c.id,
        registration,
        active: true,
        fuel: String(i.fuel ?? ""),
        transactionLimit: amount(i.transactionLimit ?? 0),
        dailyLimit: amount(i.dailyLimit ?? 0),
      });
      break;
    }
    case "fleet-entity-status": {
      allow(a, ["owner", "supervisor", "fleet"]);
      const rows =
        i.kind === "vehicle"
          ? s.vehicles
          : i.kind === "driver"
            ? s.drivers
            : undefined;
      const entity = rows?.find((x) => x.id === i.entity);
      if (!entity) throw new Error("Fleet identity not found.");
      getCustomer(s, entity.customer, a);
      entity.active = i.active === "yes";
      if (!entity.active) {
        const credentials = s.credentials.filter((c) =>
          i.kind === "vehicle"
            ? c.vehicle === entity.id
            : c.driver === entity.id,
        );
        for (const c of credentials) {
          c.active = false;
          for (const r of s.reservations.filter(
            (r) => r.credential === c.id && r.status === "reserved",
          ))
            r.status = "cancelled";
        }
      }
      break;
    }
    case "vehicle-limits": {
      allow(a, ["owner", "supervisor", "fleet"]);
      const vehicle = s.vehicles.find((v) => v.id === i.vehicle);
      if (!vehicle) throw new Error("Vehicle not found.");
      getCustomer(s, vehicle.customer, a);
      vehicle.transactionLimit = amount(i.transactionLimit);
      vehicle.dailyLimit = amount(i.dailyLimit);
      break;
    }
    case "driver": {
      allow(a, ["owner", "supervisor", "fleet"]);
      const c = getCustomer(s, i.customer, a);
      s.drivers.push({
        id: id(),
        customer: c.id,
        name: text(i.name),
        active: true,
      });
      break;
    }
    case "credential": {
      allow(a, ["owner", "supervisor", "fleet"]);
      const c = getCustomer(s, i.customer, a);
      const v = s.vehicles.find(
          (x) => x.id === i.vehicle && x.customer === c.id && x.active,
        ),
        d = s.drivers.find(
          (x) => x.id === i.driver && x.customer === c.id && x.active,
        );
      if (!v || !d)
        throw new Error(
          "Choose an active vehicle and driver for this account.",
        );
      s.credentials.push({
        id: id(),
        customer: c.id,
        vehicle: v.id,
        driver: d.id,
        active: true,
        token: id(),
        expires: new Date(Date.now() + 90 * 86400000).toISOString(),
      });
      break;
    }
    case "revoke-credential": {
      allow(a, ["owner", "supervisor", "fleet"]);
      const credential = s.credentials.find((x) => x.id === i.credential);
      if (!credential) throw new Error("Credential not found.");
      getCustomer(s, credential.customer, a);
      credential.active = false;
      for (const r of s.reservations.filter(
        (r) => r.credential === credential.id && r.status === "reserved",
      ))
        r.status = "cancelled";
      break;
    }
    case "reserve": {
      allow(a, ["owner", "supervisor", "operator"]);
      outlet(a, s);
      const credential = s.credentials.find(
        (x) =>
          x.token === i.token && x.active && Date.parse(x.expires) > Date.now(),
      );
      if (!credential)
        throw new Error("Credential invalid, expired or revoked.");
      const c = getCustomer(s, credential.customer, a);
      const v = s.vehicles.find((x) => x.id === credential.vehicle && x.active),
        d = s.drivers.find((x) => x.id === credential.driver && x.active);
      if (!v || !d || !c.active)
        throw new Error("Account, vehicle or driver inactive.");
      const sh = i.shift ? getShift(s, i.shift, a) : undefined;
      if (sh) editable(sh, i);
      if (sh && sh.status !== "open")
        throw new Error("Fueling requires an active shift.");
      const p = scoped(s.products, i.product, a);
      const nozzle = !sh ? scoped(s.nozzles, i.nozzle, a) : undefined;
      if (nozzle && nozzle.product !== p.id)
        throw new Error("Choose the nozzle for this fuel product.");
      if (
        nozzle &&
        s.shifts.some(
          (x) =>
            x.status !== "approved" &&
            x.lines.some((l) => l.nozzle === nozzle.id),
        )
      )
        throw new Error("Complete the legacy session for this nozzle first.");
      if (v.fuel && v.fuel !== p.id)
        throw new Error("Vehicle not authorized for this fuel.");
      if (
        sh &&
        !sh.lines.some(
          (l) =>
            l.operator === (a.role === "operator" ? a.id : i.operator) &&
            s.nozzles.find((n) => n.id === l.nozzle)?.product === p.id,
        )
      )
        throw new Error("Operator has no assigned nozzle for this fuel.");
      const value = amount(i.amount);
      if (!value || accountBalance(s, c).available < value)
        throw new Error("Insufficient account balance or credit limit.");
      if (v.transactionLimit && value > v.transactionLimit)
        throw new Error("Authorization exceeds the vehicle transaction limit.");
      if (value > vehicleAllowance(s, v).dailyAvailable)
        throw new Error(
          "Authorization exceeds the remaining vehicle daily limit.",
        );
      s.reservations.push({
        id: id(),
        customer: c.id,
        credential: credential.id,
        amount: value,
        status: "reserved",
        expires: new Date(Date.now() + 15 * 60000).toISOString(),
        at: now(),
        outlet: o,
        shift: sh?.id ?? "",
        nozzle: nozzle?.id,
        price: !sh ? p.price : undefined,
        operator: a.role === "operator" ? a.id : sh ? text(i.operator) : a.id,
        product: p.id,
      });
      break;
    }
    case "commit": {
      allow(a, ["owner", "supervisor", "operator"]);
      const r = scoped(s.reservations, i.reservation, a);
      if (r.status !== "reserved" || Date.parse(r.expires) <= Date.now())
        throw new Error("Authorization expired or already used.");
      if (a.role === "operator" && r.operator !== a.id)
        throw new Error("Authorization belongs to another operator.");
      const credential = s.credentials.find(
        (x) => x.id === r.credential && x.active,
      );
      if (!credential) throw new Error("Credential was revoked.");
      const sh = r.shift ? getShift(s, r.shift, a) : undefined;
      if (sh) editable(sh, i);
      if (sh && sh.status !== "open")
        throw new Error("Shift ended before fueling confirmation.");
      const c = getCustomer(s, r.customer, a),
        p = scoped(s.products, r.product, a);
      const q = numberInput(i.quantity);
      if (!q) throw new Error("Fuel quantity must be positive.");
      const price = sh
        ? sh.lines.find(
            (l) =>
              l.operator === r.operator &&
              s.nozzles.find((n) => n.id === l.nozzle)?.product === p.id,
          )!.price
        : r.price!;
      const values = netPrice(valueFor(q, price), q, c);
      if (values.net > r.amount)
        throw new Error(
          "Actual amount exceeds authorization. Cancel and authorize the correct amount.",
        );
      const vehicle = s.vehicles.find(
          (v) => v.id === credential.vehicle && v.active,
        ),
        driver = s.drivers.find((d) => d.id === credential.driver && d.active);
      if (!vehicle || !driver) throw new Error("Fleet identity is inactive.");
      if (
        (vehicle.transactionLimit && values.net > vehicle.transactionLimit) ||
        values.net > vehicleAllowance(s, vehicle).dailyAvailable + r.amount
      )
        throw new Error("Actual fueling exceeds the current vehicle limit.");
      r.status = "committed";
      const e = postAccount(s, a, c, {
        amount: values.net,
        kind: "sale",
        reference: `Fueling ${r.id}`,
        shift: r.shift || undefined,
        meterNozzle: r.nozzle,
        operator: r.operator,
        vehicle: credential.vehicle,
        driver: credential.driver,
        product: p.id,
        quantity: q,
        gross: values.gross,
        discount: values.discount,
      });
      r.event = e.id;
      if (sh)
        (sh.collections ??= []).push({
          id: id(),
          shift: sh.id,
          operator: r.operator,
          channel: "credit",
          amount: values.net,
          reference: e.reference,
          at: now(),
          customer: c.id,
          discount: values.discount,
        });
      if (sh) changed(sh);
      break;
    }
    case "cancel-reservation": {
      allow(a, ["owner", "supervisor", "operator"]);
      const r = scoped(s.reservations, i.reservation, a);
      if (a.role === "operator" && r.operator !== a.id)
        throw new Error("Authorization belongs to another operator.");
      if (r.status !== "reserved")
        throw new Error("Only pending authorizations can be cancelled.");
      r.status = "cancelled";
      break;
    }
    case "loyalty-config": {
      owner(a);
      s.loyalty = {
        enabled: i.enabled === "yes",
        pointsPerRupee: numberInput(i.rate, 2),
        redemptionPaise: amount(i.value),
        minimum: numberInput(i.minimum, 0),
        expiryDays: numberInput(i.expiryDays, 0),
        goldSpend: amount(i.goldSpend),
        goldVisits: numberInput(i.goldVisits, 0),
        referralPoints: numberInput(i.referralPoints, 0),
      };
      if (!s.loyalty.expiryDays || !s.loyalty.redemptionPaise)
        throw new Error("Expiry and redemption value must be positive.");
      break;
    }
    case "member": {
      management(a);
      const phone = text(i.phone, 20);
      if (!/^\+?[0-9]{10,15}$/.test(phone))
        throw new Error("Enter a valid phone number.");
      if (s.members.some((m) => m.phone === phone))
        throw new Error("Member already exists.");
      const ref = String(i.referral ?? "").trim();
      const referredBy = ref
        ? s.members.find((m) => m.referral === ref)?.id
        : undefined;
      if (ref && !referredBy) throw new Error("Referral code not found.");
      s.members.push({
        id: id(),
        name: text(i.name),
        phone,
        active: true,
        token: id(),
        referral: id().slice(0, 8).toUpperCase(),
        referredBy,
      });
      break;
    }
    case "earn": {
      allow(a, ["owner", "supervisor", "operator"]);
      outlet(a, s);
      expireRewards(s);
      if (!s.loyalty.enabled)
        throw new Error("Loyalty program is not enabled.");
      const m = s.members.find(
        (m) => (m.id === i.member || m.token === i.token) && m.active,
      );
      if (!m) throw new Error("Member not found.");
      const reference = text(i.reference);
      const sh = getShift(s, i.shift, a);
      if (
        s.rewards.some(
          (e) =>
            e.kind === "earn" &&
            e.reference === `${sh.id}:${reference}` &&
            e.outlet === o,
        )
      )
        throw new Error("Purchase reference already rewarded.");
      if (sh.status !== "open") throw new Error("Choose the active shift.");
      const value = amount(i.amount);
      if (!value) throw new Error("Purchase amount must be positive.");
      const points = Math.floor((value / 100) * s.loyalty.pointsPerRupee);
      s.rewards.push({
        id: id(),
        member: m.id,
        kind: "earn",
        expiresAt: new Date(
          Date.now() + s.loyalty.expiryDays * 86400000,
        ).toISOString(),
        points,
        at: now(),
        reference: `${sh.id}:${reference}`,
        outlet: o,
        amount: value,
        savings: 0,
        fulfilled: true,
      });
      if (
        m.referredBy &&
        !s.rewards.some((e) => e.reference === `Referral ${m.id}`)
      )
        s.rewards.push({
          id: id(),
          member: m.referredBy,
          kind: "earn",
          expiresAt: new Date(
            Date.now() + s.loyalty.expiryDays * 86400000,
          ).toISOString(),
          points: s.loyalty.referralPoints,
          at: now(),
          reference: `Referral ${m.id}`,
          outlet: o,
          amount: 0,
          savings: 0,
          fulfilled: true,
        });
      break;
    }
    case "redeem": {
      management(a);
      outlet(a, s);
      expireRewards(s);
      const m = s.members.find((m) => m.id === i.member && m.active);
      if (!m || !s.loyalty.enabled)
        throw new Error("Active loyalty program and member required.");
      const points = numberInput(i.points, 0);
      if (points < s.loyalty.minimum || points > pointsBalance(s, m.id))
        throw new Error("Redemption below minimum or above available points.");
      const reference = text(i.reference);
      if (
        s.rewards.some(
          (e) =>
            e.member === m.id &&
            e.kind === "redeem" &&
            e.reference === reference,
        )
      )
        throw new Error("Redemption reference already recorded.");
      s.rewards.push({
        id: id(),
        member: m.id,
        kind: "redeem",
        points: -points,
        at: now(),
        reference,
        outlet: o,
        amount: 0,
        savings: points * s.loyalty.redemptionPaise,
        fulfilled: false,
      });
      break;
    }
    case "fulfill-reward": {
      management(a);
      const e = s.rewards.find(
        (e) => e.id === i.event && e.outlet === o && e.kind === "redeem",
      );
      if (!e || e.fulfilled || s.rewards.some((r) => r.reverses === e.id))
        throw new Error("Pending redemption not found or already reversed.");
      e.fulfilled = true;
      break;
    }
    case "reverse-reward": {
      management(a);
      const e = s.rewards.find((e) => e.id === i.event && e.outlet === o);
      if (
        !e ||
        s.rewards.some((x) => x.reverses === e.id) ||
        e.kind === "reverse" ||
        e.kind === "expire"
      )
        throw new Error("Reward already reversed or not reversible.");
      if (
        e.points > 0 &&
        (rewardLots(s, e.member).find((l) => l.event.id === e.id)?.remaining ??
          0) < e.points
      )
        throw new Error(
          "Earned points already spent; investigate before refunding.",
        );
      s.rewards.push({
        id: id(),
        member: e.member,
        kind: "reverse",
        points: -e.points,
        at: now(),
        reference: text(i.reason, 500),
        outlet: o,
        amount: -e.amount,
        savings: e.fulfilled ? -e.savings : 0,
        fulfilled: true,
        reverses: e.id,
      });
      break;
    }
    case "expense": {
      finance(a);
      const value = amount(i.amount);
      if (!value) throw new Error("Expense must be positive.");
      const e = {
        id: id(),
        name: text(i.name),
        category: text(i.category),
        amount: value,
        at: now(),
        outlet: outlet(a, s),
      };
      s.expenses.push(e);
      s.accounting.push({
        id: id(),
        source: e.id,
        kind: "expense",
        amount: value,
        outlet: o,
        status: "queued",
        at: now(),
        error: "",
      });
      break;
    }
    case "void-expense": {
      finance(a);
      const e = scoped(s.expenses, i.expense, a);
      if (e.voided) throw new Error("Already voided.");
      e.voided = true;
      e.reason = text(i.reason, 500);
      s.accounting.push({
        id: id(),
        source: `void:${e.id}`,
        kind: "expense-reversal",
        amount: -e.amount,
        outlet: o,
        status: "queued",
        at: now(),
        error: "",
      });
      break;
    }
    case "settlement": {
      finance(a);
      const reference = text(i.reference);
      if (
        s.settlements.some((x) => x.outlet === o && x.reference === reference)
      )
        throw new Error("Settlement reference already imported.");
      const gross = amount(i.gross),
        fee = amount(i.fee),
        refund = amount(i.refund),
        net = amount(i.net);
      if (gross - fee - refund !== net)
        throw new Error("Net must equal gross minus fees and refunds.");
      s.settlements.push({
        id: id(),
        reference,
        gross,
        fee,
        refund,
        net,
        at: now(),
        outlet: outlet(a, s),
        collectionIds: [],
        status: "unmatched",
      });
      break;
    }
    case "settlement-import": {
      finance(a);
      const rows = String(i.csv ?? "")
        .trim()
        .split("\n");
      if (rows.shift()?.trim() !== "reference,gross,fee,refund,net")
        throw new Error("Use CSV header: reference,gross,fee,refund,net");
      if (rows.length > 1000) throw new Error("Import at most 1000 rows.");
      for (const row of rows.filter((r) => r.trim())) {
        const [reference, g, f, r, n, ...extra] = row.trim().split(",");
        if (extra.length) throw new Error("Invalid CSV row.");
        const gross = amount(g),
          fee = amount(f),
          refund = amount(r),
          net = amount(n);
        if (gross - fee - refund !== net)
          throw new Error("CSV net does not reconcile.");
        if (
          s.settlements.some((x) => x.outlet === o && x.reference === reference)
        )
          throw new Error(
            `Duplicate reference ${reference}. Nothing imported.`,
          );
        s.settlements.push({
          id: id(),
          reference: text(reference),
          gross,
          fee,
          refund,
          net,
          at: now(),
          outlet: outlet(a, s),
          collectionIds: [],
          status: "unmatched",
        });
      }
      break;
    }
    case "match-settlement": {
      finance(a);
      const settlement = scoped(s.settlements, i.settlement, a);
      if (settlement.status === "matched")
        throw new Error("Settlement already matched.");
      const ids = text(i.collections, 4000)
        .split(",")
        .map((s) => s.trim());
      if (new Set(ids).size !== ids.length)
        throw new Error("Duplicate receipt selection.");
      const receipts = [
        ...s.shifts
          .filter((sh) => sh.outlet === o)
          .flatMap((sh) => sh.collections ?? []),
        ...s.readings
          .filter((r) => r.outlet === o && r.approval?.status !== "pending")
          .flatMap((r) => r.collections),
      ].filter(
        (c) => ids.includes(c.id) && c.channel === "digital" && !c.voided,
      );
      if (
        receipts.length !== ids.length ||
        receipts.some((c) =>
          s.settlements.some((x) => x.collectionIds.includes(c.id)),
        )
      )
        throw new Error("Receipt unavailable or already matched.");
      if (receipts.reduce((sum, c) => sum + c.amount, 0) !== settlement.gross)
        throw new Error("Selected gross receipts must equal settlement gross.");
      settlement.collectionIds = ids;
      settlement.status = "matched";
      break;
    }
    case "unmatch-settlement": {
      finance(a);
      const settlement = scoped(s.settlements, i.settlement, a);
      if (settlement.status !== "matched")
        throw new Error("Only matched settlements can be returned for review.");
      text(i.reason, 500);
      settlement.status = "unmatched";
      settlement.collectionIds = [];
      break;
    }
    case "bowser": {
      management(a);
      const product = scoped(s.products, i.product, a);
      if (product.unit !== "L") throw new Error("Bowser requires liquid fuel.");
      const capacity = numberInput(i.capacity);
      if (!capacity) throw new Error("Capacity must be positive.");
      s.bowsers.push({
        id: id(),
        name: text(i.name),
        product: product.id,
        capacity,
        outlet: outlet(a, s),
      });
      break;
    }
    case "transfer": {
      management(a);
      const tank = scoped(s.tanks, i.tank, a),
        bowser = scoped(s.bowsers, i.bowser, a),
        q = numberInput(i.quantity);
      if (
        tank.product !== bowser.product ||
        q <= 0 ||
        q > bookStock(s, tank.id) ||
        q + bowserStock(s, bowser.id) > bowser.capacity
      )
        throw new Error(
          "Transfer requires matching fuel and available stock/capacity.",
        );
      s.transfers.push({
        id: id(),
        tank: tank.id,
        bowser: bowser.id,
        quantity: q,
        at: now(),
        outlet: o,
      });
      break;
    }
    case "order": {
      management(a);
      const bowser = scoped(s.bowsers, i.bowser, a),
        customer = getCustomer(s, i.customer, a),
        q = numberInput(i.quantity);
      if (!q || !numberInput(i.price, 2))
        throw new Error("Order quantity and price must be positive.");
      s.orders.push({
        id: id(),
        customer: customer.id,
        bowser: bowser.id,
        quantity: q,
        price: numberInput(i.price, 2),
        status: "scheduled",
        address: text(i.address, 500),
        driver: text(i.driver),
        at: now(),
        outlet: o,
      });
      break;
    }
    case "deliver-order": {
      management(a);
      const order = scoped(s.orders, i.order, a);
      if (order.status !== "scheduled")
        throw new Error("Order already completed or cancelled.");
      if (order.quantity > bowserStock(s, order.bowser))
        throw new Error("Load sufficient bowser stock before delivery.");
      const c = getCustomer(s, order.customer, a);
      const q = order.quantity;
      const values = netPrice(valueFor(q, order.price), q, c);
      const e = postAccount(s, a, c, {
        kind: "sale",
        amount: values.net,
        reference: `Delivery ${order.id}`,
        quantity: q,
        gross: values.gross,
        discount: values.discount,
      });
      order.event = e.id;
      order.proof = text(i.proof, 500);
      order.status = "delivered";
      order.deliveredAt = now();
      break;
    }
    case "cancel-order": {
      management(a);
      const order = scoped(s.orders, i.order, a);
      if (order.status !== "scheduled")
        throw new Error("Only scheduled orders can be cancelled.");
      order.status = "cancelled";
      break;
    }
    case "read-alert": {
      allow(a, ["owner", "supervisor"]);
      const alert = scoped(s.alerts, i.alert, a);
      if (alert.ownerOnly && a.role !== "owner")
        throw new Error("Owner access required.");
      markNotificationSeen(alert, a.id);
      break;
    }
    default:
      return false;
  }
  return true;
}
