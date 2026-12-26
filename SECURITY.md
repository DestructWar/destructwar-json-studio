# Security

## Reporting a vulnerability

Please use **Security > Report a vulnerability** on this repository to open a private report. Do not open a public issue for security problems. Include the version, the steps to reproduce and the impact you see.

Only the latest release receives fixes.

## Design

- The tool is a static page. It has no server component, account, cookie or storage.
- A Content Security Policy limits scripts, styles, fonts and connections to the page origin.
- Values are inserted as text, so markup inside a document is never run.
- Nesting depth and file size are limited to keep hostile documents from freezing the page.
