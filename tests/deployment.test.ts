import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  statSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { packageProduction } from "../scripts/package-production.mjs";

test("production release packaging excludes databases, customer metadata, environment files and signing keys", () => {
  const root = mkdtempSync(join(tmpdir(), "pump-package-test-"));
  const save = (file: string, content = "public source") => {
    const path = join(root, file);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, content);
  };
  try {
    for (const directory of ["src", "public", "scripts", "tests", "docs"])
      save(`${directory}/keep.ts`);
    for (const file of [
      "package.json",
      "package-lock.json",
      "next.config.ts",
      "next-env.d.ts",
      "tsconfig.json",
      "AGENTS.md",
      "README.md",
      "IMPLEMENTATION.md",
    ])
      save(file);
    save("deploy/ec2/bootstrap.sh");
    save("deploy/ec2/production.env.example");
    save("deploy/ec2/pilot.example.json");
    for (const privateFile of [
      "src/.env.local",
      "src/private.pem",
      "src/private.p12",
      "scripts/signing.keystore",
      "scripts/signing.json",
      "scripts/owner-activation.json",
      "deploy/ec2/production.env",
      "deploy/ec2/pilot.json",
      "data/pump-ledger.sqlite",
      "artifacts/private-photo.png",
    ])
      save(privateFile, "PRIVATE");
    const result = packageProduction(root);
    const paths = execFileSync("tar", ["-tzf", result.artifact], {
      encoding: "utf8",
    });
    for (const part of [
      ".env.local",
      "private.pem",
      "private.p12",
      "signing.keystore",
      "scripts/signing.json",
      "owner-activation.json",
      "deploy/ec2/production.env\n",
      "deploy/ec2/pilot.json",
      "data/",
      "artifacts/",
    ])
      assert.ok(!paths.includes(part), `Excluded file was shipped: ${part}`);
    assert.ok(paths.includes("production.env.example"));
    assert.equal(statSync(result.artifact).mode & 0o777, 0o600);
    assert.equal(
      createHash("sha256").update(readFileSync(result.artifact)).digest("hex"),
      result.sha256,
    );
    assert.ok(
      readFileSync(result.artifact + ".sha256", "utf8").startsWith(
        result.sha256,
      ),
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
