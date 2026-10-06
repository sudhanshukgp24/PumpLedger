import { pageData } from "@/lib/page-data";
import { pointsBalance, rupees, dateTime } from "@/lib/domain";
import { Shell, Notice, Form, Field } from "../components";
import QR from "../qr";
export default async function Loyalty({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { user, state: s } = await pageData([
    "owner",
    "supervisor",
    "operator",
  ]);
  const l = s.loyalty,
    sh = s.shifts.find(
      (sh) =>
        sh.status === "open" &&
        (user.role !== "operator" ||
          sh.lines.some((l) => l.operator === user.id)),
    );
  return (
    <Shell user={user} outlet={s.outlet} active="/loyalty">
      <Notice {...await searchParams} />
      <div className="page-heading">
        <div>
          <span className="eyebrow">CUSTOMER REWARDS</span>
          <h1>Rewards</h1>
          <p>Members, points and redemptions.</p>
        </div>
      </div>
      {user.role === "owner" && (
        <section className="panel">
          <h2>Program settings</h2>
          <Form action="loyalty-config" back="/loyalty">
            <label>
              Program
              <select name="enabled" defaultValue={l.enabled ? "yes" : "no"}>
                <option value="yes">Enabled</option>
                <option value="no">Disabled</option>
              </select>
            </label>
            <Field
              label="Points per ₹ spent"
              name="rate"
              type="number"
              min="0"
              step="0.01"
              defaultValue={l.pointsPerRupee}
            />
            <Field
              label="Value of one point (₹)"
              name="value"
              type="number"
              min="0.01"
              step="0.01"
              defaultValue={l.redemptionPaise / 100}
            />
            <Field
              label="Minimum redemption points"
              name="minimum"
              type="number"
              min="1"
              step="1"
              defaultValue={l.minimum}
            />
            <Field
              label="Expiry days"
              name="expiryDays"
              type="number"
              min="1"
              step="1"
              defaultValue={l.expiryDays}
            />
            <Field
              label="Gold qualifying spend (₹)"
              name="goldSpend"
              type="number"
              min="0"
              step="0.01"
              defaultValue={l.goldSpend / 100}
            />
            <Field
              label="Gold qualifying visits"
              name="goldVisits"
              type="number"
              min="1"
              step="1"
              defaultValue={l.goldVisits}
            />
            <Field
              label="Referral bonus points"
              name="referralPoints"
              type="number"
              min="0"
              step="1"
              defaultValue={l.referralPoints}
            />
            <button className="primary">Save loyalty program</button>
          </Form>
          <p className="muted">
            Gold requires both spend and visit targets. Program changes apply to
            future postings; existing point history stays intact.
          </p>
        </section>
      )}
      {user.role !== "operator" && (
        <section className="panel">
          <h2>Enroll a member</h2>
          <Form action="member" back="/loyalty">
            <Field label="Member name" name="name" />
            <Field label="Member phone" name="phone" type="tel" />
            <Field
              label="Referral code (optional)"
              name="referral"
              required={false}
            />
            <button className="primary">Enroll member</button>
          </Form>
        </section>
      )}
      <section className="panel">
        <h2>Record an eligible purchase</h2>
        {sh ? (
          <Form action="earn" back="/loyalty">
            <input type="hidden" name="shift" value={sh.id} />
            <label>
              Member
              <select name="member">
                {s.members
                  .filter((m) => m.active)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
              </select>
            </label>
            <Field label="Purchase reference" name="reference" />
            <Field
              label="Purchase amount (₹)"
              name="amount"
              type="number"
              min="0.01"
              step="0.01"
            />
            <button className="primary" disabled={!l.enabled}>
              Award points
            </button>
          </Form>
        ) : (
          <p>An active shift is required to attribute a purchase.</p>
        )}
      </section>
      <div className="module-grid">
        {s.members.map((m) => {
          const events = s.rewards.filter((e) => e.member === m.id),
            spend = events.reduce((sum, e) => sum + e.amount, 0),
            visits = events.filter(
              (e) =>
                e.kind === "earn" &&
                e.amount > 0 &&
                !s.rewards.some((r) => r.reverses === e.id),
            ).length;
          return (
            <section className="panel" key={m.id}>
              <span className="badge neutral">
                {spend >= l.goldSpend && visits >= l.goldVisits
                  ? "Gold"
                  : "Silver"}
              </span>
              <h2>{m.name}</h2>
              <div className="inline-metrics">
                <div>
                  <small>Points</small>
                  <strong>{pointsBalance(s, m.id)}</strong>
                </div>
                <div>
                  <small>Visits</small>
                  <strong>{visits}</strong>
                </div>
                <div>
                  <small>Fulfilled savings</small>
                  <strong>
                    {rupees(
                      events
                        .filter((e) => e.fulfilled)
                        .reduce((sum, e) => sum + e.savings, 0),
                    )}
                  </strong>
                </div>
              </div>
              <QR token={m.token} label="Loyalty identity QR" />
              <p>
                Referral code: <strong>{m.referral}</strong>
              </p>
              {user.role !== "operator" && (
                <Form action="redeem" back="/loyalty">
                  <input type="hidden" name="member" value={m.id} />
                  <Field
                    label="Points to redeem"
                    name="points"
                    type="number"
                    min="1"
                    step="1"
                  />
                  <Field
                    label="Reward / fulfillment reference"
                    name="reference"
                  />
                  <button className="primary">Reserve reward</button>
                </Form>
              )}
              <details>
                <summary>Reward history ({events.length})</summary>
                {events
                  .slice()
                  .reverse()
                  .map((e) => (
                    <div className="record-card" key={e.id}>
                      <strong>
                        {e.kind} · {e.points} points
                      </strong>
                      <p>
                        {dateTime(e.at)} · {e.reference} ·{" "}
                        {e.fulfilled ? "Completed" : "Awaiting fulfillment"}
                      </p>
                      {user.role !== "operator" &&
                        e.kind === "redeem" &&
                        !e.fulfilled && (
                          <Form action="fulfill-reward" back="/loyalty">
                            <input type="hidden" name="event" value={e.id} />
                            <button className="secondary">
                              Confirm fulfillment
                            </button>
                          </Form>
                        )}
                      {user.role !== "operator" &&
                        ["earn", "redeem"].includes(e.kind) &&
                        !s.rewards.some((r) => r.reverses === e.id) && (
                          <Form action="reverse-reward" back="/loyalty">
                            <input type="hidden" name="event" value={e.id} />
                            <Field label="Reversal reason" name="reason" />
                            <button className="secondary">
                              Reverse reward event
                            </button>
                          </Form>
                        )}
                    </div>
                  ))}
              </details>
            </section>
          );
        })}
      </div>
    </Shell>
  );
}
