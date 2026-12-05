import type { ActivityWeek, RepoData, StarWeek } from "../src/core/types.js";
import { pickBusiestWeek, summariseStarsForYear, sundayOf } from "../src/core/year.js";

/** A fixed “now” so that generated samples are reproducible. */
export const FIXTURE_NOW = new Date("2026-12-04T12:00:00Z");

/** Last Sunday on or before FIXTURE_NOW (2026-11-29). */
const END_SUNDAY = 1_795_910_400;

/** Synthetic weekly gains (oldest → newest). */
function fakeHistory(weeks: number, seed = 12, endSundayUnix = END_SUNDAY): StarWeek[] {
  const out: StarWeek[] = [];
  const start = endSundayUnix - (weeks - 1) * 604_800;
  for (let i = 0; i < weeks; i++) {
    const wave = Math.round(seed + (i % 7) * 3 + (i > weeks - 5 ? 18 : 0));
    out.push({ week: start + i * 604_800, total: wave });
  }
  return out;
}

function fakeCommits(weeks: number, endSundayUnix = END_SUNDAY): ActivityWeek[] {
  const out: ActivityWeek[] = [];
  const start = endSundayUnix - (weeks - 1) * 604_800;
  for (let i = 0; i < weeks; i++) {
    const total = Math.max(0, Math.round(4 + (i % 9) * 3 + (i === 30 ? 40 : 0) + (i % 5 === 0 ? 8 : 0)));
    out.push({ week: start + i * 604_800, total });
  }
  return out;
}

const history26 = fakeHistory(26, 14);
const history52 = fakeHistory(52, 10);
const commits52 = fakeCommits(52);
const starSummary2026 = summariseStarsForYear(history52, 2026, 1284);
const busiest = pickBusiestWeek(commits52, 2026);
const commitWeeks2026 = commits52.filter((w) => new Date(w.week * 1000).getUTCFullYear() === 2026);
const releaseWeeks = [
  sundayOf(Date.UTC(2026, 2, 15) / 1000),
  sundayOf(Date.UTC(2026, 6, 1) / 1000),
  sundayOf(Date.UTC(2026, 9, 20) / 1000),
].filter((w) => new Date(w * 1000).getUTCFullYear() === 2026);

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
  starHistory: history26,
  wrapped: {
    year: 2026,
    ...starSummary2026,
    releasesCount: 4,
    firstReleaseThisYear: false,
    releaseWeeks,
    issuesOpened: 18,
    pullsOpened: 27,
    commitWeeks: commitWeeks2026,
    busiestWeek: busiest,
    newcomersCount: 8,
    returningCount: 5,
    newcomersPercent: 62,
    contributorSplitReliable: true,
    starMilestone: 1000,
  },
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
  wrapped: {
    year: 2026,
    starsGained: 18_400,
    starsGainedComplete: true,
    starsAtYearStart: 50_000, // force ≥2× for headline demo on samples? 231400/50000 ≈ 4.6×
    releasesCount: 9,
    firstReleaseThisYear: false,
    releaseWeeks,
    issuesOpened: 1204,
    pullsOpened: 980,
    commitWeeks: commitWeeks2026,
    busiestWeek: busiest,
    newcomersCount: 120,
    returningCount: 340,
    newcomersPercent: 26,
    contributorSplitReliable: true,
    starMilestone: 100_000,
  },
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
  wrapped: {
    year: 2026,
    starsGained: 12,
    starsGainedComplete: true,
    starsAtYearStart: 2878,
    releasesCount: 0,
    issuesOpened: 1,
    pullsOpened: 0,
    commitWeeks: fakeCommits(8).map((w) => ({ ...w, total: 1 })),
    newcomersCount: 0,
    returningCount: 1,
    newcomersPercent: 0,
    contributorSplitReliable: true,
  },
};

export const fixtureWrappedPartial: RepoData = {
  ...fixtureRepo,
  starHistory: history52.slice(-20),
  wrapped: {
    year: 2026,
    ...summariseStarsForYear(history52.slice(-20), 2026, 1284),
    releasesCount: 1,
    firstReleaseThisYear: true,
    releaseWeeks: releaseWeeks.slice(0, 1),
    issuesOpened: 5,
    pullsOpened: 8,
    commitWeeks: commitWeeks2026.slice(-20),
    busiestWeek: pickBusiestWeek(commitWeeks2026.slice(-20), 2026),
    newcomersCount: 3,
    returningCount: 1,
    newcomersPercent: 75,
    contributorSplitReliable: true,
  },
};
