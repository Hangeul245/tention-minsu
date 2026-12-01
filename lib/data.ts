import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Route } from "./types";

const DIR = join(process.cwd(), "data", "routes");

export function getAllRoutes(): Route[] {
  if (!existsSync(DIR)) return [];
  return readdirSync(DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(DIR, f), "utf8")) as Route)
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function getRoute(id: string): Route | null {
  const p = join(DIR, `${id}.json`);
  if (!/^[\w-]{11}$/.test(id) || !existsSync(p)) return null;
  return JSON.parse(readFileSync(p, "utf8")) as Route;
}
