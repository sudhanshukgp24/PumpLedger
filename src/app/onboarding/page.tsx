import Link from "next/link";
import { pageData } from "@/lib/page-data";
import { workspaceChecklist } from "@/lib/onboarding";
import { Shell } from "../components";
export default async function Onboarding() {
  const { user, state } = await pageData(["owner"]);
  const steps = workspaceChecklist(user);
  const completed = steps.filter((step) => step.done).length;
  const next = steps.find((step) => !step.done);
  return (
    <Shell user={user} outlet={state.outlet} active="/onboarding">
      <div className="page-heading">
        <div>
          <span className="eyebrow">GET READY TO OPERATE</span>
          <h1>Launch checklist</h1>
          <p>
            {steps.filter((s) => s.done).length} of {steps.length} completed ·{" "}
            {state.outlet}
          </p>
        </div>
      </div>
      {user.outlet === "all" ? (
        <section className="panel">
          <p>Select one station to review its setup.</p>
        </section>
      ) : (
        <>
          <section className="panel launch-progress">
            <div>
              <span className="eyebrow">YOUR PROGRESS</span>
              <h2>
                {next
                  ? "A few steps from your first sale."
                  : "Your station setup is complete."}
              </h2>
              <p>
                {completed} of {steps.length} complete. Your workspace and
                account already count toward your setup.
              </p>
            </div>
            <div
              className="progress"
              role="progressbar"
              aria-label="Station setup progress"
              aria-valuemin={0}
              aria-valuemax={steps.length}
              aria-valuenow={completed}
            >
              <span style={{ width: `${(completed / steps.length) * 100}%` }} />
            </div>
            {next && (
              <Link className="primary" href={next.href}>
                Continue: {next.title} →
              </Link>
            )}
          </section>
          <div className="launch-steps">
            {steps.map((step, index) => (
              <section className="panel" key={step.title}>
                <span className={`badge ${step.done ? "approved" : "neutral"}`}>
                  {step.done ? "Complete" : "To do"} · {index + 1}
                </span>
                <h2>{step.title}</h2>
                <p>{step.description}</p>
                <Link className="secondary" href={step.href}>
                  {step.done ? "Review" : "Continue"} →
                </Link>
              </section>
            ))}
          </div>
        </>
      )}
      <section className="panel">
        <h2>Record your first station sale</h2>
        <p>
          Assign your team in Shifts. Separately, a manager can enter a meter
          reading with cash, digital and credit payments in Readings. Review the
          resulting sale, stock movement and accounting entry. Bank settlement
          remains a separate step.
        </p>
        <Link href="/readings" className="primary">
          Open readings
        </Link>
      </section>
    </Shell>
  );
}
