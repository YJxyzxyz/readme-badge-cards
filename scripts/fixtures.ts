import type { RepoData } from "../src/core/types.js";

/** A fixed “now” so that generated samples are reproducible. */
export const FIXTURE_NOW = new Date("2026-12-04T12:00:00Z");

/** Synthetic weekly gains (oldest → newest), ~26 weeks. */
function fakeHistory(weeks: number, seed = 12): { week: number; total: number }[] {
  const out: { week: number; total: number }[] = [];
  const start = 1_780_000_000;
  for (let i = 0; i < weeks; i++) {
    const wave = Math.round(seed + (i % 7) * 3 + (i > weeks - 5 ? 18 : 0));
    out.push({ week: start + i * 604_800, total: wave });
  }
  return out;
}

export const fixtureRepo: RepoData = {
  fullName: "YJxyzxyz/readme-badge-cards",
  requestedName: "YJxyzxyz/readme-badge-cards",
  redirected: false,
  description: "Open-source project story cards for GitHub READMEs — language mix, activity, and star growth in one SVG.",
  stars: 1284,
  forks: 96,
  openIssues: 7,
  openPulls: 3,
  languages: [
    { name: "TypeScript", percent: 78.4 },
    { name: "HTML", percent: 11.2 },
    { name: "CSS", percent: 6.1 },
    { name: "JavaScript", percent: 3.0 },
    { name: "Shell", percent: 1.3 },
  ],
  pushedAt: "2026-12-02T09:30:00Z",
  license: "MIT",
  latestRelease: "v0.2.0",
  contributors: [
    { login: "alice" },
    { login: "bob" },
    { login: "carol" },
    { login: "dave" },
    { login: "erin" },
  ],
  starHistory: fakeHistory(26, 14),
};

export const fixtureBigRepo: RepoData = {
  fullName: "react/react",
  requestedName: "facebook/react",
  redirected: true,
  description: "The library for web and native user interfaces.",
  stars: 231_400,
  forks: 47_300,
  openIssues: 909,
  openPulls: 808,
  languages: [
    { name: "JavaScript", percent: 69.5 },
    { name: "TypeScript", percent: 16.3 },
    { name: "HTML", percent: 5.2 },
    { name: "CSS", percent: 4.6 },
    { name: "C++", percent: 2.1 },
    { name: "Other", percent: 2.3 },
  ],
  pushedAt: "2026-12-04T10:00:00Z",
  license: "MIT",
  latestRelease: "v19.2.0",
  contributors: [
    { login: "gaearon" },
    { login: "sebmarkbage" },
    { login: "acdlite" },
    { login: "sophiebits" },
    { login: "trueadm" },
  ],
  starHistory: fakeHistory(26, 40),
};

export const fixtureQuietRepo: RepoData = {
  fullName: "octocat/Hello-World",
  requestedName: "octocat/Hello-World",
  redirected: false,
  description: null,
  stars: 2890,
  forks: 3120,
  openIssues: 412,
  openPulls: 0,
  languages: [],
  pushedAt: "2024-03-01T00:00:00Z",
  license: null,
  latestRelease: null,
  contributors: [],
  starHistory: [],
};
