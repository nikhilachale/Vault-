import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = process.argv[2];
if (!source) throw new Error("Usage: node scripts/generate-client.mjs <vault-idl.json>");

const idl = JSON.parse(await readFile(resolve(packageDirectory, source), "utf8"));
const camelIdl = camelCaseIdl(idl);
const idlDirectory = resolve(packageDirectory, "idl");
const generatedDirectory = resolve(packageDirectory, "src/generated");
await mkdir(idlDirectory, { recursive: true });
await mkdir(generatedDirectory, { recursive: true });

await writeFile(resolve(idlDirectory, "vault.json"), `${JSON.stringify(idl, null, 2)}\n`);
await writeFile(
  resolve(generatedDirectory, "idl.ts"),
  `// Generated from programs/vault/src/lib.rs by Anchor. Do not edit.\n` +
    `export const VAULT_IDL = ${JSON.stringify(camelIdl, null, 2)} as const;\n`,
);
await writeFile(
  resolve(generatedDirectory, "vault.ts"),
  `/** Generated Anchor type for the Vault program. Do not edit. */\n` +
    `export type Vault = ${JSON.stringify(camelIdl, null, 2)};\n`,
);

function camelCaseIdl(value) {
  if (Array.isArray(value)) return value.map(camelCaseIdl);
  if (!value || typeof value !== "object") {
    if (typeof value !== "string" || isPublicKey(value) || !/^\w+$/.test(value)) return value;
    return lowerCamel(value);
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [lowerCamel(key), camelCaseIdl(child)]),
  );
}

function lowerCamel(value) {
  const camel = value.replace(/_([a-z0-9])/g, (_, character) => character.toUpperCase());
  return camel.slice(0, 1).toLowerCase() + camel.slice(1);
}

function isPublicKey(value) {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
}
