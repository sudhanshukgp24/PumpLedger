import { notificationCommand } from "./notifications";
import { db, mutate, users, hashPassword, fingerprint } from "./store";
import {
  shiftTotals,
  bookStock,
  lineTotal,
  localDate,
  type Actor,
} from "./domain";
import {
  id,
  now,
  text,
  amount,
  management,
  finance,
  owner,
  outlet,
  scoped,
  getShift,
  editable,
  changed,
  getCustomer,
  postAccount,
  numberInput,
  safeDate,
} from "./rules";
import { manageStation } from "./stations";
import { extension } from "./modules";
import {
  stationReadingCommand,
  stationReadingsCommand,
  approveReadingCommand,
} from "./station-readings";
import { employeeShiftCommand } from "./employee-shifts";
export function execute(
  actor: Actor,
  action: string,
  input: Record<string, unknown>,
) {
  if (input.capturedAt) safeDate(input.capturedAt);
  mutate(
    actor,
    action,
    (s) => {
      const o = actor.outlet ?? "main";
      if (
        s.outlets.find((x) => x.id === o)?.active === false &&
        ![
          "configure",
          "add-outlet",
          "archive-outlet",
          "restore-outlet",
          "delete-outlet",
          "password",
          "notification-seen",
          "notification-unseen",
          "notifications-seen",
          ...(action === "station-reading-approve" && input.station
            ? [action]
            : []),
        ].includes(action)
      )
        throw new Error(
          "This station is archived. Restore it before recording new activity.",
        );
      switch (action) {
        case "notification-seen":
        case "notification-unseen":
        case "notifications-seen":
          notificationCommand(s, actor, action, input);
          break;
        case "station-reading-approve":
          approveReadingCommand(s, actor, input);
          break;
        case "station-readings":
          stationReadingsCommand(s, actor, input);
          break;
        case "employee-shift-create":
        case "employee-shift-update":
        case "employee-shift-complete":
        case "employee-shift-cancel":
          employeeShiftCommand(s, actor, action, input);
          break;
        case "station-reading":
        case "station-reading-correct":
          stationReadingCommand(s, actor, action, input);
          break;
        case "archive-outlet":
        case "restore-outlet":
        case "delete-outlet":
          manageStation(s, actor, action, input);
          break;
        case "configure": {
          owner(actor);
          const station = s.outlets.find((x) => x.id === o);
          if (!station) throw new Error("Select the station being edited.");
          if (input.station && input.station !== station.id)
            throw new Error("Select the station being edited before saving.");
          if (
            input.revision !== undefined &&
            Number(input.revision) !== (station.revision ?? 0)
          )
            throw new Error(
              "Station details changed in another session. Refresh before saving.",
            );
          s.name = text(input.name);
          Object.assign(station, pumpDetails(input));
          station.revision = (station.revision ?? 0) + 1;
          if (o === "main") s.outlet = text(input.outlet);
          break;
        }
        case "add-outlet":
          owner(actor);
          s.outlets.push({
            id: id(),
            ...pumpDetails({ ...input, outlet: input.name }),
          });
          break;
        case "staff": {
          owner(actor);
          const role = text(input.role) as Actor["role"];
          if (
            ![
              "supervisor",
              "operator",
              "accountant",
              "fleet",
              "customer",
            ].includes(role)
          )
            throw new Error("Choose an allowed role.");
          const password = text(input.password, 128);
          if (password.length < 12)
            throw new Error("Use a password of at least 12 characters.");
          const email = text(input.email).toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
            throw new Error("Enter a valid email.");
          const customerId = String(input.customerId ?? "");
          if (role === "fleet" && !s.customers.some((c) => c.id === customerId))
            throw new Error("Choose the customer account.");
          if (
            role === "customer" &&
            !s.members.some((m) => m.id === customerId)
          )
            throw new Error("Choose a loyalty member.");
          db.prepare(
            "INSERT INTO users(id,tenant,name,role,email,password,outlets,customer_id) VALUES(?,?,?,?,?,?,?,?)",
          ).run(
            id(),
            actor.tenant,
            text(input.name),
            role,
            email,
            hashPassword(password),
            JSON.stringify([outlet(actor, s)]),
            customerId,
          );
          break;
        }
        case "staff-access": {
          owner(actor);
          const staff = users(actor.tenant, true).find(
            (u) => u.id === input.user,
          );
          if (!staff || staff.id === actor.id || staff.role === "owner")
            throw new Error("Cannot change this user.");
          if (input.active === "no") {
            db.prepare("UPDATE users SET active=0 WHERE id=?").run(staff.id);
            db.prepare("DELETE FROM sessions WHERE user_id=?").run(staff.id);
          } else {
            const target = text(input.outletId);
            if (!s.outlets.some((x) => x.id === target))
              throw new Error("Outlet not found.");
            const grants =
              input.mode === "remove"
                ? (staff.outlets ?? []).filter((x) => x !== target)
                : [...new Set([...(staff.outlets ?? []), target])];
            db.prepare("UPDATE users SET outlets=?,active=1 WHERE id=?").run(
              JSON.stringify(grants),
              staff.id,
            );
            db.prepare("DELETE FROM sessions WHERE user_id=?").run(staff.id);
          }
          break;
        }
        case "password": {
          const password = text(input.password, 128);
          if (password.length < 12)
            throw new Error("Use at least 12 characters.");
          db.prepare("UPDATE users SET password=? WHERE id=? AND tenant=?").run(
            hashPassword(password),
            actor.id,
            actor.tenant,
          );
          db.prepare("DELETE FROM sessions WHERE user_id=?").run(actor.id);
          break;
        }
        case "product": {
          owner(actor);
          const price = numberInput(input.price, 2);
          if (!price) throw new Error("Price must be positive.");
          if (
            s.products.some(
              (p) =>
                p.outlet === o &&
                p.name.toLowerCase() === text(input.name).toLowerCase(),
            )
          )
            throw new Error("Product already exists.");
          s.products.push({
            id: id(),
            name: text(input.name),
            price,
            unit: input.unit === "kg" ? "kg" : "L",
            outlet: outlet(actor, s),
            prices: [{ price, at: now() }],
          });
          break;
        }
        case "price": {
          owner(actor);
          const p = scoped(s.products, input.product, actor);
          if (
            s.creditEvents.some(
              (e) =>
                e.product === p.id &&
                e.meterNozzle &&
                !e.reading &&
                e.kind === "sale",
            ) ||
            s.reservations.some(
              (r) =>
                r.product === p.id &&
                !r.shift &&
                r.status === "reserved" &&
                Date.parse(r.expires) > Date.now(),
            )
          )
            throw new Error(
              "Post meter readings and resolve pending fleet fueling before changing this product price.",
            );
          if (s.shifts.some((sh) => sh.outlet === o && sh.status === "open"))
            throw new Error("Close the active shift before changing price.");
          const price = numberInput(input.price, 2);
          if (!price) throw new Error("Price must be positive.");
          p.price = price;
          (p.prices ??= []).push({ price, at: now() });
          break;
        }
        case "tank": {
          owner(actor);
          const p = scoped(s.products, input.product, actor);
          if (p.unit !== "L") throw new Error("Choose a liquid fuel product.");
          const capacity = numberInput(input.capacity),
            opening = numberInput(input.opening);
          if (!capacity || opening > capacity)
            throw new Error("Opening stock must fit capacity.");
          s.tanks.push({
            id: id(),
            name: text(input.name),
            product: p.id,
            capacity,
            opening,
            measured: null,
            measuredAt: null,
            outlet: outlet(actor, s),
            reserve: 1000,
          });
          break;
        }
        case "calibration": {
          owner(actor);
          const t = scoped(s.tanks, input.tank, actor);
          const points = String(input.points ?? "")
            .split("\n")
            .filter((x) => x.trim())
            .map((row) => {
              const [h, v, ...extra] = row.split(",");
              if (extra.length) throw new Error("Use height,volume rows.");
              return { height: numberInput(h), volume: numberInput(v) };
            })
            .sort((a, b) => a.height - b.height);
          if (
            points.length < 2 ||
            points.some(
              (p, i) =>
                p.volume > t.capacity ||
                (i > 0 &&
                  (p.height === points[i - 1].height ||
                    p.volume < points[i - 1].volume)),
            )
          )
            throw new Error(
              "Calibration needs increasing unique heights and increasing volumes within capacity.",
            );
          t.calibration = points;
          t.reserve = numberInput(input.reserve);
          break;
        }
        case "nozzle": {
          owner(actor);
          const tankId = String(input.tank ?? "");
          const t = tankId ? scoped(s.tanks, tankId, actor) : null;
          const p = t
            ? s.products.find((p) => p.id === t.product)!
            : scoped(s.products, input.product, actor);
          if (!t && p.unit !== "kg")
            throw new Error("Liquid nozzles require a tank.");
          s.nozzles.push({
            id: id(),
            name: text(input.name),
            tank: t?.id ?? "",
            product: p.id,
            meter: numberInput(input.meter),
            outlet: outlet(actor, s),
          });
          break;
        }
        case "start": {
          management(actor);
          outlet(actor, s);
          if (s.shifts.some((sh) => sh.outlet === o && sh.status === "open"))
            throw new Error("Close the active shift first.");
          const nozzles = s.nozzles.filter((n) => n.outlet === o);
          if (s.readings.some((r) => r.outlet === o))
            throw new Error(
              "Use the Readings section for station sales. Employee shifts are managed separately.",
            );
          if (!nozzles.length) throw new Error("Configure nozzles first.");
          const staff = users(actor.tenant);
          const lines = nozzles.map((n) => {
            const operatorId = String(
              input[`operator-${n.id}`] ?? input.operator ?? "",
            );
            const op = staff.find(
              (u) =>
                u.id === operatorId &&
                u.role === "operator" &&
                (u.outlets ?? []).includes(o),
            );
            if (!op) throw new Error(`Choose an operator for ${n.name}.`);
            const previous = s.shifts
              .filter((sh) => sh.outlet === o && sh.status !== "open")
              .slice()
              .reverse()
              .flatMap((sh) => sh.lines)
              .find((l) => l.nozzle === n.id && l.closing !== null);
            const p = s.products.find((p) => p.id === n.product)!;
            return {
              nozzle: n.id,
              operator: op.id,
              opening: previous?.closing ?? n.meter,
              closing: null,
              testing: 0,
              returned: 0,
              price: p.price,
              unit: p.unit,
            };
          });
          s.shifts.push({
            id: id(),
            name: text(input.name),
            outlet: o,
            startedAt: now(),
            businessDate: localDate(),
            endedAt: null,
            approvedAt: null,
            approvedBy: null,
            note: "",
            status: "open",
            handovers: [],
            lines,
            collections: [],
            issues: [],
            history: [],
            revision: 0,
            legacy: false,
          });
          break;
        }
        case "opening": {
          allowOperations(actor);
          const sh = getShift(s, input.shift, actor);
          editable(sh, input);
          const l = sh.lines.find(
            (l) =>
              l.nozzle === input.nozzle &&
              (actor.role !== "operator" || l.operator === actor.id),
          );
          if (!l) throw new Error("Nozzle not assigned to you.");
          if (sh.status !== "open") throw new Error("Shift already ended.");
          const observed = numberInput(input.observed);
          l.observed = observed;
          if (observed !== l.opening)
            (sh.issues ??= []).push({
              id: id(),
              area: "readings",
              description: `Opening differs for ${l.nozzle}: reference ${l.opening}, observed ${observed}`,
              assignee: actor.name,
              resolved: false,
              resolution: "",
              by: actor.id,
              at: now(),
            });
          changed(sh);
          break;
        }
        case "reading": {
          allowOperations(actor);
          const sh = getShift(s, input.shift, actor);
          if (
            s.readings.some((r) => sh.lines.some((l) => l.nozzle === r.nozzle))
          )
            throw new Error(
              "Later independent readings depend on this legacy session. Its meters cannot be changed.",
            );
          editable(sh, input);
          const l = sh.lines.find((l) => l.nozzle === input.nozzle);
          if (!l || (actor.role === "operator" && l.operator !== actor.id))
            throw new Error("Nozzle is not assigned to you.");
          const closing = numberInput(input.closing),
            testing = numberInput(input.testing),
            returned = numberInput(input.returned);
          const ownUse = numberInput(input.ownUse ?? 0),
            sampling = numberInput(input.sampling ?? 0);
          const before = l.closing;
          const resetBefore = String(input.resetBefore ?? "")
              ? numberInput(input.resetBefore)
              : undefined,
            resetAfter = String(input.resetAfter ?? "")
              ? numberInput(input.resetAfter)
              : undefined;
          if (resetBefore !== undefined || resetAfter !== undefined) {
            management(actor);
            if (
              resetBefore === undefined ||
              resetAfter === undefined ||
              resetBefore < l.opening ||
              closing < resetAfter
            )
              throw new Error("Complete valid before/after reset evidence.");
            text(input.reason, 500);
          }
          const throughput =
            resetBefore !== undefined && resetAfter !== undefined
              ? resetBefore - l.opening + closing - resetAfter
              : closing - l.opening;
          if (
            throughput < 0 ||
            testing + ownUse + sampling > throughput ||
            returned > testing
          )
            throw new Error(
              "Closing must follow opening; adjustments cannot exceed throughput.",
            );
          if (
            before !== null &&
            (before !== closing ||
              l.testing !== testing ||
              l.returned !== returned ||
              (l.ownUse !== undefined && l.ownUse !== ownUse) ||
              (l.sampling !== undefined && l.sampling !== sampling))
          ) {
            text(input.reason, 500);
            if (
              s.shifts.some(
                (x) =>
                  x.outlet === o &&
                  Date.parse(x.startedAt) > Date.parse(sh.startedAt),
              )
            )
              throw new Error(
                "A later shift depends on this reading. Correct dependent shifts first.",
              );
          }
          Object.assign(l, {
            closing,
            testing,
            returned,
            ownUse,
            sampling,
            resetBefore,
            resetAfter,
          });
          (l.corrections ??= []).push({
            at: now(),
            by: actor.id,
            before,
            after: closing,
            reason: String(input.reason ?? "Initial capture"),
          });
          if (input.evidence) {
            const bytes = Buffer.from(String(input.evidence), "base64");
            const png = bytes
                .subarray(0, 8)
                .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
              jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
            if ((!png && !jpeg) || bytes.length > 3 * 1024 * 1024)
              throw new Error("Upload a valid PNG or JPEG under 3 MB.");
            const photo = id();
            db.prepare("INSERT INTO media VALUES(?,?,?,?,?,?,?)").run(
              photo,
              actor.tenant,
              o,
              l.operator,
              png ? "image/png" : "image/jpeg",
              bytes,
              now(),
            );
            (l.photos ??= []).push(photo);
          }
          changed(sh);
          const n = s.nozzles.find((n) => n.id === l.nozzle)!;
          if (n.tank && bookStock(s, n.tank) < 0)
            throw new Error(
              "Recorded outflow exceeds book stock. Check readings and deliveries.",
            );
          break;
        }
        case "handover": {
          allowOperations(actor);
          const sh = getShift(s, input.shift, actor);
          editable(sh, input);
          const operator =
            actor.role === "operator" ? actor.id : text(input.operator);
          if (!sh.lines.some((l) => l.operator === operator))
            throw new Error("Operator not assigned.");
          if (
            sh.lines.some((l) => l.operator === operator && l.closing === null)
          )
            throw new Error("Complete closing readings first.");
          const prior = sh.handovers.find((h) => h.operator === operator);
          if (prior?.checked)
            throw new Error(
              "Supervisor must return the handover before editing.",
            );
          const credit = amount(input.credit);
          const customer = credit ? text(input.customer) : "";
          if (
            credit &&
            !s.customers.some(
              (c) => c.id === customer && c.outlets.includes(o) && c.active,
            )
          )
            throw new Error("Choose a customer account for credit.");
          sh.handovers = sh.handovers.filter((h) => h.operator !== operator);
          sh.handovers.push({
            operator,
            cash: amount(input.cash),
            digital: amount(input.digital),
            credit,
            customer,
            checked: false,
            revision: (prior?.revision ?? 0) + 1,
            note: String(input.note ?? "").slice(0, 500),
          });
          sh.revision = (sh.revision ?? 0) + 1;
          break;
        }
        case "collection": {
          management(actor);
          const sh = getShift(s, input.shift, actor);
          editable(sh, input);
          const operator = text(input.operator);
          if (!sh.lines.some((l) => l.operator === operator))
            throw new Error("Operator not assigned.");
          const channel = text(input.channel);
          if (!["cash", "digital", "credit"].includes(channel))
            throw new Error("Choose a collection channel.");
          const value = amount(input.amount);
          if (!value) throw new Error("Amount must be positive.");
          const ref = text(input.reference);
          if (sh.collections?.some((c) => c.reference === ref && !c.voided))
            throw new Error("Reference already recorded.");
          let customer = "";
          if (channel === "credit") {
            const c = getCustomer(s, input.customer, actor);
            customer = c.id;
            postAccount(s, actor, c, {
              amount: value,
              kind: "sale",
              reference: ref,
              shift: sh.id,
              operator,
            });
          }
          (sh.collections ??= []).push({
            id: id(),
            shift: sh.id,
            operator,
            channel: channel as "cash" | "digital" | "credit",
            amount: value,
            reference: ref,
            customer,
            at: now(),
          });
          changed(sh);
          break;
        }
        case "void-collection": {
          management(actor);
          const sh = getShift(s, input.shift, actor);
          editable(sh, input);
          const c = sh.collections?.find(
            (c) => c.id === input.collection && !c.voided,
          );
          if (!c) throw new Error("Receipt not found.");
          if (s.settlements.some((x) => x.collectionIds.includes(c.id)))
            throw new Error(
              "Return the matched settlement for review before voiding this receipt.",
            );
          const reason = text(input.reason, 500);
          const event = s.creditEvents.find(
            (e) =>
              e.shift === sh.id &&
              e.reference === c.reference &&
              e.kind === "sale",
          );
          if (event) {
            const customer = getCustomer(s, event.customer, actor);
            postAccount(
              s,
              actor,
              customer,
              {
                amount: -event.amount,
                kind: "reversal",
                shift: sh.id,
                operator: event.operator,
                vehicle: event.vehicle,
                driver: event.driver,
                product: event.product,
                reference: reason,
                reverses: event.id,
              },
              false,
            );
          }
          c.voided = true;
          c.reason = reason;
          changed(sh);
          break;
        }
        case "review": {
          management(actor);
          const sh = getShift(s, input.shift, actor);
          editable(sh, input);
          const h = sh.handovers.find((h) => h.operator === input.operator);
          if (!h) throw new Error("Handover not found.");
          if (input.checked === "yes") {
            for (const channel of ["cash", "digital", "credit"] as const)
              if (amount(input[channel]) !== h[channel])
                throw new Error(
                  "Verified channel amounts must match the declaration. Return and correct it first.",
                );
            if (
              !sh.collections?.some(
                (c) => c.operator === h.operator && !c.voided,
              )
            ) {
              for (const channel of ["cash", "digital", "credit"] as const) {
                if (h[channel] === 0) continue;
                const ref = `Handover ${sh.id} ${h.operator} ${channel}`;
                if (channel === "credit")
                  postAccount(s, actor, getCustomer(s, h.customer, actor), {
                    amount: h.credit,
                    kind: "sale",
                    reference: ref,
                    shift: sh.id,
                    operator: h.operator,
                  });
                (sh.collections ??= []).push({
                  id: id(),
                  shift: sh.id,
                  operator: h.operator,
                  channel,
                  amount: h[channel],
                  reference: ref,
                  at: now(),
                  customer: channel === "credit" ? h.customer : undefined,
                });
              }
            }
            const row = shiftTotals(sh).rows.find(
              (r) => r.operator === h.operator,
            )!;
            if (
              ["cash", "digital", "credit"].some(
                (channel) =>
                  row.amounts[channel as keyof typeof row.amounts] !==
                  h[channel as keyof typeof row.amounts],
              )
            )
              throw new Error(
                "Recorded receipts differ from declaration. Correct receipts or return handover.",
              );
            h.checkedBy = actor.id;
            h.checkedAt = now();
          } else h.note = text(input.note ?? "Returned for correction", 500);
          h.checked = input.checked === "yes";
          sh.revision = (sh.revision ?? 0) + 1;
          break;
        }
        case "issue": {
          management(actor);
          const sh = getShift(s, input.shift, actor);
          editable(sh, input);
          (sh.issues ??= []).push({
            id: id(),
            area: text(input.area),
            description: text(input.description, 500),
            assignee: text(input.assignee),
            resolved: false,
            resolution: "",
            by: actor.id,
            at: now(),
          });
          changed(sh);
          break;
        }
        case "resolve": {
          management(actor);
          const sh = getShift(s, input.shift, actor);
          editable(sh, input);
          const issue = sh.issues?.find((x) => x.id === input.issue);
          if (!issue) throw new Error("Issue not found.");
          issue.resolved = true;
          issue.resolution = text(input.resolution, 500);
          sh.revision = (sh.revision ?? 0) + 1;
          break;
        }
        case "close": {
          management(actor);
          const sh = getShift(s, input.shift, actor);
          editable(sh, input);
          if (sh.status !== "open") throw new Error("Shift is not open.");
          if (!shiftTotals(sh).complete)
            throw new Error("Every nozzle needs a closing reading.");
          if (
            s.reservations.some(
              (r) =>
                r.shift === sh.id &&
                r.status === "reserved" &&
                Date.parse(r.expires) > Date.now(),
            )
          )
            throw new Error(
              "Confirm or cancel pending fueling authorizations before ending the shift.",
            );
          if (!sh.legacy && sh.lines.some((l) => l.observed === undefined))
            throw new Error(
              "Every nozzle needs an observed opening before ending the shift.",
            );
          sh.status = "closed";
          sh.endedAt = now();
          sh.revision = (sh.revision ?? 0) + 1;
          break;
        }
        case "approve": {
          owner(actor);
          const sh = getShift(s, input.shift, actor);
          editable(sh, input);
          if (sh.status !== "closed") throw new Error("Close the shift first.");
          const t = shiftTotals(sh);
          if (
            !t.complete ||
            !t.rows.every((r) => r.ready && r.handover?.checked)
          )
            throw new Error("All readings and checked handovers are required.");
          if (sh.issues?.some((x) => !x.resolved))
            throw new Error("Resolve open investigations first.");
          const diff = t.rows.some((r) => r.difference !== 0);
          if (diff && input.acknowledge !== "yes")
            throw new Error("Explicitly acknowledge employee differences.");
          sh.note = diff
            ? text(input.note, 500)
            : String(input.note ?? "").slice(0, 500);
          sh.status = "approved";
          sh.approvedAt = now();
          sh.approvedBy = actor.id;
          sh.revision = (sh.revision ?? 0) + 1;
          for (const l of sh.lines) {
            const n = s.nozzles.find((n) => n.id === l.nozzle)!;
            const later = s.shifts.some(
              (x) =>
                x.outlet === o &&
                Date.parse(x.startedAt) > Date.parse(sh.startedAt) &&
                x.lines.some((k) => k.nozzle === n.id),
            );
            if (!later) n.meter = l.closing!;
          }
          sh.report = JSON.stringify({
            shift: sh,
            totals: t,
            generatedAt: now(),
            approvedBy: actor.name,
            outlet: s.outlets.find((x) => x.id === o)?.name,
          });
          s.accounting.push({
            id: id(),
            source: `shift:${sh.id}:${sh.revision}`,
            kind: "station-sales",
            amount: t.sale - t.credit,
            cash: t.rows.reduce((sum, r) => sum + r.amounts.cash, 0),
            digital: t.rows.reduce((sum, r) => sum + r.amounts.digital, 0),
            difference: t.sale - t.credit - t.collections,
            outlet: o,
            status: "queued",
            at: now(),
            error: "",
          });
          break;
        }
        case "reopen": {
          owner(actor);
          const sh = getShift(s, input.shift, actor);
          if (
            s.readings.some((r) => sh.lines.some((l) => l.nozzle === r.nozzle))
          )
            throw new Error(
              "Later independent readings depend on this legacy session. It cannot be reopened.",
            );
          if (sh.status !== "approved")
            throw new Error("Only signed-off shifts can be reopened.");
          if (
            s.shifts.some(
              (x) =>
                x.outlet === o &&
                Date.parse(x.startedAt) > Date.parse(sh.startedAt),
            )
          )
            throw new Error(
              "A later shift exists. Correct the latest shift first to preserve meter continuity.",
            );
          const reason = text(input.reason, 500);
          const old = shiftTotals(sh);
          s.accounting.push({
            id: id(),
            source: `shift:${sh.id}:${sh.revision}:reversal`,
            kind: "station-sales-reversal",
            amount: -(old.sale - old.credit),
            cash: -old.rows.reduce((sum, r) => sum + r.amounts.cash, 0),
            digital: -old.rows.reduce((sum, r) => sum + r.amounts.digital, 0),
            difference: -(old.sale - old.credit - old.collections),
            outlet: o,
            status: "queued",
            at: now(),
            error: "",
          });
          (sh.history ??= []).push({
            at: now(),
            by: actor.name,
            reason,
            snapshot: sh.report ?? JSON.stringify(sh),
          });
          sh.status = "closed";
          sh.approvedAt = null;
          sh.approvedBy = null;
          changed(sh);
          s.alerts.push({
            id: id(),
            text: `${sh.name} reopened: ${reason}`,
            outlet: o,
            at: now(),
            read: false,
          });
          break;
        }
        case "delivery": {
          management(actor);
          const tank = scoped(s.tanks, input.tank, actor),
            q = numberInput(input.quantity);
          if (q <= 0 || bookStock(s, tank.id) + q > tank.capacity)
            throw new Error(
              "Delivery must be positive and fit available capacity.",
            );
          const reference = text(input.reference);
          if (
            s.receipts.some((r) => r.outlet === o && r.reference === reference)
          )
            throw new Error("Delivery reference already exists.");
          s.receipts.push({
            id: id(),
            tank: tank.id,
            quantity: q,
            invoiceQuantity: String(input.invoiceQuantity ?? "").trim()
              ? numberInput(input.invoiceQuantity)
              : q,
            supplier: String(input.supplier ?? ""),
            at: now(),
            reference,
            outlet: o,
          });
          break;
        }
        case "measurement": {
          management(actor);
          const tank = scoped(s.tanks, input.tank, actor);
          let q = input.method === "dip" ? 0 : numberInput(input.quantity);
          if (input.method === "dip") {
            const points = tank.calibration;
            if (!points)
              throw new Error("Configure calibration before recording a dip.");
            const h = numberInput(input.height);
            const upper = points.findIndex((p) => p.height >= h);
            if (upper < 0 || h < points[0].height)
              throw new Error("Dip is outside calibrated range.");
            if (upper === 0) q = points[0].volume;
            else {
              const a = points[upper - 1],
                b = points[upper];
              q =
                Math.round(
                  (a.volume +
                    ((h - a.height) / (b.height - a.height)) *
                      (b.volume - a.volume)) *
                    1000,
                ) / 1000;
            }
          }
          if (q > tank.capacity)
            throw new Error("Measurement exceeds capacity.");
          tank.measured = q;
          tank.measuredAt = now();
          s.measurements.push({
            id: id(),
            tank: tank.id,
            volume: q,
            book: bookStock(s, tank.id),
            at: now(),
            source:
              input.method === "dip" ? "Calibrated dip" : "Measured volume",
            by: actor.name,
            outlet: o,
          });
          break;
        }
        default:
          if (!extension(s, actor, action, input))
            throw new Error("Unknown action.");
      }
    },
    typeof input.request === "string" ? input.request : undefined,
    fingerprint(action, input),
    input.capturedAt ? String(input.capturedAt) : undefined,
    Object.fromEntries(
      Object.entries(input)
        .filter(([key]) =>
          [
            "station",
            "user",
            "role",
            "active",
            "outletId",
            "mode",
            "shift",
            "employeeShift",
            "employees",
            "reading",
            "baseline",
            "nozzle",
            "operator",
            "customer",
            "vehicle",
            "driver",
            "reservation",
            "event",
            "expense",
            "settlement",
            "reason",
            "note",
            "reference",
            "entity",
            "kind",
            "revision",
          ].includes(key),
        )
        .map(([key, value]) => [
          key,
          typeof value === "string" ? value.slice(0, 1000) : value,
        ]),
    ),
  );
}
function allowOperations(a: Actor) {
  if (!["owner", "supervisor", "operator"].includes(a.role))
    throw new Error("Operational access required.");
}

function pumpDetails(input: Record<string, unknown>) {
  const pincode = String(input.pincode ?? "").trim(),
    gstin = String(input.gstin ?? "")
      .trim()
      .toUpperCase();
  if (pincode && !/^\d{6}$/.test(pincode))
    throw new Error("Pincode must have 6 digits.");
  if (gstin && !/^[0-9A-Z]{15}$/.test(gstin))
    throw new Error("GSTIN must have 15 letters/digits.");
  return {
    name: text(input.outlet),
    address: String(input.address ?? "")
      .trim()
      .slice(0, 500),
    city: String(input.city ?? "")
      .trim()
      .slice(0, 100),
    state: String(input.state ?? "")
      .trim()
      .slice(0, 100),
    pincode,
    omc: String(input.omc ?? "")
      .trim()
      .slice(0, 100),
    gstin,
    phone: String(input.phone ?? "")
      .trim()
      .slice(0, 20),
  };
}
