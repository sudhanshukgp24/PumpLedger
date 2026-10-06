import {
  readdirSync,
  lstatSync,
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  rmSync,
  writeFileSync,
  readFileSync,
  chmodSync,
} from "node:fs";
import { join, resolve, dirname } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";

const excluded =
  /(?:^\.env(?!\.example$)|\.(?:pem|key|p12|jks|keystore|sqlite|sqlite3|db)(?:-|$)|^production\.env$|^pilot\.json$|^signing\.json$|^owner-activation.*\.json$)/i;
export function packageProduction(
  root = process.cwd(),
  destination = "artifacts/releases",
) {
  const stage = mkdtempSync(join(tmpdir(), "pumpledger-release-"));
  const files = [];
  const copy = (relative) => {
    const source = join(root, relative),
      name = relative.split("/").at(-1);
    if (excluded.test(name)) return;
    const info = lstatSync(source);
    if (info.isSymbolicLink())
      throw new Error(`Release source contains a symbolic link: ${relative}`);
    if (info.isDirectory()) {
      for (const entry of readdirSync(source).sort())
        copy(`${relative}/${entry}`);
    } else if (info.isFile()) {
      mkdirSync(dirname(join(stage, relative)), { recursive: true });
      copyFileSync(source, join(stage, relative));
      files.push(relative);
    }
  };
  try {
    for (const directory of ["src", "public", "scripts", "tests"])
      copy(directory);
    copy("docs");
    for (const entry of readdirSync(join(root, "deploy/ec2")).sort())
      if (
        /\.(?:sh|service|timer)$/.test(entry) ||
        entry === "Caddyfile" ||
        entry === "infrastructure.json" ||
        entry.endsWith(".example.json") ||
        entry === "production.env.example"
      )
        copy(`deploy/ec2/${entry}`);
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
      copy(file);
    const release = `pumpledger-${new Date().toISOString().replaceAll(/[:.]/g, "-")}-${randomBytes(3).toString("hex")}`;
    writeFileSync(
      join(stage, "release.json"),
      JSON.stringify(
        { release, created: new Date().toISOString(), files },
        null,
        2,
      ),
    );
    mkdirSync(resolve(root, destination), { recursive: true });
    const artifact = resolve(root, destination, `${release}.tar.gz`);
    execFileSync(
      "tar",
      [...(process.platform === "darwin" ? ["--no-xattrs", "--no-acls"] : []), "-czf", artifact, "-C", stage, ...readdirSync(stage).sort()],
      { env: { ...process.env, COPYFILE_DISABLE: "1" } },
    );
    chmodSync(artifact, 0o600);
    const hash = createHash("sha256")
      .update(readFileSync(artifact))
      .digest("hex");
    writeFileSync(
      `${artifact}.sha256`,
      `${hash}  ${artifact.split("/").at(-1)}\n`,
      { mode: 0o600 },
    );
    return { artifact, sha256: hash, files: files.length };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  console.log(JSON.stringify(packageProduction(), null, 2));
