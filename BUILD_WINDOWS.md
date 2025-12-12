# Windows Packaging Guide (Desktop App)

Use these steps from a Windows PowerShell terminal to build the desktop executable/installer. Ubuntu/WSL remains the primary dev environment for CLI and tests.

## Prerequisites (one-time)
1) Install **Node.js LTS** (provides `node` and `npm`).
2) Install **Rust** via rustup for Windows (gives `cargo`, `rustc`).
3) Install **Visual Studio Build Tools** with the **Desktop development with C++** workload.

After installing, open a **new PowerShell** and confirm:
```powershell
node -v
npm -v
rustc -V
cargo -V
```

## Packaging steps (PowerShell)
1) Clone the repo to a Windows path (separate from WSL clone):
```powershell
cd $env:USERPROFILE\Documents
git clone <YOUR_REPO_URL> learning-accelerator-win
cd learning-accelerator-win
```
(If the repo isn’t pushed yet, push from WSL first, then clone here.)

2) Install JS dependencies:
```powershell
npm install
```

3) Build the desktop app (Tauri):
```powershell
npm run desktop:build
```

4) Find the output:
```powershell
ls apps\desktop\src-tauri\target\release\
ls apps\desktop\src-tauri\target\release\bundle\
```
Installers/bundles typically live under the `bundle` directory; platform-specific subfolders appear there.

## Keeping Windows packaging clone in sync with WSL dev
- In WSL (your main dev):
```bash
git add -A
git commit -m "Update core + desktop"
git push
```
- In Windows PowerShell (packaging clone):
```powershell
cd $env:USERPROFILE\Documents\learning-accelerator-win
git pull
npm install
npm run desktop:build
```

## Notes
- Do not share `node_modules` between WSL and Windows.
- CLI/test work stays in WSL; Windows is only for desktop builds.
- If `desktop:build` fails, copy the error output to Codex for guidance.
