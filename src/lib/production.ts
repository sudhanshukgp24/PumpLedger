export const registrationEnabled = () =>
  process.env.PUMP_REGISTRATION_ENABLED === "1" ||
  (process.env.NODE_ENV !== "production" &&
    process.env.PUMP_REGISTRATION_ENABLED !== "0");

export function publicOrigin(value = process.env.PUMP_PUBLIC_URL) {
  if (!value) return undefined;
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    !url.hostname.includes(".") ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    (url.port && url.port !== "443")
  )
    throw new Error("PUMP_PUBLIC_URL must be an HTTPS domain origin.");
  return url.origin;
}
