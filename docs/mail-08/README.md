# MAIL-08 — Producer authority companion

This source branch extends the existing MAIL authority, not a standalone overlay.
The contract/architecture and eventual integrated qualification are maintained in
the owning [Infra Layer source branch](https://github.com/drumee/infra-layer/tree/feat/mail-08-multidomain/docs/mail-08).
No production change or package publication is authorized.

The complete unpublished SDK `0.1.0-alpha.8-mail08.2` was packed from committed
source `f77b1791c97727a3c8dcaa805107df60d3d98b65`. Its archive SHA-256 is
`220057a2a7df22af217670ac95ae6c5038b0175ee3ba430dc573dce29940f8e1`.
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

Integrated verdict: `MAIL_08_MULTIDOMAIN_SMTP_CANDIDATE_QUALIFIED`.
The report and exact delivery receipt in the owning Infra Layer branch distinguish
453 earlier / 454 final SDK tests, 341 producer controls, six acquisition tests,
twelve policy tests and actual SMTP/DKIM/IMAPS/Ghost, faults/concurrency, encrypted
backup/off-server-copy/restoration, historical readers and functional rollback.
The real Ghost test uses 6.85.1 with the MySQL 8.0.44 Debian laboratory variant
because the retained VM CPU cannot run the intended Oracle Linux 8.4 image.
This does not authorize or recommend replacing production MySQL.

Tested runtime source is `022e4903f56bf96ce6bd7cc06025f474b0526710`;
this follow-up changes documentation only. Program installation is isolated only,
with no npm publication, production modification or PR merge. The complete closed
SDK receipt, host/storage guards, private source-locked recovery and single authority
remain enforced. Receive the exact capsule and a concrete production plan before
any rollout. Public SPF/DMARC/inbox evidence and actual target image reception remain
production gates. No full VM/VPS reboot is claimed.
