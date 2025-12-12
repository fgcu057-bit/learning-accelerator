# Dev Workflow (WSL for CLI, Windows for Desktop Packaging)

## Recommended flow
- **Develop & test in WSL/Ubuntu**
  - Run CLI commands: `npm run validate:content`, `npm run plan:today`, `npm run run:today`, `npm test`.
  - Commit and push changes from WSL.
- **Package desktop app in Windows (separate clone)**
  - Clone/pull repo in Windows (e.g., `Documents/learning-accelerator-win`).
  - Install deps: `npm install`.
  - Build desktop: `npm run desktop:build`.
- **Keep repos in sync**
  - WSL: `git add -A && git commit -m "..." && git push`.
  - Windows: `git pull && npm install && npm run desktop:build`.
- **Do NOT share node_modules between WSL and Windows.**

## Commands cheat sheet
WSL (dev/testing):
```bash
npm run validate:content
npm run plan:today
npm run run:today
npm test
```
Windows (packaging):
```powershell
npm install
npm run desktop:build
```

## Paths
- Shared data/logs/content: same repo structure.
- Desktop build outputs: `apps/desktop/src-tauri/target/release/` and `.../bundle/` (Windows paths).

## Troubleshooting
- If desktop build fails for missing Rust/C++ toolchain, install Rust via rustup and VS Build Tools (Desktop C++ workload).
- If versions drift, re-run `npm install` in each environment separately.
- If you see path/permission issues, ensure commands are run from the Windows clone, not WSL.
