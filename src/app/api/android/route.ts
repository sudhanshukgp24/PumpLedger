import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { currentUser } from "@/lib/auth";
export const dynamic = "force-dynamic";
export async function GET() {
  const production = process.env.NODE_ENV === "production";
  if (production && !process.env.PUMP_ANDROID_APK)
    return new Response("Android app is not available.", { status: 404 });
  if (production && !(await currentUser()))
    return new Response("Sign in required.", { status: 401 });
  try {
    const apk = await readFile(
      resolve(
        production
          ? process.env.PUMP_ANDROID_APK!
          : "artifacts/pumpledger-local.apk",
      ),
    );
    return new Response(apk, {
      headers: {
        "Content-Type": "application/vnd.android.package-archive",
        "Content-Disposition": `attachment; filename="${production ? "pumpledger.apk" : "pumpledger-local.apk"}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(
      production
        ? "Android app is not available."
        : "Android APK is not built yet. Run npm run android:build.",
      { status: 404 },
    );
  }
}
