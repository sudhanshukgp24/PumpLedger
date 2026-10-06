const value = process.argv[2];
const origin = new URL(value ?? "");
if (
  origin.protocol !== "https:" ||
  origin.pathname !== "/" ||
  origin.username ||
  origin.password ||
  origin.search ||
  origin.hash
)
  throw new Error(
    "Usage: node scripts/check-production.mjs https://pump.example.com",
  );
const get = (path) =>
  fetch(new URL(path, origin), {
    signal: AbortSignal.timeout(20000),
    redirect: "manual",
  });
const health = await get("/api/health");
if (!health.ok || (await health.json()).status !== "ok")
  throw new Error("Public health check failed.");
const login = await get("/login");
for (const [key, expected] of [
  ["x-content-type-options", "nosniff"],
  ["x-frame-options", "DENY"],
])
  if (login.headers.get(key) !== expected)
    throw new Error(`Missing security header: ${key}`);
if (!login.headers.get("strict-transport-security"))
  throw new Error("HTTPS strict transport header is missing.");
if (login.headers.has("x-powered-by"))
  throw new Error("Unexpected framework disclosure header.");
if (
  !login.headers
    .get("content-security-policy")
    ?.includes("frame-ancestors 'none'")
)
  throw new Error("Frame restriction is missing.");
const register = await get("/register");
if (
  ![303, 307, 308].includes(register.status) ||
  !register.headers.get("location")?.endsWith("/login")
)
  throw new Error("Public registration is not closed.");
if ((await get("/api/notifications")).status !== 401)
  throw new Error("Unauthenticated notification access was not rejected.");
if (![401, 404].includes((await get("/api/android")).status))
  throw new Error("Android download is exposed to unauthenticated visitors.");
console.log(
  "HTTPS, public health, security headers, closed registration and unauthenticated API checks passed.",
);
