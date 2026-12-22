# Static Software Release Storefront — GitHub Pages Checklist

Zero-dependency storefront built with pure HTML5, CSS3, ES6 JavaScript, and a single `data.json` manifest. No frameworks, no CDNs, and no build step required.

## Files to Upload to Your Repository Root

- `index.html`
- `style.css`
- `app.js`
- `data.json`
- `assets/` (optional app preview screenshots referenced with relative `./assets/...` paths)

## 1. Enable GitHub Pages

- [ ] Push these files to the root of a public repository (e.g., `your-username/releases`).
- [ ] Open **Settings → Pages** in the GitHub repository.
- [ ] Under **Build and deployment**, set **Source** to **Deploy from a branch**.
- [ ] Select `main` (or your default branch) and folder `/ (root)`, then click **Save**.
- [ ] Confirm the live site loads at `https://your-username.github.io/releases/` (or your custom domain).
- [ ] Always test locally via a static server (e.g. `python3 -m http.server 8000`) rather than double-clicking `index.html`, because `fetch('./data.json')` requires HTTP/HTTPS.

## 2. Tag Multi-App Releases in One Repository

Use a consistent `<app-slug>-v<semver>` tag convention so multiple apps coexist cleanly inside the same repository:

- Example tags:
  - `slatediff-v1.4.2`
  - `ledgergrid-v2.1.0`
  - `quicknote-v1.0.0`

Release creation steps:

- [ ] Open **Releases → Draft a new release**.
- [ ] Create a tag following `appname-vX.Y.Z` (e.g., `slatediff-v1.4.2`).
- [ ] Upload compiled assets (`.exe`, `.apk`, `.zip`) without spaces in filenames (e.g., `SlateDiff-1.4.2-win-x64.exe`).
- [ ] Publish the release and copy each asset's direct download URL:
  `https://github.com/<user>/<repo>/releases/download/<tag>/<filename>`
- [ ] Note: Because GitHub Pages requires a public repo on free plans, keep source code in separate **private** repositories and only host compiled public binaries + this storefront in the public releases repo.

## 3. Generate SHA-256 Checksums

- **Windows (PowerShell):**
  ```powershell
  Get-FileHash .\SlateDiff-1.4.2-win-x64.exe -Algorithm SHA256
  ```
- **macOS:**
  ```bash
  shasum -a 256 SlateDiff-1.4.2-win-x64.exe
  ```
- **Linux:**
  ```bash
  sha256sum SlateDiff-1.4.2-win-x64.exe
  ```

## 4. Update `data.json`

- [ ] Replace `brand` fields (`name`, `headline`, `tagline`, `repoStatus`, `licensingNote`, `copyright`).
- [ ] Replace placeholder values inside `contacts` (`email`, `github`, `facebook`, `discord`).
- [ ] For **Free** builds, set `"pricing": "free"`, populate `"downloadUrl"` (and optional `"downloads"` array for `.exe` + `.apk`), `"fileSize"`, `"version"`, `"releaseTag"`, and `"checksum"`.
- [ ] For **Paid / Private-Source** systems, set `"pricing": "paid"`, leave `"downloadUrl": ""`, and set `"sourceAvailable": true`.
- [ ] Verify JSON syntax before committing so `data.json` loads cleanly.
