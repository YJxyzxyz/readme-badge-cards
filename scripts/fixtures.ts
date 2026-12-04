import type { RepoData } from "../src/core/types.js";

/** A fixed “now” so that generated samples are reproducible. */
export const FIXTURE_NOW = new Date("2026-12-04T12:00:00Z");

export const fixtureRepo: RepoData = {
  fullName: "YJxyzxyz/readme-badge-cards",
  description: "Beautiful, themeable SVG repo cards for your GitHub README — as a hosted API or a GitHub Action.",
  stars: 1284,
  forks: 96,
  openIssues: 7,
  languages: [
    { name: "TypeScript", percent: 78.4 },
    { name: "HTML", percent: 11.2 },
    { name: "CSS", percent: 6.1 },
    { name: "JavaScript", percent: 3.0 },
    { name: "Shell", percent: 1.3 },
  ],
  pushedAt: "2026-12-02T09:30:00Z",
};

export const fixtureBigRepo: RepoData = {
  fullName: "facebook/react",
  description: "The library for web and native user interfaces.",
  stars: 231_400,
  forks: 47_300,
  openIssues: 1020,
  languages: [
    { name: "JavaScript", percent: 69.5 },
    { name: "TypeScript", percent: 16.3 },
    { name: "HTML", percent: 5.2 },
    { name: "CSS", percent: 4.6 },
    { name: "C++", percent: 2.1 },
    { name: "Other", percent: 2.3 },
  ],
  pushedAt: "2026-12-04T10:00:00Z",
};

export const fixtureQuietRepo: RepoData = {
  fullName: "octocat/Hello-World",
  description: null,
  stars: 2890,
  forks: 3120,
  openIssues: 412,
  languages: [],
  pushedAt: "2024-03-01T00:00:00Z",
};
