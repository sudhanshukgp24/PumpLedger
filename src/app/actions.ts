"use server";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, checkPassword, readState } from "@/lib/store";
import { digest, requireUser } from "@/lib/auth";
import {
  createWorkspace,
  createAccessLink,
  acceptAccessLink,
} from "@/lib/onboarding";
import { execute } from "@/lib/service";
import { registrationEnabled } from "@/lib/production";
export async function login(form: FormData) {
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(form.get("password") ?? "");
  const attempt = db
    .prepare("SELECT count,reset FROM attempts WHERE key=?")
    .get(email) as { count: number; reset: number } | undefined;
  if (attempt && attempt.reset > Date.now() && attempt.count >= 10)
    redirect(
      "/login?error=Too%20many%20attempts.%20Try%20again%20in%2015%20minutes.",
    );
  const user = db
    .prepare("SELECT id,password FROM users WHERE email=? AND active=1")
    .get(email) as { id: string; password: string } | undefined;
  if (
    password.length > 128 ||
    !user ||
    !checkPassword(password, user.password)
  ) {
    db.prepare(
      "INSERT INTO attempts(key,count,reset) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN reset<? THEN 1 ELSE count+1 END,reset=CASE WHEN reset<? THEN excluded.reset ELSE reset END",
    ).run(email, Date.now() + 900000, Date.now(), Date.now());
    redirect("/login?error=Invalid%20email%20or%20password");
  }
  db.prepare("DELETE FROM attempts WHERE key=?").run(email);
  const token = randomBytes(32).toString("hex");
  db.prepare("INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)").run(
    digest(token),
    user.id,
    Date.now() + 28800000,
  );
  (await cookies()).set("pump-session", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 28800,
  });
  redirect("/");
}
export async function logout() {
  const c = await cookies();
  const token = c.get("pump-session")?.value;
  if (token)
    db.prepare("DELETE FROM sessions WHERE token=?").run(digest(token));
  c.delete("pump-session");
  redirect("/login");
}
export async function command(
  form: FormData,
): Promise<{ error?: string; path?: string }> {
  const actor = await requireUser();
  if (
    form.get("capturedScope") &&
    form.get("capturedScope") !== `${actor.tenant}:${actor.outlet}:${actor.id}`
  )
    return {
      error:
        "The captured user or pump differs from your current selection. Switch back to that pump and retry with the original user.",
    };
  const back = String(form.get("back") ?? "/");
  const safe =
    /^\/(?:shifts(?:\/[a-zA-Z0-9-]+)?|readings(?:\/(?:[a-zA-Z0-9-]+|legacy(?:\/[a-zA-Z0-9-]+)?))?|approvals|notifications|stock|setup|reports|customers|fleet|loyalty|finance|deliveries|accounting|portal|my-rewards|settings)?$/.test(
      back,
    )
      ? back
      : "/";
  const input: Record<string, unknown> = Object.fromEntries(form);
  if (form.get("action") === "station-readings") {
    try {
      const rows = JSON.parse(String(form.get("readings") ?? ""));
      if (!Array.isArray(rows) || !rows.length || rows.length > 100)
        return { error: "Select at least one station nozzle." };
      let bytes = 0;
      for (const row of rows) {
        if (
          !row ||
          typeof row !== "object" ||
          Array.isArray(row) ||
          typeof row.nozzle !== "string"
        )
          return { error: "Invalid reading row." };
        // Evidence is accepted only from the uploaded file, never JSON input.
        delete row.evidence;
        const file = form.get(`attachment:${row.nozzle}`);
        if (file instanceof File && file.size) {
          bytes += file.size;
          if (bytes > 3 * 1024 * 1024)
            return { error: "Reading photos must total less than 3 MB." };
          row.evidence = Buffer.from(await file.arrayBuffer()).toString(
            "base64",
          );
        }
      }
      input.readings = rows;
      for (const key of Object.keys(input))
        if (key.startsWith("attachment:")) delete input[key];
    } catch {
      return { error: "Invalid reading data." };
    }
  }
  if (String(form.get("action")).startsWith("employee-shift-"))
    input.employees = form.getAll("employees");
  const attachment = form.get("attachment");
  if (attachment instanceof File && attachment.size) {
    if (attachment.size > 3 * 1024 * 1024)
      return { error: "Use an image smaller than 3 MB." };
    input.evidence = Buffer.from(await attachment.arrayBuffer()).toString(
      "base64",
    );
  }
  delete input.attachment;
  const action = String(form.get("action"));
  try {
    execute(actor, action, input);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unable to save.";
    return {
      error: message.includes("UNIQUE constraint")
        ? "This email or reference is already registered."
        : message,
    };
  }
  const current = readState(actor.tenant);
  if (
    actor.outlet !== "all" &&
    (!current.outlets.some((x) => x.id === actor.outlet) ||
      (action === "archive-outlet" && input.station === actor.outlet))
  ) {
    const next = current.outlets.find((x) => x.active !== false);
    if (next)
      (await cookies()).set("pump-outlet", next.id, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
      });
  }
  revalidatePath("/", "layout");
  const started =
    action === "start"
      ? readState(actor.tenant, actor.outlet)
          .shifts.slice()
          .reverse()
          .find((s) => s.status === "open")
      : null;
  return {
    path: started
      ? `/readings/legacy/${started.id}?saved=1`
      : `${safe}?saved=1`,
  };
}
export async function switchOutlet(form: FormData) {
  const a = await requireUser();
  const selected = String(form.get("outlet"));
  const s = readState(a.tenant);
  if (
    (selected === "all" && a.role !== "owner") ||
    (selected !== "all" &&
      !s.outlets.some(
        (o) =>
          o.id === selected &&
          (a.role === "owner" || a.outlets?.includes(o.id)),
      ))
  )
    throw new Error("Outlet access denied.");
  (await cookies()).set("pump-outlet", selected, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
  revalidatePath("/", "layout");
  const back = String(form.get("back") ?? "/");
  redirect(
    [
      "/",
      "/setup",
      "/readings",
      "/approvals",
      "/notifications",
      "/shifts",
      "/stock",
      "/finance",
      "/reports",
      "/analytics",
      "/customers",
      "/accounting",
      "/fleet",
      "/deliveries",
      "/loyalty",
      "/settings",
      "/onboarding",
      "/portal",
      "/my-rewards",
    ].includes(back)
      ? back
      : "/",
  );
}

export async function registerWorkspace(
  form: FormData,
): Promise<{ error?: string; path?: string }> {
  if (!registrationEnabled())
    return {
      error: "Workspace creation is closed. Contact your administrator.",
    };
  if (await (await import("@/lib/auth")).currentUser())
    return { error: "Sign out before creating a different workspace." };
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  const key = `signup:${email}`;
  const attempt = db
    .prepare("SELECT count,reset FROM attempts WHERE key=?")
    .get(key);
  if (
    attempt &&
    Number(attempt.reset) > Date.now() &&
    Number(attempt.count) >= 10
  )
    return { error: "Too many attempts. Try again in 15 minutes." };
  db.prepare(
    "INSERT INTO attempts(key,count,reset) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN reset<? THEN 1 ELSE count+1 END,reset=CASE WHEN reset<? THEN excluded.reset ELSE reset END",
  ).run(key, Date.now() + 900000, Date.now(), Date.now());
  try {
    const workspace = createWorkspace(Object.fromEntries(form));
    const token = randomBytes(32).toString("hex");
    db.prepare("INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)").run(
      digest(token),
      workspace.user,
      Date.now() + 28800000,
    );
    const c = await cookies();
    c.set("pump-session", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 28800,
    });
    c.set("pump-outlet", "main", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    });
    revalidatePath("/", "layout");
    return { path: "/onboarding" };
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : "Unable to create workspace.",
    };
  }
}
export async function issueAccessLink(
  form: FormData,
): Promise<{ error?: string; link?: string }> {
  try {
    const actor = await requireUser();
    const token = createAccessLink(actor, String(form.get("user")));
    return { link: `/activate?token=${token}` };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Unable to issue link.",
    };
  }
}
export async function setAccessPassword(
  form: FormData,
): Promise<{ error?: string; path?: string }> {
  try {
    acceptAccessLink(
      String(form.get("token")),
      form.get("password"),
      form.get("confirmPassword"),
    );
    return { path: "/login?activated=1" };
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : "Unable to activate account.",
    };
  }
}
