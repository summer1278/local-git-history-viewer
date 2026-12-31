const state = {
  repository: "",
  branch: "__all__",
  commits: [],
  selectedHash: "",
  skip: 0,
  search: "",
  loading: false,
  hasMore: false,
  searchTimer: null,
  folder: null,
};

const elements = {
  repositoryForm: document.querySelector("#repository-form"),
  repositoryPath: document.querySelector("#repository-path"),
  repositoryName: document.querySelector("#repository-name"),
  repositoryBranch: document.querySelector("#repository-branch"),
  branchCount: document.querySelector("#branch-count"),
  branchList: document.querySelector("#branch-list"),
  historyTitle: document.querySelector("#history-title"),
  search: document.querySelector("#search-input"),
  commitList: document.querySelector("#commit-list"),
  loadMore: document.querySelector("#load-more"),
  detailEmpty: document.querySelector("#detail-empty"),
  commitDetail: document.querySelector("#commit-detail"),
  toast: document.querySelector("#toast"),
  browseRepository: document.querySelector("#browse-repository"),
  clearProject: document.querySelector("#clear-project"),
  dropFolder: document.querySelector("#drop-folder"),
  folderDialog: document.querySelector("#folder-dialog"),
  closeFolderDialog: document.querySelector("#close-folder-dialog"),
  folderLocationForm: document.querySelector("#folder-location-form"),
  folderLocation: document.querySelector("#folder-location"),
  folderUp: document.querySelector("#folder-up"),
  folderList: document.querySelector("#folder-list"),
  folderStatus: document.querySelector("#folder-status"),
  openFolder: document.querySelector("#open-folder"),
};

function showError(error) {
  elements.toast.textContent = error.message || String(error);
  elements.toast.hidden = false;
  window.clearTimeout(showError.timer);
  showError.timer = window.setTimeout(() => {
    elements.toast.hidden = true;
  }, 5000);
}

async function request(url) {
  const response = await fetch(url);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Request failed.");
  return body;
}

function apiUrl(route, extra = {}) {
  const params = new URLSearchParams({ path: state.repository, ...extra });
  return `/api/${route}?${params}`;
}

function formatDate(date, includeTime = false) {
  const value = new Date(date);
  if (Number.isNaN(value.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    ...(includeTime ? { hour: "numeric", minute: "2-digit" } : {}),
  }).format(value);
}

function initials(name) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function textElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function renderBranches(branches) {
  elements.branchList.replaceChildren();
  const all = { name: "__all__", displayName: "All branches", current: false };
  const options = [
    all,
    ...branches.map((branch) => ({ ...branch, displayName: branch.name })),
  ];
  elements.branchCount.textContent = String(branches.length);

  for (const branch of options) {
    const button = textElement("button", "branch-item");
    button.type = "button";
    button.classList.toggle("active", branch.name === state.branch);
    button.append(
      textElement("span", "branch-symbol", branch.name === "__all__" ? "◈" : "⑂"),
      textElement("span", "branch-name", branch.displayName),
    );
    button.title = branch.displayName;
    button.addEventListener("click", () => selectBranch(branch.name));
    elements.branchList.append(button);
  }
}

function renderCommits() {
  elements.commitList.replaceChildren();

  if (!state.commits.length) {
    elements.commitList.append(
      textElement(
        "p",
        "empty-message",
        state.search ? "No commits match your search." : "This history does not contain any commits yet.",
      ),
    );
    elements.loadMore.hidden = true;
    return;
  }

  for (const commit of state.commits) {
    const button = textElement("button", "commit");
    button.type = "button";
    button.classList.toggle("active", commit.hash === state.selectedHash);
    button.addEventListener("click", () => selectCommit(commit.hash));

    const content = document.createElement("div");
    content.append(textElement("p", "commit-subject", commit.subject || "(No subject)"));
    const meta = textElement("p", "commit-meta");
    meta.append(
      textElement("span", "commit-hash", commit.hash.slice(0, 7)),
      textElement("span", "commit-author", commit.author),
      textElement("span", "commit-date", formatDate(commit.authoredAt)),
    );
    content.append(meta);
    button.append(textElement("span", "commit-node"), content);
    elements.commitList.append(button);
  }

  elements.loadMore.hidden = !state.hasMore || state.loading;
}

async function loadRepository(pathOverride) {
  const requestedPath = (pathOverride || elements.repositoryPath.value).trim();
  if (!requestedPath) throw new Error("Enter a repository path.");
  elements.commitList.replaceChildren(textElement("div", "spinner", "Reading repository…"));

  const repository = await request(
    `/api/repository?${new URLSearchParams({ path: requestedPath })}`,
  );
  state.repository = repository.path;
  state.branch = "__all__";
  state.search = "";
  state.skip = 0;
  state.selectedHash = "";
  elements.repositoryPath.value = repository.path;
  elements.repositoryName.textContent = repository.name;
  elements.repositoryName.title = repository.path;
  elements.repositoryBranch.textContent = repository.branch || (repository.hasCommits ? "detached HEAD" : "No commits");
  elements.search.value = "";
  elements.detailEmpty.hidden = false;
  elements.commitDetail.hidden = true;
  renderBranches(repository.branches);
  await loadCommits();
  localStorage.setItem("git-history-path", repository.path);
}

function clearProject() {
  state.repository = "";
  state.branch = "__all__";
  state.commits = [];
  state.selectedHash = "";
  state.skip = 0;
  state.search = "";
  state.hasMore = false;
  state.folder = null;
  elements.repositoryPath.value = "";
  elements.repositoryName.textContent = "No project open";
  elements.repositoryName.removeAttribute("title");
  elements.repositoryBranch.textContent = "Browse or drop a Git repository";
  elements.search.value = "";
  elements.historyTitle.textContent = "All branches";
  elements.branchCount.textContent = "0";
  elements.branchList.replaceChildren();
  elements.commitList.replaceChildren(
    textElement("p", "empty-message", "Open a local Git repository to view its history."),
  );
  elements.loadMore.hidden = true;
  elements.commitDetail.replaceChildren();
  elements.commitDetail.hidden = true;
  elements.detailEmpty.hidden = false;
  elements.folderDialog.close();
  localStorage.setItem("git-history-path", "");
  elements.repositoryPath.focus();
}

function renderDirectory(directory) {
  state.folder = directory;
  elements.folderLocation.value = directory.path;
  elements.folderUp.disabled = directory.isRoot;
  elements.openFolder.disabled = !directory.isRepository;
  elements.folderStatus.textContent = directory.isRepository
    ? "Git repository detected"
    : "Navigate to a folder containing a .git directory.";
  elements.folderList.replaceChildren();

  const visibleDirectories = directory.directories.filter(
    (item) => item.name !== ".git",
  );
  for (const item of visibleDirectories) {
    const button = textElement("button", "folder-item");
    button.type = "button";
    button.append(
      textElement("span", "folder-item-icon", "▰"),
      textElement("span", "folder-item-name", item.name),
      textElement("span", "folder-item-arrow", "›"),
    );
    button.title = item.path;
    button.addEventListener("click", () => loadDirectory(item.path));
    elements.folderList.append(button);
  }

  if (!visibleDirectories.length) {
    elements.folderList.append(
      textElement("p", "folder-empty", "This folder has no subfolders."),
    );
  }
}

async function loadDirectory(folderPath) {
  elements.folderList.replaceChildren(
    textElement("div", "spinner", "Reading folders…"),
  );
  try {
    const body = await request(
      `/api/directory?${new URLSearchParams({ path: folderPath })}`,
    );
    renderDirectory(body.directory);
  } catch (error) {
    showError(error);
    if (state.folder) renderDirectory(state.folder);
  }
}

async function chooseDroppedFolder(event) {
  event.preventDefault();
  elements.dropFolder.classList.remove("dragging");
  const files = Array.from(event.dataTransfer?.files || []);
  const rawPaths = files
    .map((file) => file.path)
    .filter(Boolean);
  const textPath = (event.dataTransfer?.getData("text/plain") || "").trim();

  if (textPath.startsWith("file://")) {
    const filePath = decodeURIComponent(new URL(textPath).pathname);
    rawPaths.push(filePath.replace(/^\/([A-Za-z]:)/, "$1"));
  } else if (/^(?:[A-Za-z]:[\\/]|\/)/.test(textPath)) {
    rawPaths.push(textPath.replace(/^"(.*)"$/, "$1"));
  }

  if (!rawPaths.length) {
    showError(
      new Error(
        "This browser hid the dropped folder's path. Use Browse folders or paste its path.",
      ),
    );
    elements.browseRepository.click();
    return;
  }

  elements.repositoryPath.value = rawPaths[0];
  try {
    await loadRepository(rawPaths[0]);
  } catch (error) {
    showError(error);
  }
}

async function loadCommits(append = false) {
  if (state.loading) return;
  state.loading = true;
  elements.loadMore.disabled = true;
  try {
    const body = await request(
      apiUrl("commits", {
        branch: state.branch,
        limit: 50,
        skip: append ? state.skip : 0,
        search: state.search,
      }),
    );
    state.commits = append ? [...state.commits, ...body.commits] : body.commits;
    state.skip = state.commits.length;
    state.hasMore = body.commits.length === 50;
    elements.historyTitle.textContent =
      state.branch === "__all__" ? "All branches" : state.branch;
    renderCommits();
  } finally {
    state.loading = false;
    elements.loadMore.disabled = false;
  }
}

async function selectBranch(branch) {
  state.branch = branch;
  state.skip = 0;
  state.selectedHash = "";
  elements.detailEmpty.hidden = false;
  elements.commitDetail.hidden = true;
  document.querySelectorAll(".branch-item").forEach((item) => {
    item.classList.toggle("active", item.querySelector(".branch-name")?.textContent ===
      (branch === "__all__" ? "All branches" : branch));
  });
  await loadCommits();
}

function diffClass(line) {
  if (line.startsWith("diff --git") || line.startsWith("new file") || line.startsWith("deleted file")) {
    return "file";
  }
  if (line.startsWith("@@")) return "hunk";
  if (line.startsWith("+") && !line.startsWith("+++")) return "add";
  if (line.startsWith("-") && !line.startsWith("---")) return "remove";
  return "";
}

function renderDiff(diff) {
  const wrapper = textElement("pre", "diff-wrap");
  const lines = diff ? diff.split("\n") : ["No textual diff for this commit."];
  lines.forEach((text, index) => {
    const line = textElement("div", `diff-line ${diffClass(text)}`);
    line.append(
      textElement("span", "line-number", String(index + 1)),
      textElement("code", "", text || " "),
    );
    wrapper.append(line);
  });
  return wrapper;
}

function renderDetail(commit) {
  elements.commitDetail.replaceChildren();
  const header = textElement("header", "detail-header");
  const top = textElement("div", "detail-header-top");
  const refs = document.createElement("div");
  refs.append(textElement("span", "hash-chip", commit.hash.slice(0, 10)));
  commit.decorations.slice(0, 3).forEach((decoration) => {
    refs.append(textElement("span", "decoration", decoration));
  });
  const copy = textElement("button", "copy-button", "Copy hash");
  copy.type = "button";
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(commit.hash);
      copy.textContent = "Copied";
    } catch {
      showError(new Error("Could not copy the commit hash."));
    }
  });
  top.append(refs, copy);
  const meta = textElement("div", "detail-meta");
  const author = textElement("span", "avatar", initials(commit.author));
  author.title = commit.email;
  meta.append(
    author,
    textElement("span", "", `${commit.author} · ${formatDate(commit.authoredAt, true)}`),
  );
  header.append(
    top,
    textElement("h2", "", commit.subject || "(No subject)"),
    meta,
  );
  if (commit.body) header.append(textElement("p", "commit-body", commit.body));

  const fileBar = textElement("div", "file-bar");
  const count = commit.changedFiles.length;
  fileBar.append(
    textElement("strong", "", `${count} file${count === 1 ? "" : "s"} changed`),
    textElement("span", "stats", commit.stats),
  );

  const fileList = textElement("div", "file-list");
  for (const file of commit.changedFiles) {
    const row = textElement("div", "file-row");
    row.title = file.oldPath ? `${file.oldPath} → ${file.path}` : file.path;
    row.append(
      textElement("span", `status status-${file.status}`, file.status),
      textElement(
        "span",
        "file-path",
        file.oldPath ? `${file.oldPath} → ${file.path}` : file.path,
      ),
    );
    fileList.append(row);
  }

  elements.commitDetail.append(header, fileBar, fileList, renderDiff(commit.diff));
  elements.commitDetail.hidden = false;
  elements.detailEmpty.hidden = true;
}

async function selectCommit(hash) {
  state.selectedHash = hash;
  renderCommits();
  elements.commitDetail.replaceChildren(textElement("div", "spinner", "Loading commit…"));
  elements.commitDetail.hidden = false;
  elements.detailEmpty.hidden = true;
  try {
    const body = await request(apiUrl("commit", { hash }));
    if (state.selectedHash === hash) renderDetail(body.commit);
  } catch (error) {
    elements.commitDetail.hidden = true;
    elements.detailEmpty.hidden = false;
    throw error;
  }
}

elements.repositoryForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await loadRepository();
  } catch (error) {
    showError(error);
  }
});

elements.search.addEventListener("input", () => {
  window.clearTimeout(state.searchTimer);
  state.searchTimer = window.setTimeout(async () => {
    state.search = elements.search.value.trim();
    state.skip = 0;
    try {
      await loadCommits();
    } catch (error) {
      showError(error);
    }
  }, 300);
});

elements.loadMore.addEventListener("click", async () => {
  try {
    await loadCommits(true);
  } catch (error) {
    showError(error);
  }
});

elements.browseRepository.addEventListener("click", async () => {
  elements.folderDialog.showModal();
  await loadDirectory(state.repository || elements.repositoryPath.value || ".");
});

elements.clearProject.addEventListener("click", clearProject);

elements.closeFolderDialog.addEventListener("click", () => {
  elements.folderDialog.close();
});

elements.folderDialog.addEventListener("click", (event) => {
  if (event.target === elements.folderDialog) elements.folderDialog.close();
});

elements.folderLocationForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await loadDirectory(elements.folderLocation.value);
});

elements.folderUp.addEventListener("click", () => {
  if (state.folder?.parent) loadDirectory(state.folder.parent);
});

elements.openFolder.addEventListener("click", async () => {
  if (!state.folder) return;
  try {
    await loadRepository(state.folder.path);
    elements.folderDialog.close();
  } catch (error) {
    showError(error);
  }
});

for (const eventName of ["dragenter", "dragover"]) {
  elements.dropFolder.addEventListener(eventName, (event) => {
    event.preventDefault();
    elements.dropFolder.classList.add("dragging");
  });
}

elements.dropFolder.addEventListener("dragleave", () => {
  elements.dropFolder.classList.remove("dragging");
});
elements.dropFolder.addEventListener("drop", chooseDroppedFolder);
elements.dropFolder.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    elements.browseRepository.click();
  }
});

const rememberedPath = localStorage.getItem("git-history-path");
if (rememberedPath === "") {
  clearProject();
} else {
  elements.repositoryPath.value = rememberedPath ?? ".";
  loadRepository().catch((error) => {
    clearProject();
    showError(error);
  });
}
