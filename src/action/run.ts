import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isCoverLayout, isWrappedLayout, renderCard } from "../core/render.js";
import type { Layout, RenderOptions } from "../core/types.js";
import { COVER_TOTAL_BUDGET_MS, fetchRepoData, GitHubError, STATS_RETRY_ACTION_BUDGET_MS, WRAPPED_ACTION_BUDGET_MS } from "../github.js";
import { parseOptions, parseRepo, ParamError } from "../params.js";

export interface ActionInputs {
  repos: string[];
  outputDir: string;
  token?: string;
  commit: boolean;
  commitMessage: string;
  /** Rendering options as a query string, e.g. `theme=dark&hide=issues`. */
  query: URLSearchParams;
}

/**
 * Safe SVG filename for one card.
 * Story cards: `owner__name.svg`
 * Wrapped: `owner__name__wrapped-2026.svg`
 * Wrapped OG: `owner__name__wrapped-og-2026.svg`
 */
export function fileNameForRepo(repo: string, options?: Pick<RenderOptions, "layout" | "year">, now = new Date()): string {
  const base = repo.replace("/", "__");
  const layout = options?.layout ?? "default";
  if (isWrappedLayout(layout as Layout)) {
    const year = options?.year ?? now.getUTCFullYear();
    const tag = layout === "wrapped-og" ? "wrapped-og" : "wrapped";
    return `${base}__${tag}-${year}.svg`;
  }
  if (isCoverLayout(layout as Layout)) {
    const tag = layout === "cover-og" ? "cover-og" : "cover";
    return `${base}__${tag}.svg`;
  }
  return `${base}.svg`;
}

function readInput(env: NodeJS.ProcessEnv, name: string): string {
  return (env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`] ?? "").trim();
}

/** Reads inputs the way `@actions/core` does (`INPUT_<NAME>` environment variables). */
export function readInputs(env: NodeJS.ProcessEnv): ActionInputs {
  const repos = readInput(env, "repos")
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((r) => parseRepo(r));
  if (repos.length === 0) throw new ParamError("Input “repos” is required (comma- or newline-separated owner/name list).");

  const query = new URLSearchParams(readInput(env, "options").replace(/^\?/, ""));
  for (const key of ["theme", "hide", "show", "langs_count", "layout", "title_mode", "sparkline_weeks", "contributors_count", "year"]) {
    const v = readInput(env, key);
    if (v) query.set(key, v);
  }
  return {
    repos,
    outputDir: readInput(env, "output-dir") || "cards",
    token: readInput(env, "token") || env.GITHUB_TOKEN || undefined,
    commit: (readInput(env, "commit") || "true").toLowerCase() !== "false",
    commitMessage: readInput(env, "commit-message") || "chore: update readme cards",
    query,
  };
}

export interface RunDeps {
  fetch?: typeof fetch;
  now?: () => Date;
  log?: (message: string) => void;
  /** Runs a git command in `cwd`. Injected in tests. */
  git?: (args: string[], cwd: string) => string;
}

const defaultGit = (args: string[], cwd: string) => execFileSync("git", args, { cwd, encoding: "utf8" });

/** Renders every requested repo to `<outputDir>/<owner>__<name>.svg` and optionally commits them. */
export async function run(env: NodeJS.ProcessEnv, deps: RunDeps = {}): Promise<string[]> {
  const log = deps.log ?? ((m: string) => console.log(m));
  const git = deps.git ?? defaultGit;
  const inputs = readInputs(env);
  const options = parseOptions(inputs.query);
  const workspace = resolve(env.GITHUB_WORKSPACE ?? process.cwd());
  const outDir = resolve(workspace, inputs.outputDir);
  mkdirSync(outDir, { recursive: true });

  const written: string[] = [];
  const now = deps.now?.() ?? new Date();
  const wrapped = isWrappedLayout(options.layout);
  const cover = isCoverLayout(options.layout);
  const year = options.year ?? now.getUTCFullYear();
  // One Wrapped Action run emits both README + OG SVGs (distinct filenames).
  // Cover likewise emits README + OG frames.
  const layouts: Layout[] = wrapped
    ? ["wrapped", "wrapped-og"]
    : cover
      ? ["cover", "cover-og"]
      : [options.layout];
  for (const repo of inputs.repos) {
    const data = await fetchRepoData(repo, {
      token: inputs.token,
      fetch: deps.fetch,
      sparklineWeeks: cover ? 360 : wrapped ? Math.max(options.sparklineWeeks, 52) : options.sparklineWeeks,
      contributorsCount: options.contributorsCount,
      year,
      deadlineMs: cover
        ? Date.now() + Math.max(COVER_TOTAL_BUDGET_MS, WRAPPED_ACTION_BUDGET_MS)
        : wrapped
          ? Date.now() + WRAPPED_ACTION_BUDGET_MS
          : undefined,
      statsRetryBudgetMs: wrapped ? STATS_RETRY_ACTION_BUDGET_MS : undefined,
      include: {
        history: cover || wrapped || !options.hide.has("sparkline"),
        contributors: !cover && (wrapped || !options.hide.has("contributors")),
        release: cover || (!wrapped && !options.hide.has("release")),
        languages: !cover && !wrapped && !options.hide.has("languages"),
        counts: !cover && !wrapped && (!options.hide.has("issues") || !options.hide.has("prs")),
        wrapped,
        cover,
      },
    });
    for (const layout of layouts) {
      const renderOptions = { ...options, year, layout };
      const svg = renderCard(data, renderOptions, now);
      const file = join(outDir, fileNameForRepo(repo, renderOptions, now));
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, svg + "\n");
      written.push(file);
      log(`Rendered ${repo} (${layout}) → ${file}${data.redirected ? ` (canonical ${data.fullName})` : ""}`);
    }
  }

  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `files=${written.join(",")}\n`);

  if (inputs.commit) {
    git(["add", "--", ...written], workspace);
    const dirty = git(["status", "--porcelain", "--", ...written], workspace).trim();
    if (!dirty) {
      log("Cards are already up to date — nothing to commit.");
    } else {
      git(
        [
          "-c", "user.name=github-actions[bot]",
          "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com",
          "commit", "-m", inputs.commitMessage,
        ],
        workspace,
      );
      git(["push"], workspace);
      log("Committed and pushed updated cards.");
    }
  }
  return written;
}

/** Formats an error for the GitHub Actions log. */
export function describeError(err: unknown): string {
  if (err instanceof GitHubError || err instanceof ParamError) return err.message;
  return err instanceof Error ? err.message : String(err);
}
