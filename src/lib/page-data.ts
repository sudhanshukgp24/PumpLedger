import { redirect } from "next/navigation";
import { requireUser } from "./auth";
import { readState, users } from "./store";
import type { Role } from "./domain";
export async function pageData(roles: Role[]) {
  const user = await requireUser();
  if (!roles.includes(user.role))
    redirect(
      user.role === "fleet"
        ? "/portal"
        : user.role === "customer"
          ? "/my-rewards"
          : "/",
    );
  const state = readState(user.tenant, user.outlet);
  return {
    user,
    state,
    team: users(user.tenant),
    organization: readState(user.tenant),
  };
}
