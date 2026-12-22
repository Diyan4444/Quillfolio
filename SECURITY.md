# Security policy

Quillfolio handles data about people's education, work and contact details, so reports are taken seriously.

## Supported versions
Only the latest code on `main` is supported.

## Reporting a vulnerability
**Please don't open a public issue.** Use
[Report a vulnerability](https://github.com/Diyan4444/Quillfolio/security/advisories/new) and describe the problem, how to reproduce it
and what an attacker could do. Leave out real passwords, keys and personal data.

## What counts
Examples: reading or changing another user's profile or documents, bypassing row-level security, leaking keys, or getting around re-authentication.

## How the project protects data
- Row-level security limits every row to its owner.
- The service role key and database URL are used only on the server.
- Users can export or permanently delete their data.
