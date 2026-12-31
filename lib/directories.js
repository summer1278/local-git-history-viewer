import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { GitError } from "./git.js";

export async function listDirectory(directory) {
  const resolvedPath = path.resolve(directory);

  try {
    const details = await stat(resolvedPath);
    if (!details.isDirectory()) {
      throw new GitError("The selected path is not a directory.", 400);
    }

    const entries = await readdir(resolvedPath, { withFileTypes: true });
    const directories = entries
      .filter((entry) => entry.isDirectory() && entry.name !== "$RECYCLE.BIN")
      .sort((a, b) => {
        const aHidden = a.name.startsWith(".");
        const bHidden = b.name.startsWith(".");
        return aHidden === bHidden
          ? a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
          : Number(aHidden) - Number(bHidden);
      });
    return {
      path: resolvedPath,
      parent: path.dirname(resolvedPath),
      isRoot: path.dirname(resolvedPath) === resolvedPath,
      isRepository: entries.some((entry) => entry.name === ".git"),
      directories: directories.map((entry) => ({
        name: entry.name,
        path: path.join(resolvedPath, entry.name),
      })),
    };
  } catch (error) {
    if (error instanceof GitError) throw error;
    const message =
      error.code === "ENOENT"
        ? "The selected directory does not exist."
        : error.code === "EACCES" || error.code === "EPERM"
          ? "The selected directory cannot be accessed."
          : "The selected directory could not be read.";
    throw new GitError(message, 400);
  }
}
