# NVM for Windows Setup Guide — ThreadLine Retail POS

> Developed and designed by Parasuraman.  
> Last audited: **2026-12-24**

---

## 1. Why Error B Happens

PowerShell reports:

```text
nvm : The term 'nvm' is not recognized as the name of a cmdlet, function, script file, or operable program.
```

Common root causes on Windows 11:
1. NVM for Windows is not installed yet.
2. `NVM_HOME` or `NVM_SYMLINK` is missing from Windows Environment Variables.
3. The terminal was opened before installation (PowerShell caches `PATH` at startup).
4. A standalone Node.js installer (`C:\Program Files\nodejs`) is still present and conflicts with NVM's symlink.

## 2. Remove Conflicting Standalone Node.js First

Before installing NVM for Windows, remove standalone Node.js so `where.exe node` only resolves through NVM:

```powershell
# Check existing Node.js installations
where.exe node
where.exe npm
```

Uninstall any standalone **Node.js** entry via **Windows Settings → Apps → Installed apps**, then confirm `C:\Program Files\nodejs` is gone or empty. *(Do **not** delete your project folder or `data\store.db`.)*

## 3. Install NVM for Windows (Latest v2.x)

Download the official release from **`coreybutler/nvm-windows`** on GitHub:
- Repository: `https://github.com/coreybutler/nvm-windows`
- Releases: `https://github.com/coreybutler/nvm-windows/releases`
- Latest verified line: **v2.x** (`v2.1.0`, `amd64` installer for standard Windows 11 x64 PCs).

> **Note on paths:**
> - **NVM for Windows v2.x** defaults to per-user paths under `%LOCALAPPDATA%` (e.g., `%LOCALAPPDATA%\Author\nvm` and a symlink directory).
> - **NVM for Windows v1.x** defaults to `%APPDATA%\nvm` and `C:\Program Files\nodejs`.
> Check the exact paths shown during installation — do not mix v1 and v2 paths.

## 4. Verify / Configure Environment Variables & PATH

Open a **new Administrator PowerShell** window after installation:

```powershell
# Inspect current User and Machine values
[Environment]::GetEnvironmentVariable("NVM_HOME", "User")
[Environment]::GetEnvironmentVariable("NVM_SYMLINK", "User")
[Environment]::GetEnvironmentVariable("NVM_HOME", "Machine")
[Environment]::GetEnvironmentVariable("NVM_SYMLINK", "Machine")
```

If either variable is missing, set them to your actual installed directories (example shown for a standard v1-style layout; substitute your v2 `%LOCALAPPDATA%` path if different):

```powershell
# Example ONLY — replace paths with your actual NVM install directory and symlink directory
$nvmHome = "$env:APPDATA\nvm"
$nvmSymlink = "C:\Program Files\nodejs"

[Environment]::SetEnvironmentVariable("NVM_HOME", $nvmHome, "Machine")
[Environment]::SetEnvironmentVariable("NVM_SYMLINK", $nvmSymlink, "Machine")

# Append %NVM_HOME% and %NVM_SYMLINK% to Machine PATH if not already present
$path = [Environment]::GetEnvironmentVariable("Path", "Machine")
$parts = $path -split ';' | Where-Object { $_ -ne '' }
foreach ($entry in @("%NVM_HOME%", "%NVM_SYMLINK%")) {
  if ($parts -notcontains $entry) { $parts += $entry }
}
[Environment]::SetEnvironmentVariable("Path", ($parts -join ';'), "Machine")
```

**Close all PowerShell and VS Code windows**, reopen VS Code, and open a fresh PowerShell terminal.

## 5. Install, Switch, and Verify Node.js

```powershell
nvm version
nvm list
nvm install 26
nvm use 26
nvm list
node -v
npm -v
where.exe node
```

Expected result:
- `nvm version` prints your installed version (e.g., `2.1.0`).
- `where.exe node` resolves to your `NVM_SYMLINK` directory (not a standalone installer copy).
- `node -v` prints `v26.x.x`.

## 6. About `.nvmrc` on Windows

This repository includes `.nvmrc` and `.node-version` set to `26`.

- Unix `nvm` (`nvm use` with no argument) reads `.nvmrc` automatically when invoked.
- **NVM for Windows does not automatically switch Node versions when you `cd` into a folder** like shell-hooked Unix `nvm` does.
- Always run `nvm use 26` explicitly after opening a new machine or after installing another Node.js version.

Optional convenience function for your PowerShell `$PROFILE`:

```powershell
function Use-ProjectNode {
  if (Test-Path ".nvmrc") {
    $ver = (Get-Content ".nvmrc" -Raw).Trim()
    nvm use $ver
  } else {
    Write-Host "No .nvmrc found in $(Get-Location)"
  }
}
```

## 7. Troubleshooting NVM Conflicts

| Symptom | Cause | Fix |
| --- | --- | --- |
| `nvm` not recognized in VS Code only | VS Code started before PATH update | Fully quit VS Code (all windows) and reopen it |
| `node -v` still shows `v22.24.0` after `nvm use 26` | Standalone Node.js appears earlier in `PATH` | Run `where.exe node`; remove standalone folder from `PATH` |
| `exit status 1` / `Access is denied` on `nvm use` | Symlink under `Program Files` needs admin rights | Run PowerShell **as Administrator** (or use NVM v2 per-user mode) |
| `npm` not found after switching Node | Broken/incomplete Node download | Run `nvm uninstall 26`, then `nvm install 26`, then `nvm use 26` |
