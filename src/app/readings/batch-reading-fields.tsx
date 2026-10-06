"use client";
import { useState, useEffect, useRef } from "react";
import { Fuel, Check, Camera, ArrowRight, ChevronLeft } from "lucide-react";
import { clientId } from "@/lib/client-id";
import { lineTotal, money, numberInput, quantity, rupees } from "@/lib/domain";
import ReadingPaymentFields, {
  ReadingMismatchNotice,
} from "./reading-payment-fields";
import { readingFleetAmounts } from "@/lib/reading-payments";
import type { ReadingNozzle } from "./reading-fields";

type Values = Record<string, string>;
function preview(n: ReadingNozzle, values: Values, at: string) {
  const instant = at ? Date.parse(at + "+05:30") : Date.now();
  const rate =
    [...(n.prices ?? [])].reverse().find((p) => Date.parse(p.at) <= instant)
      ?.price ?? n.price;
  let sale: number | undefined, volume: number | undefined;
  try {
    if (values.closing) {
      const total = lineTotal({
        nozzle: n.id,
        operator: "",
        opening: n.meter,
        closing: numberInput(values.closing),
        testing: numberInput(values.testing),
        returned: numberInput(values.returned),
        ownUse: numberInput(values.ownUse),
        sampling: numberInput(values.sampling),
        price: rate,
        unit: n.unit,
        resetBefore: values.resetBefore
          ? numberInput(values.resetBefore)
          : undefined,
        resetAfter: values.resetAfter
          ? numberInput(values.resetAfter)
          : undefined,
      });
      const resetValid =
        (!values.resetBefore && !values.resetAfter) ||
        (!!values.resetBefore &&
          !!values.resetAfter &&
          Number(values.resetBefore) >= n.meter &&
          Number(values.closing) >= Number(values.resetAfter) &&
          !!values.reason.trim());
      if (
        total &&
        total.quantity >= 0 &&
        Number(values.returned) <= Number(values.testing) &&
        resetValid
      ) {
        sale = total.value - readingFleetAmounts(n, instant).discount;
        volume = total.quantity;
      }
    }
  } catch {}
  return { rate, sale, volume };
}

function ReadingRow({
  n,
  values,
  at,
  update,
  onPhotoChange,
}: {
  n: ReadingNozzle;
  values: Values;
  at: string;
  update: (values: Values) => void;
  onPhotoChange: (url: string) => void;
}) {
  const p = preview(n, values, at);
  const photoInput = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState("");
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo);
    },
    [photo],
  );
  const field = (
    label: string,
    name: string,
    decimals = 3,
    required = false,
  ) => (
    <label>
      {label}
      <input
        aria-label={`${n.name} · ${label}`}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        required={required}
        pattern={`[0-9]+([.][0-9]{1,${decimals}})?`}
        value={values[name]}
        onChange={(e) =>
          update({ ...values, [name]: e.target.value.replace(/[,\s]/g, "") })
        }
      />
    </label>
  );
  return (
    <section className="batch-reading-row" aria-label={`${n.name} reading`}>
      <header>
        <div>
          <span
            className={`nozzle-art fuel-${n.product.toLowerCase()}`}
            aria-hidden="true"
          >
            <Fuel size={29} strokeWidth={1.6} />
          </span>
          <h3>{n.name}</h3>
          <span className="fuel-chip">{n.product}</span>
        </div>
        <span
          className={`batch-row-status ${p.sale !== undefined ? "matched" : ""}`}
        >
          {p.sale !== undefined ? (
            <>
              <Check size={14} /> Ready
            </>
          ) : (
            "Pending"
          )}
        </span>
      </header>
      <div className="batch-meter-grid">
        <div className="batch-reference">
          <span>Opening totalizer</span>
          <strong>
            {quantity(n.meter)} {n.unit}
          </strong>
        </div>
        <div className="batch-reference">
          <span>Rate</span>
          <strong>
            {rupees(money(p.rate))}/{n.unit}
          </strong>
        </div>
        {field(`Closing totalizer (${n.unit})`, "closing", 3, true)}
      </div>
      {values.closing && p.sale === undefined && (
        <p className="batch-row-error" role="status">
          Check closing totalizer and adjustments.
        </p>
      )}
      <div className="batch-row-sale" aria-live="polite">
        <span>
          Volume sold{" "}
          <strong>
            {p.volume === undefined ? "—" : quantity(p.volume)} {n.unit}
          </strong>
        </span>
        <span>
          Sales <strong>{p.sale === undefined ? "—" : rupees(p.sale)}</strong>
        </span>
      </div>
      <details className="capture-more batch-row-options">
        <summary>Adjustments &amp; details</summary>
        <div className="batch-payment-grid">
          {field(`Testing (${n.unit})`, "testing")}
          {field(`Returned testing (${n.unit})`, "returned")}
          {field(`Own use (${n.unit})`, "ownUse")}
          {field(`Sampling (${n.unit})`, "sampling")}
        </div>
        <details className="capture-more">
          <summary>Meter reset</summary>
          <div className="batch-payment-grid">
            {field("Totalizer before reset", "resetBefore")}
            {field("Totalizer after reset", "resetAfter")}
          </div>
        </details>
        <div className="batch-details-grid">
          <label>
            Reference
            <input
              aria-label={`${n.name} · Reference`}
              required
              maxLength={100}
              value={values.reference}
              onChange={(e) => update({ ...values, reference: e.target.value })}
            />
          </label>
          <label>
            Notes
            <input
              aria-label={`${n.name} · Notes`}
              required={!!values.resetBefore || !!values.resetAfter}
              maxLength={500}
              value={values.reason}
              onChange={(e) => update({ ...values, reason: e.target.value })}
            />
          </label>
        </div>
      </details>
      <div className="batch-photo">
        <input
          ref={photoInput}
          className="sr-only"
          type="file"
          name={`attachment:${n.id}`}
          accept="image/png,image/jpeg"
          capture="environment"
          aria-label={`${n.name} · Totalizer photo (optional)`}
          onChange={(e) => {
            const url = e.target.files?.[0]
              ? URL.createObjectURL(e.target.files[0])
              : "";
            setPhoto(url);
            onPhotoChange(url);
          }}
        />
        <button
          type="button"
          className="text-link"
          onClick={() => photoInput.current?.click()}
        >
          <Camera size={15} /> {photo ? "Replace photo" : "Attach photo"}
        </button>
        {photo && (
          <>
            <img src={photo} alt={`${n.name} meter photo`} />
            <button
              type="button"
              className="text-link"
              onClick={() => {
                if (photoInput.current) photoInput.current.value = "";
                setPhoto("");
                onPhotoChange("");
              }}
            >
              Remove photo
            </button>
          </>
        )}
      </div>
    </section>
  );
}

export default function BatchReadingFields({
  nozzles,
  customers,
}: {
  nozzles: ReadingNozzle[];
  customers: { id: string; name: string }[];
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, Values>>({});
  const [at, setAt] = useState("");
  const [step, setStep] = useState(0);
  const [payments, setPayments] = useState<Values>({
    cash: "0",
    upi: "0",
    card: "0",
    credit: "0",
    digital: "0",
    customer: "",
  });
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const wizard = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (step > 0 || wizard.current?.contains(document.activeElement)) {
      wizard.current
        ?.querySelector<HTMLElement>(`[data-entry-step="${step}"] h3`)
        ?.focus({ preventScroll: true });
      wizard.current
        ?.closest("dialog")
        ?.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [step]);
  const choose = (ids: string[]) => {
    const next = { ...rows };
    for (const id of ids)
      if (!next[id])
        next[id] = {
          closing: "",
          testing: "0",
          returned: "0",
          ownUse: "0",
          sampling: "0",
          resetBefore: "",
          resetAfter: "",
          reason: "",
          reference: `Reading · ${clientId().replaceAll("-", "").slice(0, 20)}`,
        };
    setRows(next);
    setSelected(ids);
  };
  const active = nozzles.filter((n) => selected.includes(n.id));
  const previews = active.map((n) => preview(n, rows[n.id], at));
  const meterValid =
    !!active.length && previews.every((p) => p.sale !== undefined);
  const sale = meterValid
    ? previews.reduce((sum, p) => sum + p.sale!, 0)
    : undefined;
  const fleetCredit = active.reduce(
    (sum, n) =>
      sum +
      readingFleetAmounts(n, at ? Date.parse(at + "+05:30") : Date.now())
        .credit,
    0,
  );
  let allocated: number | undefined;
  try {
    allocated = ["cash", "upi", "card", "credit"].reduce(
      (sum, key) => sum + money(numberInput(payments[key] || "0", 2)),
      fleetCredit,
    );
  } catch {}
  const paymentsValid = sale !== undefined && allocated !== undefined;
  const difference = paymentsValid ? sale! - allocated! : undefined;
  const valid =
    meterValid &&
    paymentsValid &&
    (Number(payments.credit) <= 0 || !!payments.customer);
  const advance = () => {
    const inputs = wizard.current?.querySelectorAll<
      HTMLInputElement | HTMLSelectElement
    >(`[data-entry-step="${step}"] input, [data-entry-step="${step}"] select`);
    for (const input of inputs ?? [])
      if (!input.disabled && !input.checkValidity()) {
        let details = input.closest("details");
        while (details) {
          details.open = true;
          details = details.parentElement?.closest("details") ?? null;
        }
        input.reportValidity();
        return;
      }
    if ((step === 0 && meterValid) || (step === 1 && valid)) setStep(step + 1);
  };
  const cancel = (button: HTMLButtonElement) =>
    button.closest("dialog")?.close();
  const summary = (
    <aside className="capture-sale-card batch-sale-summary" aria-live="polite">
      <h3>Sale summary</h3>
      <div>
        <span>
          Nozzles<strong>{active.length}</strong>
        </span>
        {(["L", "kg"] as const)
          .filter((unit) => active.some((n) => n.unit === unit))
          .map((unit) => (
            <span key={unit}>
              Volume sold
              <strong>
                {quantity(
                  previews.reduce(
                    (sum, p, i) =>
                      sum + (active[i].unit === unit ? (p.volume ?? 0) : 0),
                    0,
                  ),
                )}{" "}
                {unit}
              </strong>
            </span>
          ))}
        <span>
          Sales<strong>{sale === undefined ? "—" : rupees(sale)}</strong>
        </span>
      </div>
    </aside>
  );
  return (
    <div
      className="batch-reading-fields capture-studio"
      ref={wizard}
      data-guided-step={step}
      onKeyDownCapture={(e) => {
        if (
          e.key === "Enter" &&
          step < 2 &&
          e.target instanceof HTMLInputElement &&
          e.target.type !== "file" &&
          e.target.type !== "checkbox"
        ) {
          e.preventDefault();
          advance();
        }
      }}
      onInvalidCapture={(e) => {
        const input = e.target as HTMLElement;
        const section = input.closest<HTMLElement>("[data-entry-step]");
        if (section) setStep(Number(section.dataset.entryStep));
        let details = input.closest("details");
        while (details) {
          details.open = true;
          details = details.parentElement?.closest("details") ?? null;
        }
      }}
    >
      <input
        type="hidden"
        name="readings"
        value={JSON.stringify(
          active.map((n) => ({
            ...rows[n.id],
            nozzle: n.id,
            baseline: n.baseline,
          })),
        )}
      />
      <input type="hidden" name="paymentScope" value="combined" />
      <nav className="capture-progress" aria-label="Reading entry progress">
        {["Meter", "Payments", "Confirm"].map((label, index) => (
          <button
            type="button"
            key={label}
            disabled={index > step}
            aria-current={step === index ? "step" : undefined}
            onClick={() => setStep(index)}
          >
            <span>{index < step ? <Check size={12} /> : index + 1}</span>
            {label}
          </button>
        ))}
      </nav>
      <section
        className="entry-step capture-step"
        data-entry-step="0"
        hidden={step !== 0}
      >
        <div className="batch-entry-header">
          <h3 tabIndex={-1}>Meter readings</h3>
          <label>
            Observed at
            <input
              type="datetime-local"
              aria-label="Observed at"
              name="at"
              step="60"
              value={at}
              onChange={(e) => setAt(e.target.value)}
            />
            <small>Optional · current time · IST</small>
          </label>
        </div>
        <div className="batch-selection">
          <div className="batch-selection-heading">
            <strong>
              Nozzles <span>{selected.length} selected</span>
            </strong>
            <button
              type="button"
              className="text-link"
              onClick={() =>
                choose(nozzles.filter((n) => !n.blocked).map((n) => n.id))
              }
            >
              Select all
            </button>
          </div>
          <div className="batch-nozzle-choices">
            {nozzles.map((n) => (
              <label
                key={n.id}
                className={`fuel-${n.product.toLowerCase()} ${selected.includes(n.id) ? "selected" : ""}`}
              >
                <input
                  type="checkbox"
                  checked={selected.includes(n.id)}
                  disabled={n.blocked}
                  onChange={(e) =>
                    choose(
                      e.target.checked
                        ? [...selected, n.id]
                        : selected.filter((id) => id !== n.id),
                    )
                  }
                />
                <span className="nozzle-art" aria-hidden="true">
                  <Fuel size={29} strokeWidth={1.6} />
                </span>
                <span className="batch-nozzle-label">
                  <strong>{n.name}</strong>
                  <small>{n.blocked ? "Legacy session open" : n.product}</small>
                </span>
              </label>
            ))}
          </div>
        </div>
        {!active.length && (
          <p className="batch-empty">Select nozzles to enter readings.</p>
        )}
        <div className="batch-reading-list">
          {nozzles
            .filter((n) => rows[n.id])
            .map((n) => (
              <fieldset
                key={n.id}
                hidden={!selected.includes(n.id)}
                disabled={!selected.includes(n.id)}
              >
                <ReadingRow
                  n={n}
                  values={rows[n.id]}
                  at={at}
                  update={(values) =>
                    setRows((previous) => ({ ...previous, [n.id]: values }))
                  }
                  onPhotoChange={(url) =>
                    setPhotos((previous) => ({ ...previous, [n.id]: url }))
                  }
                />
              </fieldset>
            ))}
        </div>
        {!!active.length && summary}
        <div className="capture-navigation">
          <button
            type="button"
            className="secondary"
            onClick={(e) => cancel(e.currentTarget)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="primary"
            disabled={!meterValid}
            onClick={advance}
          >
            Continue to payments <ArrowRight size={16} />
          </button>
        </div>
      </section>
      <section
        className="entry-step capture-step"
        data-entry-step="1"
        hidden={step !== 1}
      >
        <div className="capture-question">
          <h3 tabIndex={-1}>Payments</h3>
          <p>{active.length} nozzles</p>
        </div>
        <div className="payment-sale-heading">
          <span>Combined sales</span>
          <strong>{sale === undefined ? "—" : rupees(sale)}</strong>
        </div>
        <ReadingPaymentFields
          values={payments}
          set={setPayments}
          sale={sale}
          fleetCredit={fleetCredit}
          customers={customers}
        />
        <div className="capture-navigation">
          <button
            type="button"
            className="secondary"
            onClick={(e) => cancel(e.currentTarget)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="text-link"
            onClick={() => setStep(0)}
          >
            <ChevronLeft size={16} /> Back to meter
          </button>
          <button
            type="button"
            className="primary"
            disabled={!paymentsValid}
            onClick={advance}
          >
            Review readings <ArrowRight size={16} />
          </button>
        </div>
      </section>
      <section
        className="entry-step capture-step"
        data-entry-step="2"
        hidden={step !== 2}
      >
        <div className="capture-question">
          <h3 tabIndex={-1}>Confirm readings</h3>
        </div>
        <div className="reading-receipt batch-confirmation">
          <div className="receipt-total">
            <span>Combined sales</span>
            <small>
              {active.length} nozzles ·{" "}
              {at ? at.replace("T", " ") + " IST" : "Current time"}
            </small>
            <strong>{sale === undefined ? "—" : rupees(sale)}</strong>
          </div>
          <div className="batch-confirmation-rows">
            {active.map((n, index) => (
              <div key={n.id}>
                <div>
                  <strong>{n.name}</strong>
                  <small>
                    {quantity(n.meter)} → {quantity(Number(rows[n.id].closing))}{" "}
                    {n.unit}
                  </small>
                </div>
                <span>
                  {quantity(previews[index].volume ?? 0)} {n.unit}
                </span>
                <strong>{rupees(previews[index].sale ?? 0)}</strong>
                {photos[n.id] && (
                  <img src={photos[n.id]} alt={`${n.name} meter photo`} />
                )}
              </div>
            ))}
          </div>
          <dl className="receipt-payments">
            {(
              [
                ["Cash", "cash"],
                ["UPI", "upi"],
                ["Card", "card"],
                ["Customer credit", "credit"],
              ] as const
            ).map(([label, key]) => (
              <div key={key}>
                <dt>
                  {label}
                  {key === "credit" && Number(payments.credit) > 0 && (
                    <small>
                      {customers.find((c) => c.id === payments.customer)?.name}
                    </small>
                  )}
                </dt>
                <dd>{rupees(money(Number(payments[key] || 0)))}</dd>
              </div>
            ))}
            {!!fleetCredit && (
              <div>
                <dt>Confirmed fleet credit</dt>
                <dd>{rupees(fleetCredit)}</dd>
              </div>
            )}
          </dl>
          <p className="batch-allocation-note">
            Payments allocated proportionally to nozzle sales.
          </p>
        </div>
        <ReadingMismatchNotice difference={difference} />
        {summary}
        <div className="capture-navigation">
          <button
            type="button"
            className="secondary"
            onClick={(e) => cancel(e.currentTarget)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="text-link"
            onClick={() => setStep(1)}
          >
            <ChevronLeft size={16} /> Back to payments
          </button>
          <button
            type="submit"
            className="primary"
            disabled={step !== 2 || !valid}
          >
            Save readings <Check size={16} />
          </button>
        </div>
      </section>
    </div>
  );
}
