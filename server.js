import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listDirectory } from "./lib/directories.js";
import {
  getCommit,
  GitError,
  listBranches,
  listCommits,
  openRepository,
} from "./lib/git.js";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const publicDirectory = path.join(currentDirectory, "public");
const port = Number.parseInt(process.env.PORT, 10) || 4173;

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function sendJson(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
}

function getQuery(url) {
  return {
    path: url.searchParams.get("path") || process.cwd(),
    hash: url.searchParams.get("hash") || "",
    branch: url.searchParams.get("branch") || "__all__",
    limit: url.searchParams.get("limit") || 50,
    skip: url.searchParams.get("skip") || 0,
    search: url.searchParams.get("search") || "",
  };
}

async function handleApi(request, response, url) {
  if (request.method !== "GET") {
    sendJson(response, 405, { error: "Method not allowed." });
    return;
  }

  const query = getQuery(url);

  if (url.pathname === "/api/repository") {
    const repository = openRepository(query.path);
    sendJson(response, 200, {
      ...repository,
      branches: listBranches(repository.path),
    });
    return;
  }

  if (url.pathname === "/api/directory") {
    sendJson(response, 200, { directory: await listDirectory(query.path) });
    return;
  }

  if (url.pathname === "/api/commits") {
    sendJson(response, 200, { commits: listCommits(query.path, query) });
    return;
  }

  if (url.pathname === "/api/commit") {
    sendJson(response, 200, { commit: getCommit(query.path, query.hash) });
    return;
  }

  sendJson(response, 404, { error: "API route not found." });
}

async function serveStatic(response, pathname) {
  const requestedPath = pathname === "/" ? "index.html" : pathname.slice(1);
  const filePath = path.resolve(publicDirectory, requestedPath);

  if (
    filePath !== publicDirectory &&
    !filePath.startsWith(`${publicDirectory}${path.sep}`)
  ) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  try {
    const file = await stat(filePath);
    if (!file.isFile()) throw new Error("Not a file");
    response.writeHead(200, {
      "Content-Type": contentTypes[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    createReadStream(filePath).pipe(response);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
  }
}

export function createServer() {
  return http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
      if (url.pathname.startsWith("/api/")) {
        await handleApi(request, response, url);
      } else {
        await serveStatic(response, url.pathname);
      }
    } catch (error) {
      const status = error instanceof GitError ? error.status : 500;
      if (!(error instanceof GitError)) {
        console.error(error);
      }
      sendJson(response, status, {
        error: status === 500 ? "The local Git request failed." : error.message,
      });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createServer().listen(port, "127.0.0.1", () => {
    console.log(`Local Git History Viewer: http://127.0.0.1:${port}`);
  });
}
