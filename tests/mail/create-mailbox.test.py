#!/usr/bin/python3
"""Wrapper sequencing tests: never provision a real mailbox."""
import contextlib
import importlib.machinery
import importlib.util
import io
import json
import pathlib
import subprocess
import unittest
from unittest.mock import patch

source = pathlib.Path(__file__).resolve().parents[2] / 'profiles/mail/create-mailbox'
loader = importlib.machinery.SourceFileLoader('create_mailbox', str(source))
spec = importlib.util.spec_from_loader(loader.name, loader)
module = importlib.util.module_from_spec(spec)
loader.exec_module(module)


def reply(value, code=0):
    return subprocess.CompletedProcess([], code, json.dumps(value), '')


class Tests(unittest.TestCase):
    def invoke(self, replies, args=None):
        out, err = io.StringIO(), io.StringIO()
        with patch.object(module.subprocess, 'run', side_effect=replies) as run, contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            result = module.main(args or ['user@example.test'])
        return result, run.call_args_list, out.getvalue(), err.getvalue()

    def test_create_then_enable_with_fresh_revision_and_distinct_intents(self):
        code, calls, out, err = self.invoke([reply({'ok': True, 'applied_revision': 11}), reply({'ok': True}), reply({'ok': True, 'applied_revision': 12}), reply({'ok': True})])
        self.assertEqual(code, 0)
        create, enable = calls[1].args[0], calls[3].args[0]
        self.assertEqual(create[3:6], ['mailbox', 'create', 'user@example.test'])
        self.assertEqual(create[create.index('--quota-bytes') + 1], '1073741824')
        self.assertEqual(create[create.index('--if-revision') + 1], '11')
        self.assertEqual(enable[enable.index('--if-revision') + 1], '12')
        self.assertEqual(enable[enable.index('--scope') + 1], 'all')
        self.assertNotEqual(create[create.index('--request-id') + 1], enable[enable.index('--request-id') + 1])
        self.assertNotIn('--password-fd', create)
        self.assertNotIn('input', calls[1].kwargs)

    def test_creation_refusal_never_enables_or_retries(self):
        code, calls, out, err = self.invoke([reply({'ok': True, 'applied_revision': 2}), reply({'ok': False, 'code': 'MAIL_ADDRESS_CONFLICT'}, 4)])
        self.assertEqual(code, 1)
        self.assertEqual(len(calls), 2)
        self.assertIn('MAIL_ADDRESS_CONFLICT', err)
        self.assertNotIn('Mailbox ready', out)

    def test_enable_failure_reports_existing_mailbox_without_recreating(self):
        code, calls, out, err = self.invoke([reply({'ok': True, 'applied_revision': 2}), reply({'ok': True}), reply({'ok': True, 'applied_revision': 3}), reply({'ok': False, 'code': 'MAIL_REVISION_CONFLICT'}, 4)])
        self.assertEqual(code, 1)
        self.assertEqual(len(calls), 4)
        self.assertIn('mailbox exists', err)
        self.assertNotIn('Mailbox ready', out)

    def test_custom_quota_and_paths(self):
        code, calls, out, err = self.invoke([reply({'ok': True, 'applied_revision': 0}), reply({'ok': True}), reply({'ok': True, 'applied_revision': 1}), reply({'ok': True})], ['user@example.test', '--quota-mib', '2048', '--config', '/private/config.json', '--operator', '/sdk/operator.js'])
        self.assertEqual(code, 0)
        self.assertIn('2147483648', calls[1].args[0])
        self.assertEqual(calls[1].args[0][1], '/sdk/operator.js')
        self.assertIn('/private/config.json', calls[1].args[0])

    def test_invalid_quota_and_address_have_no_operator_side_effect(self):
        for args in [['bad'], ['u@d', '--quota-mib', '0'], ['u@d', '--config', 'relative']]:
            with patch.object(module.subprocess, 'run') as run, contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as result:
                module.main(args)
            self.assertEqual(result.exception.code, 2)
            run.assert_not_called()

    def test_unparseable_result_is_not_success_or_raw_output_leak(self):
        code, calls, out, err = self.invoke([subprocess.CompletedProcess([], 1, 'private diagnostic', 'private diagnostic')])
        self.assertEqual(code, 1)
        self.assertNotIn('private diagnostic', out + err)
        self.assertEqual(len(calls), 1)


if __name__ == '__main__':
    unittest.main()
