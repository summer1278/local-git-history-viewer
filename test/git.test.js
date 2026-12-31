import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { listDirectory } from "../lib/directories.js";
import { getCommit, listBranches, listCommits, openRepository } from "../lib/git.js";

async function createRepository() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "git-history-test-"));
  const git = (args) => execFileSync("git", ["-C", directory, ...args]);
  git(["init", "--initial-branch=main"]);
  git(["config", "user.name", "Test Author"]);
  git(["config", "user.email", "author@example.test"]);
  await writeFile(path.join(directory, "README.md"), "first\n");
  git(["add", "."]);
  git(["commit", "-m", "Add readme"]);
  await writeFile(path.join(directory, "app.js"), "console.log('hello');\n");
  git(["add", "."]);
  git(["commit", "-m", "Add application"]);
  return directory;
}

test("reads repository branches and commit history", async (t) => {
  const directory = await createRepository();
  t.after(() => rm(directory, { recursive: true, force: true }));

  const repository = openRepository(directory);
  assert.equal(repository.branch, "main");
  assert.equal(repository.hasCommits, true);
  assert.equal(listBranches(directory)[0].name, "main");

  const commits = listCommits(directory, { branch: "main", limit: 10 });
  assert.equal(commits.length, 2);
  assert.equal(commits[0].subject, "Add application");
  assert.equal(commits[0].author, "Test Author");
});

test("returns changed files and diff for a commit", async (t) => {
  const directory = await createRepository();
  t.after(() => rm(directory, { recursive: true, force: true }));

  const [commit] = listCommits(directory);
  const detail = getCommit(directory, commit.hash);

  assert.equal(detail.changedFiles[0].path, "app.js");
  assert.equal(detail.changedFiles[0].status, "A");
  assert.match(detail.diff, /console\.log\('hello'\)/);
});

test("handles an empty repository", async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "git-history-empty-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  execFileSync("git", ["-C", directory, "init"]);

  const repository = openRepository(directory);
  assert.equal(repository.hasCommits, false);
  assert.deepEqual(listCommits(directory), []);
});

test("lists local folders and identifies a repository", async (t) => {
  const directory = await createRepository();
  const child = path.join(directory, "packages");
  const { mkdir } = await import("node:fs/promises");
  await mkdir(child);
  t.after(() => rm(directory, { recursive: true, force: true }));

  const listing = await listDirectory(directory);
  assert.equal(listing.isRepository, true);
  assert.ok(listing.directories.some((item) => item.name === "packages"));
  assert.equal(
    listing.directories.find((item) => item.name === "packages").path,
    child,
  );
});
