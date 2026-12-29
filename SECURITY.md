# Local data and security

Run the downloaded HTML in a current, trusted browser. Compare the distribution SHA-256 with a trusted release receipt before opening it. The application uses no network requests, remote libraries, server, persistent browser database or background process. A content security policy restricts connections and pins the bundled script by hash.

Imported tables and worksheets can contain sensitive information. The app reads chosen files into memory. Tabs, browser history, clipboard managers, download folders, cloud-synced locations, printer queues and browser extensions are controlled by the host environment. Select private local destinations. Inspect any file before sharing it.

The XLSX reader opens a limited set of standard XML parts. It rejects encrypted files and macro projects, skips external relationships and marks formula cells as unusable for numerical input. Use a values-only export for complex workbooks. Keep spreadsheet external data updates and macros disabled when opening untrusted material in other tools.

To report a potential vulnerability, use the repository's private security advisory channel when available. If no private channel is configured, request a secure contact method without including sensitive details. Use a synthetic reproduction. Keep unpublished measurements, personal data and confidential device records private.
