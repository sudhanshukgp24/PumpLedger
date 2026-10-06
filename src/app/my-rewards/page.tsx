import { pageData } from "@/lib/page-data";
import { pointsBalance, rupees, dateTime } from "@/lib/domain";
import { Shell } from "../components";
import QR from "../qr";
export default async function MyRewards() {
  const { user, state: s } = await pageData(["customer"]);
  const m = s.members.find((m) => m.id === user.customerId);
  if (!m)
    return (
      <Shell user={user} outlet={s.outlet} active="/my-rewards">
        <p className="notice error">
          Membership unavailable. Contact the station.
        </p>
      </Shell>
    );
  const events = s.rewards.filter((e) => e.member === m.id),
    spend = events.reduce((sum, e) => sum + e.amount, 0),
    visits = events.filter(
      (e) =>
        e.kind === "earn" &&
        e.amount > 0 &&
        !s.rewards.some((r) => r.reverses === e.id),
    ).length;
  const gold = spend >= s.loyalty.goldSpend && visits >= s.loyalty.goldVisits;
  return (
    <Shell user={user} outlet={s.outlet} active="/my-rewards">
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR LOYALTY CARD</span>
          <h1>Rewards</h1>
          <p>{m.name}</p>
        </div>
        <span className="badge neutral">{gold ? "Gold" : "Silver"}</span>
      </div>
      <section className="panel">
        <QR token={m.token} label="Your loyalty QR" />
        <div className="inline-metrics">
          <div>
            <small>Available points</small>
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
        <h3>{gold ? "Gold member" : "Progress to Gold"}</h3>
        <p>
          Qualifying spend: {rupees(spend)} / {rupees(s.loyalty.goldSpend)} ·
          Visits: {visits} / {s.loyalty.goldVisits}. Both targets are required.
        </p>
        <p>
          Refer a friend with <strong>{m.referral}</strong>. Referral points are
          awarded after their first qualifying purchase.
        </p>
        <p className="muted">
          Redeem with station staff. Minimum {s.loyalty.minimum} points. One
          point is worth {rupees(s.loyalty.redemptionPaise)} under the current
          program.
        </p>
      </section>
      <section className="panel">
        <h2>Reward history</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Activity</th>
                <th>Points</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {events
                .slice()
                .reverse()
                .map((e) => (
                  <tr key={e.id}>
                    <td>{dateTime(e.at)}</td>
                    <td>{e.kind}</td>
                    <td>{e.points}</td>
                    <td>
                      {e.fulfilled ? "Completed" : "Awaiting fulfillment"}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
    </Shell>
  );
}
