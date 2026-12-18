# Code signing policy

Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org).

> 免费 Windows 代码签名由 [SignPath.io](https://signpath.io) 提供，签名证书由 [SignPath Foundation](https://signpath.org) 颁发。

---

## Team roles

To safeguard the integrity of published Phasor binaries, repository and signing responsibilities are separated into explicit roles:

- **Authors / Committers**: Maintainers and contributors authorized to submit and merge source code changes into `https://github.com/emo-xiaoyu/Phasor` (currently `@emo-xiaoyu` and designated repository maintainers).
- **Reviewers**: Maintainers responsible for reviewing pull requests from external contributors before code enters protected release branches (`main`, `release/*`).
- **Approvers**: Trusted project maintainers (`@emo-xiaoyu`) who verify build provenance and explicitly approve release signing requests in SignPath.

All team members with write access to the GitHub repository or SignPath organization enforce Multi-Factor Authentication (MFA).

---

## Build & release security

- All signed Windows release installers (`Phasor-*-win-x64-setup.exe`) are built exclusively on **GitHub-hosted runners** (`windows-latest`, `ubuntu-latest`) via [`.github/workflows/release-multiplatform.yml`](../.github/workflows/release-multiplatform.yml).
- No self-hosted build runners or locally compiled binaries are submitted to SignPath for release signing.
- Release artifacts are uploaded as native GitHub Actions workflow artifacts directly to SignPath's GitHub Trusted Build System integration (`signpath/github-action-submit-signing-request`) and published transparently to [GitHub Releases](https://github.com/emo-xiaoyu/Phasor/releases).
- Phasor is licensed under the OSI-approved **GNU General Public License v3.0 (GPL-3.0)** and contains no closed-source proprietary binaries.

---

## Privacy policy

Phasor is a **local-first, zero-telemetry** desktop and mobile workbench:

- **No telemetry or tracking**: Phasor does not collect, aggregate, or transmit analytics, usage telemetry, source code, prompts, or credentials to any Phasor-operated server.
- **Local storage**: All tasks, process trees, logs, preferences, and encrypted credentials remain exclusively on the user's own machine (under `~/.phasor`) or mobile device keystore (Android Keystore / iOS Keychain).
- **User-initiated network communication only**: Phasor only communicates over the network when explicitly initiated or configured by the user — specifically:
  1. Calling the user's own configured AI Agent CLIs / model API endpoints;
  2. Checking GitHub Releases for app updates when requested or enabled;
  3. Establishing user-triggered LAN, Cloudflare Tunnel, or Tailscale Serve connections between the user's own phone and desktop daemon.

---

## SignPath artifact configuration

The SignPath Artifact Configuration XML matching our Windows release workflow (`signpath-unsigned-win` GitHub artifact) is versioned in [`docs/signpath-artifact-configuration.xml`](./signpath-artifact-configuration.xml).

---

## Maintainer Setup Reference (SignPath Foundation & Android Release)

### 1. Applying for SignPath Foundation (Windows Free OSS Signing)
1. Visit **https://about.signpath.io/product/open-source** (or **https://signpath.org**) and submit the Open Source application for `https://github.com/emo-xiaoyu/Phasor`.
2. Provide the link to this policy page (`https://github.com/emo-xiaoyu/Phasor/blob/main/docs/CODE_SIGNING_POLICY.md`) and `README.md`.
3. Ensure GitHub 2FA/MFA is enabled on your maintainer account and enable branch protection on `main`.
4. After approval, install the **SignPath GitHub App** on `emo-xiaoyu/Phasor`, create project slug `phasor` with signing policy `release-signing`, paste [`docs/signpath-artifact-configuration.xml`](./signpath-artifact-configuration.xml) as the Artifact Configuration, and add two GitHub Actions Secrets:
   - `SIGNPATH_API_TOKEN`
   - `SIGNPATH_ORG_ID`
5. Optional repository variables if you choose different slugs: `SIGNPATH_PROJECT_SLUG` (defaults to `phasor`) and `SIGNPATH_SIGNING_POLICY_SLUG` (defaults to `release-signing`).

### 2. Android Release Signing (APK + Google Play AAB)
Configure these four GitHub Actions Secrets in `Settings → Secrets and variables → Actions`:
- `ANDROID_KEYSTORE_BASE64` — Base64-encoded PKCS12 `.jks` keystore
- `ANDROID_STORE_PASSWORD` — Keystore password
- `ANDROID_KEY_ALIAS` — Signing key alias (e.g. `phasor-release`)
- `ANDROID_KEY_PASSWORD` — Signing key password

When these secrets are present, `.github/workflows/release-multiplatform.yml` automatically builds and publishes both the signed direct-install **APK** (`Phasor-<version>-android.apk`) and the signed Google Play **AAB** (`Phasor-<version>-android.aab`).
