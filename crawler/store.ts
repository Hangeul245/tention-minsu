import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Route } from "../lib/types";

export const ROUTES_DIR = join(process.cwd(), "data", "routes");

export function routeExists(id: string): boolean {
  return existsSync(join(ROUTES_DIR, `${id}.json`));
}

export function readRoute(id: string): Route | null {
  const p = join(ROUTES_DIR, `${id}.json`);
  return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as Route) : null;
}

export function writeRoute(route: Route) {
  mkdirSync(ROUTES_DIR, { recursive: true });
  writeFileSync(join(ROUTES_DIR, `${route.id}.json`), JSON.stringify(route, null, 2) + "\n", "utf8");
}

export function listRouteIds(): string[] {
  if (!existsSync(ROUTES_DIR)) return [];
  return readdirSync(ROUTES_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(/\.json$/, ""));
}

/** 처리했지만 루트가 없는 영상(쇼츠, 공지 등)을 기록해서 다시 처리하지 않도록 */
const SKIPPED = join(process.cwd(), "data", "skipped.json");

export function readSkipped(): Record<string, string> {
  return existsSync(SKIPPED) ? JSON.parse(readFileSync(SKIPPED, "utf8")) : {};
}

export function markSkipped(id: string, reason: string) {
  const all = readSkipped();
  all[id] = reason;
  writeFileSync(SKIPPED, JSON.stringify(all, null, 2) + "\n", "utf8");
}
