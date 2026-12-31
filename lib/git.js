import { spawnSync } from "node:child_process";
import path from "node:path";

const MAX_BUFFER = 20 * 1024 * 1024;
const COMMIT_PATTERN = /^[0-9a-f]{4,64}$/i;

export class GitError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.name = "GitError";
    this.status = status;
  }
}

function runGit(repository, args) {
  const result = spawnSync("git", ["-C", repository, ...args], {
    encoding: "utf8",
    maxBuffer: MAX_BUFFER,
    windowsHide: true,
  });

  if (result.error) {
    const message =
      result.error.code === "ENOENT"
        ? "Git is not installed or is not available on PATH."
        : result.error.message;
    throw new GitError(message);
  }

  if (result.status !== 0) {
    const message = result.stderr.trim().replace(/^fatal:\s*/i, "");
    throw new GitError(message || "Git command failed.", 400);
  }

  return result.stdout;
}

export function openRepository(repository) {
  if (!repository || typeof repository !== "string") {
    throw new GitError("A repository path is required.", 400);
  }

  const root = runGit(path.resolve(repository), [
    "rev-parse",
    "--show-toplevel",
  ]).trim();

  if (!root) {
    throw new GitError("The selected folder is not a Git repository.", 400);
  }

  const branch = runGit(root, ["branch", "--show-current"]).trim();
  const bare = runGit(root, ["rev-parse", "--is-bare-repository"]).trim() === "true";
  let head = "";
  try {
    head = runGit(root, ["rev-parse", "--verify", "HEAD"]).trim();
  } catch (error) {
    if (!(error instanceof GitError) || !/needed a single revision|not yet exist|unknown revision/i.test(error.message)) {
      throw error;
    }
  }

  return {
    path: root,
    name: path.basename(root),
    branch,
    bare,
    head,
    hasCommits: Boolean(head),
  };
}

export function listBranches(repository) {
  const { path: root } = openRepository(repository);
  const output = runGit(root, [
    "for-each-ref",
    "--sort=-committerdate",
    "--format=%(refname)%00%(refname:short)%00%(objectname)%00%(upstream:short)%00%(HEAD)",
    "refs/heads",
    "refs/remotes",
  ]);

  return output
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [ref, name, hash, upstream, current] = line.split("\0");
      return {
        ref,
        name,
        hash,
        upstream,
        current: current === "*",
        remote: ref.startsWith("refs/remotes/"),
      };
    });
}

function formatCommitLine(line) {
  const [hash, parents, author, email, authoredAt, subject, body, decorations] =
    line.replace(/^\n?\x1e?/, "").split("\0");
  return {
    hash,
    parents: parents ? parents.split(" ") : [],
    author,
    email,
    authoredAt,
    subject,
    body,
    decorations: decorations?.trim()
      ? decorations
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
      : [],
  };
}

export function listCommits(repository, options = {}) {
  const { path: root, hasCommits } = openRepository(repository);
  if (!hasCommits) return [];

  const limit = Math.min(200, Math.max(1, Number.parseInt(options.limit, 10) || 50));
  const skip = Math.max(0, Number.parseInt(options.skip, 10) || 0);
  const args = [
    "log",
    `--max-count=${limit}`,
    `--skip=${skip}`,
    "--date=iso-strict",
    "--format=%x1e%H%x00%P%x00%an%x00%ae%x00%aI%x00%s%x00%b%x00%D",
  ];

  if (options.search) {
    args.push(`--grep=${options.search}`, "-i");
  }

  if (options.branch && options.branch !== "__all__") {
    const exists = listBranches(root).some((branch) => branch.name === options.branch);
    if (!exists) {
      throw new GitError(`Branch "${options.branch}" was not found.`, 404);
    }
    const branch = listBranches(root).find((item) => item.name === options.branch);
    args.push(branch.ref);
  } else {
    args.push("--all");
  }

  return runGit(root, args)
    .split("\x1e")
    .filter((line) => line.trim() && line.includes("\0"))
    .map(formatCommitLine);
}

function parseChangedFiles(output) {
  if (!output) return [];
  const entries = output.split("\0").filter(Boolean);
  const files = [];

  for (let index = 0; index < entries.length; index += 1) {
    const statusToken = entries[index];
    const status = statusToken.charAt(0);
    let path = entries[index + 1] || "";
    let oldPath = null;
    index += 1;

    if (status === "R" || status === "C") {
      oldPath = path;
      path = entries[index + 1] || "";
      index += 1;
    }

    files.push({ status, statusCode: statusToken, path, oldPath });
  }

  return files;
}

export function getCommit(repository, hash) {
  if (!COMMIT_PATTERN.test(hash || "")) {
    throw new GitError("A valid commit hash is required.", 400);
  }

  const { path: root } = openRepository(repository);
  const metadata = runGit(root, [
    "show",
    "-s",
    "--date=iso-strict",
    "--format=%x1e%H%x00%P%x00%an%x00%ae%x00%aI%x00%s%x00%b%x00%D",
    hash,
  ]);
  const commit = formatCommitLine(metadata);
  const changedFiles = parseChangedFiles(
    runGit(root, [
      "diff-tree",
      "--root",
      "--no-commit-id",
      "--name-status",
      "--find-renames",
      "-r",
      "-z",
      hash,
    ]),
  );
  const stats = runGit(root, [
    "show",
    "--format=",
    "--shortstat",
    hash,
  ]).trim();
  const diff = runGit(root, [
    "show",
    "--format=",
    "--find-renames",
    "--no-ext-diff",
    "--unified=4",
    hash,
  ]);

  return { ...commit, changedFiles, stats, diff };
}
