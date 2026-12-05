# MAIL-07A-R professional mail CLI/profile companion

This extends the existing mail profile and administrative lock/SQLite authority.
The generic implementation, qualification matrix, client settings, daily commands
and deployment/rollback instructions are maintained in
[Infra Layer PR45](https://github.com/drumee/infra-layer/pull/45) under
`docs/mail-07ar/`. Continue the existing `feature/mail-07-internal-relay` branch;
this companion is stacked on `feat/mail-06-private` and is not merged here.

New guarded namespaces: `mail domain`, `mail backup-mailbox`,
`mail restore-mailbox`, `mail upgrade runtime`, and `mail tls rotate|reconcile`.
Domain/runtime maintenance is journalled and cold; account changes retain the
existing generation protocol. TLS renewal atomically updates secret references.
Professional activation has a protected host/storage/transport-bound approval
separate from unchanged private activation. Boot units declare backup mounts.
No admin GUI or application-specific dependency is added.

Infra Layer source: `b09322f9712a8d94c35d0883c42d2ef3fe3a3f7f`.
Pinned unpublished archive SHA256:
`31907437f7ee312ad395e601154499d7e89ceb3704d509820d23ab421c2d1b0f`.
Acquire only that reviewed archive with `node profiles/mail/acquire.cjs ARCHIVE`;
the consumer verifies every member, not only its version label. No registry
publication occurred.

Native evidence is pinned on testbox:
`/home/somanos/artifacts/infra-layer/MAIL-07AR/finalization-20261205/`.
The original MAIL-07A evidence remains intact. Qualification includes actual CLI
operations, session revocation/isolation, selective dsync restore,6000-message
backup, corrupted lock-suffix-folder refusal, real Ghost mail, loopback public
profile, renewal and configuration rollback. Five profile and19 administrative
local tests pass. Hosted CI is read back on the PR; no threshold is relaxed.

Verdict: MAIL_07AR_PROFESSIONAL_MAIL_QUALIFIED_WITH_RESERVATIONS. Full Oxymot and
Oxymotion workflows remain unavailable; external forwarding is deferred. Public
production/DNS, Internet mail, existing mailbox migration and provider removal
remain unauthorized. See the core report for all area verdicts and proof hashes.
