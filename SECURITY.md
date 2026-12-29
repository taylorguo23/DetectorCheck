# Local data and security

The [hosted app](https://taylorguo23.github.io/DetectorCheck/) loads a single HTML document over HTTPS. GitHub Pages receives the page request, which includes ordinary connection metadata such as the visitor's IP address. DetectorCheck reads selected files and processes measurements in browser memory. There is no upload endpoint, telemetry, remote library, persistent browser database or background process. A content security policy blocks network connections and form submissions and pins the bundled script by hash.

For a fully disconnected session, verify the SHA-256 of the [offline copy](dist/DetectorCheck.html) against a trusted release receipt and open it locally in a current, trusted browser. The online and offline builds can be [compared byte for byte](docs/validation.md#verify-the-hosted-app).

Imported tables and worksheets can contain sensitive information. The app reads chosen files into memory. Tabs, browser history, clipboard managers, download folders, cloud-synced locations, printer queues and browser extensions are controlled by the host environment. Select private local destinations. Inspect any file before sharing it.

The XLSX reader opens a limited set of standard XML parts. It rejects encrypted files and macro projects, skips external relationships and marks formula cells as unusable for numerical input. Use a values-only export for complex workbooks. Keep spreadsheet external data updates and macros disabled when opening untrusted material in other tools.

To report a potential vulnerability, use the repository's private security advisory channel when available. If no private channel is configured, request a secure contact method without including sensitive details. Use a synthetic reproduction. Keep unpublished measurements, personal data and confidential device records private.
