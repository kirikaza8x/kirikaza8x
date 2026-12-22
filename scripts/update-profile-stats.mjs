#!/usr/bin/env node
/**
 * Aggregate GitHub repository and Actions activity for the profile README.
 * Private repository names are never written to the README.
 */
const owner = process.env.PROFILE_OWNER || "kirikaza8x";
const repository = process.env.GITHUB_REPOSITORY || `${owner}/kirikaza8x`;
const token = process.env.PROFILE_STATS_TOKEN || process.env.GITHUB_TOKEN;
const hasAccountToken = Boolean(process.env.PROFILE_STATS_TOKEN);
const api = "https://api.github.com";
const headers = {
  Accept: "application/vnd.github+json",
  Authorization: `Bearer ${token}`,
  "X-GitHub-Api-Version": "2022-11-28",
};

async function get(path) {
  const response = await fetch(`${api}${path}`, { headers });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`GitHub API ${response.status} for ${path}: ${detail.slice(0, 300)}`);
  }
  return response.json();
}

async function listOwnedRepositories() {
  if (!hasAccountToken) {
    // The built-in Actions token is repository-scoped, not an account-wide token.
    return [await get(`/repos/${repository}`)];
  }

  const all = [];
  for (let page = 1; page <= 20; page += 1) {
    const batch = await get(
      `/user/repos?visibility=all&affiliation=owner&sort=updated&per_page=100&page=${page}`
    );
    all.push(...batch.filter((repo) => repo.owner?.login?.toLowerCase() === owner.toLowerCase()));
    if (batch.length < 100) break;
  }
  return all;
}

async function getRecentWorkflowRuns(repo) {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  let page = 1;
  let total = 0;
  let successful = 0;
  let failed = 0;
  let cancelled = 0;

  // Bound requests per repository while covering the most recent month.
  while (page <= 10) {
    const result = await get(
      `/repos/${encodeURIComponent(repo.owner.login)}/${encodeURIComponent(repo.name)}/actions/runs?created=${encodeURIComponent(since.slice(0, 10) + "..*")}&per_page=100&page=${page}`
    );
    const runs = result.workflow_runs || [];
    total += runs.length;
    for (const run of runs) {
      if (run.conclusion === "success") successful += 1;
      else if (run.conclusion === "failure" || run.conclusion === "timed_out" || run.conclusion === "action_required") failed += 1;
      else if (run.conclusion === "cancelled") cancelled += 1;
    }
    if (runs.length < 100 || total >= (result.total_count || 0)) break;
    page += 1;
  }
  return { total, successful, failed, cancelled };
}

const repos = await listOwnedRepositories();
const totals = {
  repositories: repos.length,
  publicRepositories: repos.filter((repo) => !repo.private).length,
  privateRepositories: repos.filter((repo) => repo.private).length,
  stars: repos.reduce((sum, repo) => sum + (repo.stargazers_count || 0), 0),
  forks: repos.reduce((sum, repo) => sum + (repo.forks_count || 0), 0),
  workflowRuns: 0,
  successfulRuns: 0,
  failedRuns: 0,
  cancelledRuns: 0,
};

const concurrency = 5;
for (let start = 0; start < repos.length; start += concurrency) {
  const batch = await Promise.all(repos.slice(start, start + concurrency).map(getRecentWorkflowRuns));
  for (const stats of batch) {
    totals.workflowRuns += stats.total;
    totals.successfulRuns += stats.successful;
    totals.failedRuns += stats.failed;
    totals.cancelledRuns += stats.cancelled;
  }
}

const scope = hasAccountToken
  ? "Public + authorized private repositories"
  : "Current repository only (add PROFILE_STATS_TOKEN for account-wide stats)";
const generatedAt = new Date().toISOString().replace("T", " ").replace(/:\d{2}\.\d{3}Z$/, " UTC");

const markdown = [
  `> **Coverage:** ${scope} · **Window:** last 30 days · **Updated:** ${generatedAt}`,
  "",
  "| GitHub activity | Total |",
  "|:--|--:|",
  `| Repositories tracked | ${totals.repositories} (${totals.publicRepositories} public / ${totals.privateRepositories} private) |`,
  `| Stars received | ${totals.stars} |`,
  `| Forks received | ${totals.forks} |`,
  `| GitHub Actions runs | ${totals.workflowRuns} |`,
  `| Successful runs | ${totals.successfulRuns} |`,
  `| Failed runs | ${totals.failedRuns} |`,
  `| Cancelled runs | ${totals.cancelledRuns} |`,
  "",
  "<sub>Aggregated totals only. Repository names and private project details are intentionally excluded.</sub>",
].join("\n");

const readmePath = "README.md";
const readme = await (await import("node:fs/promises")).readFile(readmePath, "utf8");
const startMarker = "<!-- PROFILE_STATS:START -->";
const endMarker = "<!-- PROFILE_STATS:END -->";
const start = readme.indexOf(startMarker);
const end = readme.indexOf(endMarker);
if (start < 0 || end < 0 || end < start) {
  throw new Error("README.md is missing the PROFILE_STATS markers; refusing to rewrite it.");
}
const updated = readme.slice(0, start + startMarker.length) + "\n" + markdown + "\n" + readme.slice(end);
await (await import("node:fs/promises")).writeFile(readmePath, updated, "utf8");
console.log(JSON.stringify({ scope, repositories: totals.repositories, workflowRuns: totals.workflowRuns }));
