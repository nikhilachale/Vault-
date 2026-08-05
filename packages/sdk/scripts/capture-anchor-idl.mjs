import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const destination = process.argv[2];
if (!destination) throw new Error("Usage: ... | node scripts/capture-anchor-idl.mjs <output.json>");

let input = "";
for await (const chunk of process.stdin) input += chunk;

const values = { address: "", constants: [], events: [], errors: [], program: null, types: new Map() };
const lines = input.split(/\r?\n/);
for (let index = 0; index < lines.length; index += 1) {
  const line = lines[index];
  if (line === "--- IDL begin address ---") {
    values.address = (lines[++index] ?? "").replace(/[^a-zA-Z0-9]/g, "");
    continue;
  }
  const kind = /^--- IDL begin (const|event|errors|program) ---$/.exec(line)?.[1];
  if (!kind) continue;
  const body = [];
  const end = `--- IDL end ${kind} ---`;
  while (++index < lines.length && lines[index] !== end) body.push(lines[index]);
  const parsed = JSON.parse(body.join("\n"));
  if (kind === "const") values.constants.push(parsed);
  if (kind === "errors") values.errors = parsed;
  if (kind === "program") values.program = parsed;
  if (kind === "event") {
    values.events.push(parsed.event);
    for (const type of parsed.types) values.types.set(type.name, type);
  }
}

if (!values.program || !values.address) {
  throw new Error("Anchor IDL markers were not found in cargo test output");
}
for (const type of values.program.types) values.types.set(type.name, type);
const idl = convertModulePaths({
  ...values.program,
  address: values.address,
  constants: values.constants,
  events: values.events,
  errors: values.errors,
  types: [...values.types.values()],
});
if (idl.constants.length === 0) delete idl.constants;
for (const key of ["accounts", "constants", "events", "instructions", "types"]) {
  if (Array.isArray(idl[key])) idl[key].sort((left, right) => left.name.localeCompare(right.name));
}

const output = resolve(packageDirectory, destination);
await mkdir(dirname(output), { recursive: true });
await writeFile(output, `${JSON.stringify(idl, null, 2)}\n`);

function convertModulePaths(value) {
  const paths = new Map();
  visit(value, (candidate) => {
    const leaf = /^(?:\w+::)+(\w+)$/.exec(candidate)?.[1];
    if (!leaf) return;
    const matches = paths.get(leaf) ?? new Set();
    matches.add(candidate);
    paths.set(leaf, matches);
  });
  return transform(value, (candidate) => {
    const leaf = /^(?:\w+::)+(\w+)$/.exec(candidate)?.[1];
    return leaf && paths.get(leaf)?.size === 1 ? leaf : candidate;
  });
}

function visit(value, callback) {
  if (typeof value === "string") callback(value);
  else if (Array.isArray(value)) value.forEach((child) => visit(child, callback));
  else if (value && typeof value === "object") Object.values(value).forEach((child) => visit(child, callback));
}

function transform(value, callback) {
  if (typeof value === "string") return callback(value);
  if (Array.isArray(value)) return value.map((child) => transform(child, callback));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, transform(child, callback)]));
}
