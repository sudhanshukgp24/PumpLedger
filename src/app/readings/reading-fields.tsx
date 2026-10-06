"use client";
import { useState, useRef, useEffect } from "react";
import {
  Fuel,
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  X,
  ChevronLeft,
  ShieldCheck,
} from "lucide-react";
import ReadingPaymentFields, {
  ReadingMismatchNotice,
} from "./reading-payment-fields";
import { readingFleetAmounts } from "@/lib/reading-payments";
import { clientId } from "@/lib/client-id";
import {
  lineTotal,
  quantity,
  rupees,
  money,
  numberInput,
  type StationReading,
} from "@/lib/domain";
export type ReadingNozzle = {
  id: string;
  name: string;
  product: string;
  unit: "L" | "kg";
  price: number;
  meter: number;
  baseline: string;
  blocked: boolean;
  fleetCredit?: number;
  fleetDiscount?: number;
  fleetPayments?: { amount: number; discount: number; at: string }[];
  prices?: { price: number; at: string }[];
};
export default function ReadingFields({
  nozzles,
  customers,
  initial,
}: {
  nozzles: ReadingNozzle[];
  customers: { id: string; name: string }[];
  initial?: StationReading;
}) {
  const [step, setStep] = useState(0);
  const [choosing, choose] = useState(!initial);
  const [fuel, filterFuel] = useState("");
  const [photo, setPhoto] = useState("");
  const photoInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    return () => {
      if (photo) URL.revokeObjectURL(photo);
    };
  }, [photo]);
  const wizard = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (step > 0 || wizard.current?.contains(document.activeElement)) {
      const dialog = wizard.current?.closest("dialog");
      wizard.current
        ?.querySelector<HTMLElement>(
          step === 0 && !choosing
            ? ".capture-meter-workbench h3"
            : `[data-entry-step="${step}"] h3`,
        )
        ?.focus({ preventScroll: !!dialog });
      dialog?.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [step]);
  const advance = () => {
    const current = wizard.current?.querySelector(
      `[data-entry-step="${step}"]`,
    );
    const inputs = current?.querySelectorAll<
      HTMLInputElement | HTMLSelectElement
    >("input, select");
    for (const input of inputs ?? []) {
      if (!input.checkValidity()) {
        input.closest("details")?.setAttribute("open", "");
        input.reportValidity();
        return;
      }
    }
    if (
      choosing ||
      (step === 0 && sale === undefined) ||
      (step === 1 && !paymentsValid)
    )
      return;
    setStep(step + 1);
  };
  const [selected, select] = useState(
    initial?.nozzle ??
      nozzles.find((n) => !n.blocked)?.id ??
      nozzles[0]?.id ??
      "",
  );
  const [values, set] = useState<Record<string, string>>({
    closing: String(initial?.closing ?? ""),
    testing: String(initial?.testing ?? 0),
    returned: String(initial?.returned ?? 0),
    ownUse: String(initial?.ownUse ?? 0),
    sampling: String(initial?.sampling ?? 0),
    resetBefore: String(initial?.resetBefore ?? ""),
    resetAfter: String(initial?.resetAfter ?? ""),
    cash: String((initial?.cash ?? 0) / 100),
    upi: String((initial?.upi ?? 0) / 100),
    card: String((initial?.card ?? 0) / 100),
    digital: String(
      ((initial?.digital ?? 0) - (initial?.upi ?? 0) - (initial?.card ?? 0)) /
        100,
    ),
    credit: String(
      ((initial?.credit ?? 0) - (initial?.fleetCredit ?? 0)) / 100,
    ),
    at: "",
    customer: initial?.customer ?? "",
    reference: initial?.reference ?? "",
  });
  const n = nozzles.find((n) => n.id === selected);
  const observationAt = values.at
    ? Date.parse(values.at + "+05:30")
    : Date.now();
  const previewPrice =
    initial?.price ??
    [...(n?.prices ?? [])]
      .reverse()
      .find((p) => Date.parse(p.at) <= observationAt)?.price ??
    n?.price ??
    0;
  const observedFleet = n
    ? readingFleetAmounts(n, observationAt)
    : { credit: 0, discount: 0 };
  let sale: number | undefined, sold: number | undefined;
  try {
    if (n && values.closing !== "") {
      const total = lineTotal({
        nozzle: n.id,
        operator: "",
        opening: initial?.opening ?? n.meter,
        closing: numberInput(values.closing),
        testing: Number(values.testing),
        returned: Number(values.returned),
        ownUse: Number(values.ownUse),
        sampling: Number(values.sampling),
        resetBefore: values.resetBefore
          ? Number(values.resetBefore)
          : undefined,
        resetAfter: values.resetAfter ? Number(values.resetAfter) : undefined,
        price: previewPrice,
        unit: n.unit,
      });
      const validReset =
        (!values.resetBefore && !values.resetAfter) ||
        (!!values.resetBefore &&
          !!values.resetAfter &&
          Number(values.resetBefore) >= (initial?.opening ?? n.meter) &&
          Number(values.closing) >= Number(values.resetAfter));
      if (
        total &&
        total.quantity >= 0 &&
        Number(values.returned) <= Number(values.testing) &&
        validReset
      ) {
        sale = total.value - (initial?.fleetDiscount ?? observedFleet.discount);
        sold = total.quantity;
      }
    }
  } catch {}
  const fleetCredit = initial?.fleetCredit ?? observedFleet.credit;
  let allocated: number | undefined;
  try {
    allocated = ["cash", "upi", "card", "digital", "credit"].reduce(
      (sum, channel) => sum + money(numberInput(values[channel] || "0", 2)),
      fleetCredit,
    );
  } catch {}
  const remaining =
    sale !== undefined && allocated !== undefined
      ? sale - allocated
      : undefined;
  const paymentsValid = allocated !== undefined && sale !== undefined;
  const field = (
    label: string,
    name: string,
    decimal = "0.001",
    required = true,
  ) => (
    <label>
      {label}
      <input
        type="number"
        inputMode="decimal"
        name={name}
        min="0"
        step={decimal}
        required={required}
        value={values[name]}
        onChange={(e) => set({ ...values, [name]: e.target.value })}
      />
    </label>
  );
  const pick = (next: ReadingNozzle) => {
    if (next.blocked) return;
    if (next.id !== selected || !values.reference) {
      set({
        ...values,
        closing: "",
        testing: "0",
        returned: "0",
        ownUse: "0",
        sampling: "0",
        resetBefore: "",
        resetAfter: "",
        cash: "0",
        upi: "0",
        card: "0",
        digital: "0",
        credit: "0",
        customer: "",
        reference: `${next.product} · ${clientId().replaceAll("-", "").slice(0, 16)}`,
      });
      if (photoInput.current) photoInput.current.value = "";
      setPhoto("");
    }
    select(next.id);
    choose(false);
    requestAnimationFrame(() =>
      wizard.current
        ?.querySelector<HTMLInputElement>('input[name="closing"]')
        ?.focus(),
    );
  };
  const shownNozzles = nozzles.filter(
    (x) => !fuel || `${x.product}:${x.unit}` === fuel,
  );
  const meterError =
    values.closing && sale === undefined
      ? Number(values.returned) > Number(values.testing)
        ? "Returned quantity exceeds testing."
        : values.resetBefore || values.resetAfter
          ? "Invalid reset totalizers."
          : Number(values.closing) < (initial?.opening ?? n?.meter ?? 0)
            ? "Closing totalizer is below opening."
            : "Invalid totalizer or adjustments."
      : "";
  return (
    <div
      className="reading-wizard capture-studio"
      ref={wizard}
      data-guided-step={step}
      onKeyDownCapture={(e) => {
        if (
          e.key === "Enter" &&
          step < 2 &&
          !choosing &&
          e.target instanceof HTMLInputElement &&
          e.target.type !== "file"
        ) {
          e.preventDefault();
          advance();
        }
      }}
      onInvalidCapture={(e) => {
        const section = (e.target as HTMLElement).closest<HTMLElement>(
          "[data-entry-step]",
        );
        if (section) {
          choose(false);
          setStep(Number(section.dataset.entryStep));
        }
        (e.target as HTMLElement).closest("details")?.setAttribute("open", "");
      }}
    >
      <input type="hidden" name="nozzle" value={selected} />
      <input type="hidden" name="baseline" value={n?.baseline ?? ""} />
      {!choosing && (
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
      )}
      <section
        className="entry-step capture-step"
        data-entry-step="0"
        hidden={step !== 0}
      >
        <div className="nozzle-picker" hidden={!choosing}>
          <div className="capture-question">
            <h3 tabIndex={-1}>Nozzle</h3>
          </div>
          <div className="fuel-choices" aria-label="Choose fuel">
            <button
              type="button"
              aria-pressed={!fuel}
              onClick={() => filterFuel("")}
            >
              All fuels
            </button>
            {[
              ...new Map(
                nozzles.map((x) => [`${x.product}:${x.unit}`, x]),
              ).values(),
            ].map((x) => (
              <button
                type="button"
                key={`${x.product}:${x.unit}`}
                aria-pressed={fuel === `${x.product}:${x.unit}`}
                onClick={() => filterFuel(`${x.product}:${x.unit}`)}
              >
                {x.product}
              </button>
            ))}
          </div>
          <div className="nozzle-choice-grid">
            {shownNozzles.map((x) => (
              <button
                type="button"
                key={x.id}
                className={`nozzle-choice fuel-${x.product.toLowerCase()}`}
                data-nozzle-choice={x.id}
                disabled={x.blocked}
                onClick={() => pick(x)}
                aria-label={`Select ${x.name}, ${x.product}`}
              >
                <span className="nozzle-choice-top">
                  <span className="nozzle-art">
                    <Fuel size={29} strokeWidth={1.6} />
                  </span>
                  <span className="fuel-chip">{x.product}</span>
                </span>
                <strong>{x.name}</strong>
                <small>
                  {x.blocked
                    ? "Legacy session open"
                    : `Opening: ${quantity(x.meter)} ${x.unit}`}
                </small>
                <span className="nozzle-choice-bottom">
                  {rupees(money(x.price))}/{x.unit}
                  <ArrowRight size={17} />
                </span>
              </button>
            ))}
          </div>
          {!shownNozzles.length && <p>No nozzles available for this fuel.</p>}
        </div>
        <div className="capture-meter-workbench" hidden={choosing}>
          <div className="capture-question">
            <h3 tabIndex={-1}>Meter reading</h3>
          </div>
          <div className="chosen-nozzle">
            <span className="nozzle-label">Nozzle</span>
            <button
              type="button"
              className="nozzle-select"
              onClick={() => choose(true)}
              disabled={!!initial}
              aria-label="Change nozzle"
            >
              <strong>{n?.name}</strong>
              <ChevronDown size={18} />
            </button>
          </div>
          <div className="opening-summary">
            <div className="previous-meter">
              <span>Opening totalizer</span>
              <strong>
                {quantity(initial?.opening ?? n?.meter ?? 0)}{" "}
                <small>{n?.unit}</small>
              </strong>
            </div>
            <div className="opening-rate">
              <span>Rate</span>
              <strong>
                {rupees(money(previewPrice))}/{n?.unit}
              </strong>
            </div>
          </div>
          <div className="meter-instrument">
            {!initial && (
              <label className="observed-at">
                Observed at
                <input
                  type="datetime-local"
                  name="at"
                  step="60"
                  value={values.at}
                  onChange={(e) => set({ ...values, at: e.target.value })}
                />
                <small>Optional · current time</small>
              </label>
            )}
            <label className="meter-entry">
              Closing totalizer ({n?.unit ?? "L"})
              <span className="meter-input-wrap">
                <input
                  aria-label={`Closing totalizer (${n?.unit ?? "L"})`}
                  name="closing"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                  required
                  pattern="[0-9]+([.][0-9]{1,3})?"
                  value={values.closing}
                  onChange={(e) =>
                    set({
                      ...values,
                      closing: e.target.value.replace(/[,\s]/g, ""),
                    })
                  }
                  aria-describedby="meter-feedback"
                  aria-invalid={!!meterError}
                />
              </span>
            </label>
            <div
              id="meter-feedback"
              className="meter-inline-feedback"
              aria-live="polite"
              hidden={!meterError}
            >
              {meterError}
            </div>
          </div>
          <div className="photo-capture">
            <input
              ref={photoInput}
              className="sr-only"
              aria-label="Totalizer photo (optional)"
              type="file"
              name="attachment"
              accept="image/png,image/jpeg"
              capture="environment"
              onChange={(e) => {
                const file = e.target.files?.[0];
                setPhoto(file ? URL.createObjectURL(file) : "");
              }}
            />
            <button
              type="button"
              className="photo-capture-button"
              onClick={() => photoInput.current?.click()}
            >
              {photo ? (
                <img src={photo} alt="Selected meter photo" />
              ) : (
                <Camera size={22} />
              )}
              <span>
                <strong>{photo ? "Meter photo" : "Attach photo"}</strong>
              </span>
            </button>
            {photo && (
              <button
                type="button"
                className="capture-close"
                aria-label="Remove meter photo"
                onClick={() => {
                  if (photoInput.current) photoInput.current.value = "";
                  setPhoto("");
                }}
              >
                <X size={16} />
              </button>
            )}
          </div>
          <details className="capture-more">
            <summary>Adjustments</summary>
            <div className="adjustment-fields">
              {field(`Testing (${n?.unit ?? "L"})`, "testing")}
              {field(`Returned testing (${n?.unit ?? "L"})`, "returned")}
              {field(`Own use (${n?.unit ?? "L"})`, "ownUse")}
              {field(`Sampling (${n?.unit ?? "L"})`, "sampling")}
            </div>
            <details className="capture-more">
              <summary>Meter reset</summary>
              <div className="adjustment-fields">
                {field("Totalizer before reset", "resetBefore", "0.001", false)}
                {field("Totalizer after reset", "resetAfter", "0.001", false)}
              </div>
              <p>Reset reason required.</p>
            </details>
          </details>
          <aside className="capture-sale-card" aria-live="polite">
            <h3>Sale summary</h3>
            <div className="sale-summary-values">
              <div>
                <small>Volume sold</small>
                <strong>
                  {sold === undefined ? "—" : quantity(sold)} {n?.unit}
                </strong>
              </div>
              <div>
                <small>Rate</small>
                <strong>
                  {rupees(money(previewPrice))}/{n?.unit}
                </strong>
              </div>
              <div>
                <small>Sales</small>
                <strong data-testid="calculated-sale">
                  {sale === undefined ? "—" : rupees(sale)}
                </strong>
              </div>
            </div>
          </aside>
          <div className="wizard-actions">
            {!initial && (
              <button
                type="button"
                className="secondary"
                onClick={() => wizard.current?.closest("dialog")?.close()}
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              className="primary"
              disabled={sale === undefined || !n || n.blocked}
              onClick={advance}
            >
              Continue to payments <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </section>
      <section
        className="entry-step capture-step"
        data-entry-step="1"
        hidden={step !== 1}
      >
        <div className="capture-question">
          <h3 tabIndex={-1}>Payments</h3>
          <p>
            {n?.name} · {quantity(sold ?? 0)} {n?.unit} sold
          </p>
        </div>
        <div className="payment-sale-heading">
          <span>Sales</span>
          <strong>{sale === undefined ? "—" : rupees(sale)}</strong>
          {fleetCredit > 0 && (
            <small>
              Fleet credit {rupees(fleetCredit)} · Balance{" "}
              {rupees((sale ?? 0) - fleetCredit)}
            </small>
          )}
        </div>
        <ReadingPaymentFields
          key={selected}
          values={values}
          set={set}
          sale={sale}
          fleetCredit={fleetCredit}
          customers={customers}
        />
        <div className="wizard-actions">
          {!initial && (
            <button
              type="button"
              className="secondary capture-cancel"
              onClick={() => wizard.current?.closest("dialog")?.close()}
            >
              Cancel
            </button>
          )}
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
            Review reading <ArrowRight size={16} />
          </button>
        </div>
      </section>
      <section
        className="entry-step capture-step"
        data-entry-step="2"
        hidden={step !== 2}
      >
        <div className="capture-question">
          <h3 tabIndex={-1}>Review reading</h3>
        </div>
        <div className="reading-receipt">
          <div className="receipt-top">
            <span className="nozzle-art">
              <Fuel size={25} />
            </span>
            <div>
              <strong>{n?.name}</strong>
              <small>
                {n?.product} ·{" "}
                {values.at
                  ? `${values.at.replace("T", " ")} IST`
                  : "Observed at posting"}
              </small>
            </div>
            <ShieldCheck size={24} />
          </div>
          <div className="receipt-total">
            <span>Sales</span>
            <strong>{sale === undefined ? "—" : rupees(sale)}</strong>
            <small>
              {quantity(sold ?? 0)} {n?.unit} sold
            </small>
          </div>
          <div className="receipt-meter">
            <span>
              Opening totalizer
              <strong>{quantity(initial?.opening ?? n?.meter ?? 0)}</strong>
            </span>
            <ArrowRight size={17} />
            <span>
              Closing totalizer
              <strong>{quantity(Number(values.closing || 0))}</strong>
            </span>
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
                  {key === "credit" && Number(values.credit) > 0 && (
                    <small>
                      {customers.find((c) => c.id === values.customer)?.name}
                    </small>
                  )}
                </dt>
                <dd>{rupees(money(Number(values[key] || 0)))}</dd>
              </div>
            ))}
            {Number(values.digital) > 0 && (
              <div>
                <dt>Legacy digital</dt>
                <dd>{rupees(money(Number(values.digital)))}</dd>
              </div>
            )}
            {fleetCredit > 0 && (
              <div>
                <dt>Confirmed fleet credit</dt>
                <dd>{rupees(fleetCredit)}</dd>
              </div>
            )}
          </dl>
          {photo && (
            <div className="receipt-photo">
              <img src={photo} alt="Meter evidence attached" />
              <span>Meter photo attached</span>
            </div>
          )}
        </div>
        <ReadingMismatchNotice difference={remaining} />
        <label className="receipt-reference">
          Reference
          <input
            name="reference"
            required
            maxLength={100}
            value={values.reference}
            onChange={(e) => set({ ...values, reference: e.target.value })}
          />
        </label>
        <label className="receipt-notes">
          {initial
            ? "Correction reason"
            : values.resetBefore || values.resetAfter
              ? "Meter reset reason"
              : "Notes (optional)"}
          <input
            name="reason"
            required={!!initial || !!values.resetBefore || !!values.resetAfter}
            maxLength={500}
          />
        </label>
        <div className="wizard-actions">
          {!initial && (
            <button
              type="button"
              className="secondary capture-cancel"
              onClick={() => wizard.current?.closest("dialog")?.close()}
            >
              Cancel
            </button>
          )}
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
            disabled={step !== 2 || !paymentsValid || !n || n.blocked}
          >
            {initial ? "Save correction" : "Save reading"}
            <Check size={17} />
          </button>
        </div>
      </section>
    </div>
  );
}
