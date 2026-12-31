# Human mailbox convenience command

Run on the production server **as debian**, without sudo:

```sh
create-mailbox person@oxymot.fr
```

The existing operator prompts twice on the controlling terminal with echo disabled.
The wrapper does not read or store the password and passes no password argument,
environment variable or file. Native password rules apply: 16–1024 UTF-8 bytes.
The domain must already be provisioned. Successful creation is followed by explicit
enabling of receiving, IMAP and SMTP submission. Default quota is 1024 MiB (1 GiB).

```sh
create-mailbox person@oxymot.fr --quota-mib 2048
create-mailbox --help
```

Optional `--config /absolute/config.json` and `--operator /absolute/operator.js`
select an existing installation. Defaults retain the current production paths:
`/srv/infra-mail-pilot/config.json` and
`/opt/infra-mail-pilot/debian/profiles/mail/operator.js`.

Installation from the reviewed checkout:

```sh
sudo install -o root -g root -m 0755 profiles/mail/create-mailbox /usr/local/bin/create-mailbox
```

This standalone wrapper does not replace the pinned production SDK/package, modify
DNS, restart services or create an account merely by installation. No real mailbox
is created as a deployment test. It is an owner-requested post-closure convenience,
not a change to the accepted MAIL-07C production payload.

Each mutation uses its own UUID and a fresh administrative revision. On refusal,
interruption or uncertain response, inspect operator status/reconciliation before
retrying; the command never retries automatically. If enabling fails after successful
creation, the mailbox remains present: complete activation with the existing operator,
do not recreate or delete it. Request UUIDs are printed to aid reconciliation.
Existing accounts are not implicitly overwritten or assigned a new password.

Targeted tests (mocked operator, no production mutations):

```sh
python3 -B tests/mail/create-mailbox.test.py
```
