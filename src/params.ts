import { ALL_SECTIONS, DEFAULT_RENDER_OPTIONS } from "./core/types.js";
import type { RenderOptions, Section } from "./core/types.js";
import { normalizeHex } from "./core/themes.js";

export class ParamError extends Error {
  override name = "ParamError";
}

export const REPO_PATTERN = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;

export interface CardRequest {
  repo: string;
  options: RenderOptions;
  /** Cache lifetime requested by the client, in seconds (already clamped). */
  cacheSeconds: number;
}

export const MIN_CACHE_SECONDS = 1800;
export const DEFAULT_CACHE_SECONDS = 14_400;
export const MAX_CACHE_SECONDS = 172_800;

type Query = URLSearchParams | Record<string, string | string[] | undefined>;

function getter(query: Query): (key: string) => string | undefined {
  if (query instanceof URLSearchParams) return (key) => query.get(key) ?? undefined;
  return (key) => {
    const v = query[key];
    return Array.isArray(v) ? v[0] : v;
  };
}

const truthy = (v: string | undefined) => v !== undefined && ["1", "true", "yes", ""].includes(v.toLowerCase());

/** Validates an `owner/name` string. Throws `ParamError` when it is malformed. */
export function parseRepo(input: string | undefined): string {
  const repo = (input ?? "").trim();
  if (!repo) throw new ParamError("Missing required parameter “repo”. Use ?repo=owner/name.");
  if (!REPO_PATTERN.test(repo)) throw new ParamError(`“${repo.slice(0, 60)}” is not a valid repository. Use the form owner/name.`);
  return repo;
}

/**
 * Parses the options shared by the hosted API and the GitHub Action:
 * `theme`, `hide`, `langs_count`, `hide_border`, `radius`, `bg_color`, `title_color`,
 * `text_color`, `muted_color`, `icon_color`, `border_color`.
 */
export function parseOptions(query: Query): RenderOptions {
  const get = getter(query);
  const hide = new Set<Section>();
  for (const raw of (get("hide") ?? "").split(",")) {
    const name = raw.trim().toLowerCase();
    if (!name) continue;
    if (!(ALL_SECTIONS as readonly string[]).includes(name)) {
      throw new ParamError(`Unknown value “${name.slice(0, 30)}” in hide. Allowed: ${ALL_SECTIONS.join(", ")}.`);
    }
    hide.add(name as Section);
  }

  const num = (key: string, fallback: number, min: number, max: number) => {
    const raw = get(key);
    if (raw === undefined || raw === "") return fallback;
    const n = Number(raw);
    if (!Number.isFinite(n)) throw new ParamError(`“${key}” must be a number.`);
    return Math.min(max, Math.max(min, Math.round(n)));
  };

  const color = (key: string) => {
    const raw = get(key);
    if (raw === undefined || raw === "") return undefined;
    const hex = normalizeHex(raw);
    if (!hex) throw new ParamError(`“${key}” must be a hex colour such as 0969da (without #).`);
    return hex;
  };

  const colors: RenderOptions["colors"] = {};
  const assign = (target: keyof RenderOptions["colors"], key: string) => {
    const c = color(key);
    if (c) colors[target] = c;
  };
  assign("background", "bg_color");
  assign("title", "title_color");
  assign("text", "text_color");
  assign("muted", "muted_color");
  assign("icon", "icon_color");
  assign("border", "border_color");

  return {
    theme: (get("theme") ?? DEFAULT_RENDER_OPTIONS.theme).toLowerCase().slice(0, 30),
    hide,
    langsCount: num("langs_count", DEFAULT_RENDER_OPTIONS.langsCount, 1, 6),
    hideBorder: truthy(get("hide_border")),
    radius: num("radius", DEFAULT_RENDER_OPTIONS.radius, 0, 40),
    colors,
  };
}

/** Parses a full hosted-API request (`repo` + options + `cache_seconds`). */
export function parseCardRequest(query: Query): CardRequest {
  const get = getter(query);
  return {
    repo: parseRepo(get("repo")),
    options: parseOptions(query),
    cacheSeconds: Math.min(
      MAX_CACHE_SECONDS,
      Math.max(MIN_CACHE_SECONDS, Math.round(Number(get("cache_seconds")) || DEFAULT_CACHE_SECONDS)),
    ),
  };
}
