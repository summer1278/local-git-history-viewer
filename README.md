# Local Git History Viewer

A lightweight, dependency-free web interface for exploring a local Git repository. It provides a GitKraken-inspired commit history, branch filters, commit search, file-change summaries, and syntax-aware diffs without uploading repository data.

## Requirements

- Node.js 18 or newer
- Git available on `PATH`

## Install

```powershell
npm install
```

## Run

```powershell
npm start
```

Open `http://127.0.0.1:4173`, then enter, browse to, or drop the path to a local repository. The viewer defaults to the repository where the server was started.

Use **Clear project** to unload the current repository and remove it from the remembered startup selection.

The folder browser reads directories through the local server and can navigate to other drives by entering an absolute path. Drag-and-drop uses native folder paths when the browser exposes them; browsers that intentionally hide absolute paths prompt you to use the folder browser instead.

To use another port:

```powershell
$env:PORT=5000
npm start
```

## Development

```powershell
npm run dev
npm test
```

The server only binds to `127.0.0.1`. Git commands use argument arrays rather than shell strings, and the browser interface does not depend on external assets or services.

## Author

Xia Cui ([x.cui@mmu.ac.uk](mailto:x.cui@mmu.ac.uk))
