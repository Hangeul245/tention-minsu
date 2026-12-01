import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/** .env / .env.local 을 읽어서 process.env 에 채워 넣는다 (이미 있는 값은 덮어쓰지 않음) */
function loadEnvFile(file: string) {
  const path = resolve(process.cwd(), file);
  if (!existsSync(path)) return;
  for (const raw of readFileSync(path, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined || process.env[key] === "") process.env[key] = value;
  }
}

loadEnvFile(".env.local");
loadEnvFile(".env");

export function env(name: string, required = true): string {
  const v = process.env[name]?.trim() ?? "";
  if (!v && required) {
    console.error(`\n[설정 필요] .env 파일에 ${name} 값이 비어 있어요. .env.example 을 참고하세요.\n`);
    process.exit(1);
  }
  return v;
}
