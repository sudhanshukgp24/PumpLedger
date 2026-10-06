import { randomBytes } from "node:crypto";
import { db, createTenant, hashPassword } from "../src/lib/store";
import { emptyState } from "../src/lib/domain";
if (db.prepare("SELECT id FROM tenants LIMIT 1").get()) {
  console.log("Database already has an organization. No records changed.");
  process.exit(0);
}
const state = emptyState();
state.name = "Demo Petroleum";
state.outlet = "Baner Station";
state.outlets = [{ id: "main", name: "Baner Station" }];
state.products = [
  { id: "petrol", name: "Petrol", price: 104.21, unit: "L" },
  { id: "diesel", name: "Diesel", price: 92.15, unit: "L" },
];
state.tanks = [
  {
    id: "tank-ms",
    name: "Petrol · Tank 01",
    product: "petrol",
    capacity: 20000,
    opening: 14500,
    measured: null,
    measuredAt: null,
  },
  {
    id: "tank-hsd",
    name: "Diesel · Tank 02",
    product: "diesel",
    capacity: 30000,
    opening: 21000,
    measured: null,
    measuredAt: null,
  },
];
state.nozzles = [
  {
    id: "n1",
    name: "Island 01 · Petrol",
    product: "petrol",
    tank: "tank-ms",
    meter: 124500,
  },
  {
    id: "n2",
    name: "Island 01 · Diesel",
    product: "diesel",
    tank: "tank-hsd",
    meter: 218000,
  },
];
createTenant("demo", state);
for (const [role, name] of [
  ["owner", "Aarav Deshmukh"],
  ["supervisor", "Meera Patil"],
  ["operator", "Rohan Pawar"],
] as const) {
  const password = randomBytes(12).toString("base64url");
  const email = `${role}@demo.local`;
  db.prepare(
    "INSERT INTO users(id,tenant,name,role,email,password) VALUES(?,?,?,?,?,?)",
  ).run(role, "demo", name, role, email, hashPassword(password));
  console.log(`${role}: ${email}  password: ${password}`);
}
console.log(
  "Demo organization created. Save these local credentials; they are not stored in plaintext.",
);
