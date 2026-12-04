// ==========================================================================
// SCRIPT DE GERAÇÃO DE VARIÁVEIS DE AMBIENTE PARA FRONTEND ESTÁTICO
// Lê o arquivo ".env" na raiz e gera "public/js/env.js" (ignorado no Git).
// Uso: npm run build:env
// ==========================================================================

const fs = require("fs");
const path = require("path");

const rootDir = path.resolve(__dirname, "..");
const envPath = path.join(rootDir, ".env");
const outputPath = path.join(rootDir, "public", "js", "env.js");

const ALLOWED_KEYS = [
  "VITE_FIREBASE_API_KEY",
  "VITE_FIREBASE_AUTH_DOMAIN",
  "VITE_FIREBASE_PROJECT_ID",
  "VITE_FIREBASE_STORAGE_BUCKET",
  "VITE_FIREBASE_MESSAGING_SENDER_ID",
  "VITE_FIREBASE_APP_ID"
];

function parseEnvFile(content) {
  const result = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) continue;

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    result[key] = value;
  }
  return result;
}

const fileVars = fs.existsSync(envPath)
  ? parseEnvFile(fs.readFileSync(envPath, "utf8"))
  : {};

if (!fs.existsSync(envPath)) {
  console.warn(
    '⚠️ Arquivo ".env" não encontrado na raiz. Usando variáveis de ambiente do processo (se definidas).'
  );
}

const finalConfig = {};
const missing = [];

for (const key of ALLOWED_KEYS) {
  const shortKey = key.replace(/^VITE_/, "");
  const value =
    process.env[key] ||
    process.env[shortKey] ||
    fileVars[key] ||
    fileVars[shortKey] ||
    "";
  finalConfig[key] = value;
  if (!value) missing.push(key);
}

const fileContent = `// Arquivo gerado automaticamente por scripts/generate-env.js — NÃO versionar no Git
window.__ENV__ = ${JSON.stringify(finalConfig, null, 2)};
`;

fs.writeFileSync(outputPath, fileContent, "utf8");
console.log(`✅ Arquivo de ambiente gerado com sucesso em: ${path.relative(rootDir, outputPath)}`);

if (missing.length > 0) {
  console.warn(
    `⚠️ Atenção: variáveis ausentes ou vazias no .env: ${missing.join(", ")}`
  );
}
