import type { ActivityWeek, RepoData, StarWeek } from "../src/core/types.js";
import { pickBusiestWeek, summariseStarsForYear, weekLabel } from "../src/core/year.js";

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
    issuesOpened: 18,
    pullsOpened: 27,
    commitWeeks: commits52.filter((w) => w.week + 604_800 > Date.UTC(2026, 0, 1) / 1000 && w.week < Date.UTC(2027, 0, 1) / 1000),
    busiestWeek: busiest,
    topContributors: [
      { login: "alice", contributions: 120 },
      { login: "bob", contributions: 64 },
      { login: "carol", contributions: 41 },
      { login: "dave", contributions: 22 },
      { login: "erin", contributions: 11 },
    ],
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
    ...summariseStarsForYear(fakeHistory(52, 40), 2026, 231_400),
    releasesCount: 9,
    issuesOpened: 1204,
    pullsOpened: 980,
    commitWeeks: commits52.filter((w) => w.week + 604_800 > Date.UTC(2026, 0, 1) / 1000 && w.week < Date.UTC(2027, 0, 1) / 1000),
    busiestWeek: busiest,
    topContributors: [
      { login: "gaearon", contributions: 210 },
      { login: "sebmarkbage", contributions: 180 },
      { login: "acdlite", contributions: 150 },
      { login: "sophiebits", contributions: 90 },
      { login: "trueadm", contributions: 70 },
    ],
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
  wrapped: { year: 2026 },
};

export const fixtureWrappedPartial: RepoData = {
  ...fixtureRepo,
  starHistory: history52.slice(-20),
  wrapped: {
    year: 2026,
    ...summariseStarsForYear(history52.slice(-20), 2026, 1284),
    releasesCount: 1,
    issuesOpened: 5,
    pullsOpened: 8,
    commitWeeks: commits52.slice(-20),
    busiestWeek: pickBusiestWeek(commits52.slice(-20), 2026),
    topContributors: [{ login: "alice", contributions: 12 }],
  },
};

// Silence unused in case tree-shaking analyzers complain in editors.
void weekLabel;
