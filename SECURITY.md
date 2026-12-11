# Security policy

## Reporting a vulnerability

Please do not open a public issue for security problems. Use GitHub's private
[security advisory form](https://github.com/Gitnaseem745/geoleads-cli/security/advisories/new) instead.

You can expect a first answer within a week.

## Scope

- The dashboard (`geoleads ui`) only listens on `127.0.0.1` and rejects requests from other websites.
- API tokens for integrations are read from environment variables and never written to output files.
