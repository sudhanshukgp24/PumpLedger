import { randomBytes, createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import {
  generateSampleData,
  SAMPLE_TENANT,
  SAMPLE_EMAIL,
} from "../src/lib/sample-data";

const sample = generateSampleData();
if (process.argv.includes("--dry-run")) {
  console.log(JSON.stringify(sample.manifest, null, 2));
} else {
  const { db, hashPassword } = await import("../src/lib/store");
  const fingerprint = () =>
    new Map(
      (
        db
          .prepare("SELECT id,state FROM tenants WHERE id <> ?")
          .all(SAMPLE_TENANT) as { id: string; state: string }[]
      ).map((r) => [r.id, createHash("sha256").update(r.state).digest("hex")]),
    );
  const before = fingerprint();
  if (db.prepare("SELECT id FROM tenants WHERE id=?").get(SAMPLE_TENANT)) {
    console.log(
      `Sample workspace already exists. No records or passwords changed. Sign in as ${SAMPLE_EMAIL}.`,
    );
    db.close();
  } else {
    const ownerPassword = `Sample!${randomBytes(10).toString("base64url")}`;
    const insert = db.prepare(
      "INSERT INTO users(id,tenant,name,role,email,password,outlets,active) VALUES(?,?,?,?,?,?,?,1)",
    );
    const rows = sample.team.map((u) => ({
      ...u,
      hash: hashPassword(
        u.role === "owner"
          ? ownerPassword
          : randomBytes(24).toString("base64url"),
      ),
    }));
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("INSERT INTO tenants(id,state) VALUES(?,?)").run(
        SAMPLE_TENANT,
        JSON.stringify(sample.state),
      );
      for (const u of rows)
        insert.run(
          u.id,
          u.tenant,
          u.name,
          u.role,
          u.email,
          u.hash,
          JSON.stringify(u.outlets),
        );
      db.prepare(
        "INSERT INTO audit(tenant,actor,action,at,detail) VALUES(?,?,?,?,?)",
      ).run(
        SAMPLE_TENANT,
        "sample-owner",
        "sample-history-import",
        new Date().toISOString(),
        JSON.stringify({
          outlet: "all",
          by: "Arjun Mehta",
          synthetic: true,
          from: sample.manifest.from,
          to: sample.manifest.to,
          counts: sample.manifest.counts,
        }),
      );
      const after = fingerprint();
      if (
        before.size !== after.size ||
        [...before].some(([id, hash]) => hash !== after.get(id))
      )
        throw new Error("Existing tenant changed; rolling back import.");
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      db.close();
      throw error;
    }
    mkdirSync("artifacts", { recursive: true });
    writeFileSync(
      "artifacts/three-year-sample-summary.json",
      JSON.stringify(sample.manifest, null, 2) + "\n",
    );
    console.log(
      JSON.stringify(
        {
          email: SAMPLE_EMAIL,
          password: ownerPassword,
          existingTenantsUnchanged: before.size,
          ...sample.manifest.counts,
          from: sample.manifest.from,
          to: sample.manifest.to,
          salesRupees: sample.manifest.totals.salesPaise / 100,
        },
        null,
        2,
      ),
    );
    db.close();
  }
}
