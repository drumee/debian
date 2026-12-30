# MAIL-08 — Producer authority companion

This source branch extends the existing MAIL authority, not a standalone overlay.
The contract/architecture and eventual integrated qualification are maintained in
the owning [Infra Layer source branch](https://github.com/drumee/infra-layer/tree/feat/mail-08-multidomain/docs/mail-08).
No production change or package publication is authorized.

The complete unpublished SDK `0.1.0-alpha.8-mail08.1` was packed from committed
source `70a985f0571c26c548cbbe7ad722ace79a5f01bd`. Its archive SHA-256 is
`b9080294da5f0b9ee7afdbfe2cb829aac02d6c2e7871a0afb37f845a30d94158`.
The generated `infra-source-lock.json` retains the exact 58-member inventory,
records all eight changed members and the original source receipt fingerprint.
The original receipt is retained in `profiles/mail/source-history/`.

Acquisition verifies the whole archive before writing, installs only into a new
private release directory, verifies every member, then promotes atomically without
replacement. Existing mismatched SDKs are refused, never overlaid or re-approved.
Retain the old immutable program release for rollback and historical backup readers.

New namespaces are `mail schema` and `mail sender-domain`; sending policies remain
under `mail account`. Schema migration is explicit and transactionally journaled.
Sender-domain transport changes are a recoverable provider-owned phase of the
same SQLite request; application lifecycle never calls provider maintenance.
The shared administrative lock, revisions, request IDs, private verifier handling,
barrier/apply/release protocol and native identity guards remain enabled.

Qualification is in progress. Do not interpret source/packet availability or
individual passing tests as production readiness. Final reception needs integrated
SMTP/DKIM/IMAPS, Ghost over the received private transport, encrypted backup,
off-server copy, actual restoration, historical readers, faults and rollback.
