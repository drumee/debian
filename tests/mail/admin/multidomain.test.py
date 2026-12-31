"""Sender-only grants never create receiving identities or alter legacy semantics."""
import copy,pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[3]/'profiles/mail/admin'))
from model import initial,mutate,projection,Refusal
class Multidomain(unittest.TestCase):
 def setUp(self):self.s=initial(dict(contract='drumee.mail-registry/1',generation=1,mailboxes=[],aliases=[],accounts=[]));self.s['sender_domains']=[]
 def op(self,f,v,id,**opts):self.s,o=mutate(self.s,f,v,id,opts,['receive.test'],1048576);return o
 def domain(self):return self.op('sender-domain','create','out.test',selector='mail08',key_ref='secret:mail-dkim/outbound',key_file='/private/outbound.key')
 def account(self):return self.op('account','create','app-one',sender_only=True,envelope_from=['contact@out.test'],header_from=['contact@out.test'],per_minute=2,per_day=10,max_recipients=2)
 def test_sender_without_mailbox_and_exact_projection(self):
  self.domain();self.account();self.op('account','enable','app-one');p=projection(self.s,2)
  self.assertEqual(p['mailboxes'],[]);self.assertEqual(p['aliases'],[]);self.assertEqual(p['sender_domains'],['out.test']);a=p['accounts'][0]
  self.assertNotIn('dsn_mailbox_id',a);self.assertNotIn('sender_only',a);self.assertEqual(a['submission_limits'],dict(per_minute=2,per_day=10,max_recipients=2))
 def test_domain_and_receiving_role_separation(self):
  self.domain()
  with self.assertRaises(Refusal):self.op('mailbox','create','fake@out.test')
  with self.assertRaises(Refusal):self.op('alias','create','fake@out.test',mailbox='missing')
  with self.assertRaises(Refusal):self.op('sender-domain','create','receive.test',selector='mail08',key_ref='secret:mail-dkim/x',key_file='/private/x')
 def test_no_arbitrary_domain_or_mixed_grant(self):
  self.domain()
  for foreign in ['other.test','receive.test']:
   with self.assertRaises(Refusal):self.op('account','create','intruder',sender_only=True,envelope_from=['contact@out.test'],header_from=['contact@'+foreign])
 def test_role_immutable_and_dsn_forbidden_for_sender(self):
  self.domain();self.account()
  with self.assertRaises(Refusal):self.op('account','update','app-one',dsn_mailbox='any')
 def test_quota_bounds_partial_and_clear(self):
  self.domain();self.account();old=self.s['accounts'][0]['credential_generation']
  with self.assertRaises(Refusal):self.op('account','update','app-one',per_minute=2)
  for opts in [dict(per_minute=61,per_day=100,max_recipients=1),dict(per_minute=1,per_day=True,max_recipients=1),dict(per_minute=1,per_day=1001,max_recipients=1),dict(per_minute=1,per_day=100,max_recipients=21)]:
   with self.assertRaises(Refusal):self.op('account','update','app-one',**opts)
  self.op('account','update','app-one',clear_limits=True);self.assertNotIn('submission_limits',self.s['accounts'][0]);self.assertGreater(self.s['accounts'][0]['credential_generation'],old)
 def test_domain_disable_revokes_generations_and_blocks_enable(self):
  self.domain();self.account();self.op('account','enable','app-one');old=self.s['accounts'][0]['credential_generation'];self.op('sender-domain','disable','out.test')
  self.assertGreater(self.s['accounts'][0]['credential_generation'],old)
  with self.assertRaises(Refusal):self.op('account','enable','app-one')
  self.op('sender-domain','enable','out.test');self.op('account','enable','app-one')
 def test_delete_requires_all_account_references_retired(self):
  self.domain();self.account()
  with self.assertRaises(Refusal):self.op('sender-domain','delete','out.test')
  self.op('account','delete','app-one');self.op('sender-domain','delete','out.test');self.assertNotIn('sender_domains',projection(self.s,3))
 def test_domain_ids_and_key_refs_not_reused(self):
  self.domain();self.op('sender-domain','delete','out.test')
  with self.assertRaises(Refusal):self.domain()
  with self.assertRaises(Refusal):self.op('sender-domain','create','second.test',selector='mail08',key_ref='secret:mail-dkim/outbound',key_file='/private/other.key')
 def test_legacy_projection_unchanged(self):
  self.s.pop('sender_domains');self.op('mailbox','create','contact@receive.test');self.op('account','create','old-app',envelope_from=['contact@receive.test'],header_from=['contact@receive.test'],dsn_mailbox='contact@receive.test');self.op('account','enable','old-app')
  p=projection(self.s,2);self.assertNotIn('sender_domains',p);self.assertNotIn('submission_limits',p['accounts'][0]);self.assertIn('dsn_mailbox_id',p['accounts'][0])
 def test_new_features_require_migration(self):
  self.s.pop('sender_domains')
  with self.assertRaises(Refusal):self.domain()
if __name__=='__main__':unittest.main()
