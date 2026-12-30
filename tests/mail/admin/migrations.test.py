"""Real SQLite transactions, retained audit, stale requests and crash recovery."""
import copy,json,os,pathlib,signal,subprocess,sys,tempfile,unittest,uuid
ADMIN=pathlib.Path(__file__).resolve().parents[3]/'profiles/mail/admin';sys.path.insert(0,str(ADMIN))
import migrations
from storage import Authority
from model import initial,Refusal
class Migrations(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.root=pathlib.Path(self.tmp.name);self.owner={'id':'synthetic-qualified-provider'};self.a=Authority(self.root/'admin',self.owner)
  self.state=initial(dict(contract='drumee.mail-registry/1',generation=7,mailboxes=[],aliases=[],accounts=[]));self.a.store(self.state);self.a.put('applied_state',self.state);self.a.put('desired_revision',7);self.a.put('applied_revision',7);self.a.mark_initialized();self.service={'domains':['receive.test'],'dkim':[]};self.identity=(self.a.file.stat().st_dev,self.a.file.stat().st_ino)
 def tearDown(self):self.a.db.close();self.tmp.cleanup()
 def op(self,d,id=None,**kw):return migrations.transition(self.a,d,id or str(uuid.uuid4()),7,self.service,'a'*64,authorized=True,**kw)
 def test_up_down_preserve_database_identity_and_legacy_state(self):
  self.op('up');self.assertEqual(migrations.version(self.a.db),2);self.assertEqual(self.a.get('applied_state')['sender_domains'],[]);self.a.check_consistency();self.op('down');self.assertEqual(migrations.version(self.a.db),0);self.assertEqual(self.a.get('applied_state'),self.state);self.assertEqual((self.a.file.stat().st_dev,self.a.file.stat().st_ino),self.identity);self.assertEqual(self.a.db.execute('SELECT count(*) FROM schema_migrations').fetchone()[0],2);self.assertEqual(self.a.db.execute('PRAGMA integrity_check').fetchall(),[('ok',)])
 def test_replay_is_idempotent_and_different_intent_refused(self):
  id=str(uuid.uuid4());first=self.op('up',id);self.assertEqual(self.op('up',id),first)
  with self.assertRaisesRegex(Refusal,'MAIL_REQUEST_CONFLICT'):self.op('down',id)
 def test_pending_revision_and_feature_fences(self):
  with self.assertRaisesRegex(Refusal,'MAIL_REVISION_CONFLICT'):migrations.transition(self.a,'up',str(uuid.uuid4()),6,self.service,'a'*64,authorized=True)
  self.a.db.execute('INSERT INTO operations VALUES(?,?,?,?,?,?,?,?,?)',(str(uuid.uuid4()),'{}',7,8,'validated','{}','private-reference',None,os.getuid()))
  with self.assertRaisesRegex(Refusal,'MAIL_RECOVERY_REQUIRED'):self.op('up')
 def test_downgrade_refuses_live_features(self):
  self.op('up');s=self.a.get('applied_state');s['sender_domains']=[dict(domain='out.test',enabled=False,deleted=False)];self.a.begin();self.a.store(s);self.a.put('applied_state',s);self.a.commit()
  with self.assertRaisesRegex(Refusal,'MAIL_SCHEMA_FEATURES_IN_USE'):self.op('down')
 def test_tampered_relational_projection_detected(self):
  self.op('up');self.a.db.execute('INSERT INTO sender_domains VALUES(?,?)',('forged.test','{}'))
  with self.assertRaisesRegex(Refusal,'MAIL_INTEGRITY_FAILURE'):self.a.check_consistency()
 def test_exceptions_rollback_every_precommit_boundary(self):
  for phase in ['before-transaction','after-ddl','after-state','before-commit']:
   def fault(p):
    if p==phase:raise InterruptedError('synthetic interruption')
   migrations._phase_hook=fault
   try:
    with self.assertRaises(InterruptedError):self.op('up')
   finally:migrations._phase_hook=lambda _:None
   self.assertEqual(migrations.version(self.a.db),0);self.assertEqual(self.a.get('applied_state'),self.state)
 def test_postcommit_interruption_resumes_same_request(self):
  id=str(uuid.uuid4());migrations._phase_hook=lambda p:(_ for _ in ()).throw(InterruptedError()) if p=='after-commit' else None
  try:
   with self.assertRaises(InterruptedError):self.op('up',id)
  finally:migrations._phase_hook=lambda _:None
  self.assertEqual(self.op('up',id)['schema_version'],2);self.assertEqual(self.a.db.execute('SELECT count(*) FROM schema_migrations').fetchone()[0],1)
 def test_real_kill_rolls_back_sqlite_ddl_and_state(self):
  code="import sys,json,time;sys.path.insert(0,sys.argv[1]);import migrations;from storage import Authority;a=Authority(sys.argv[2],json.loads(sys.argv[3]));\ndef stop(p):\n if p=='before-commit':print('ready',flush=True);time.sleep(30)\nmigrations._phase_hook=stop;migrations.transition(a,'up',sys.argv[4],7,{'domains':['receive.test'],'dkim':[]},'a'*64,authorized=True)"
  child=subprocess.Popen([sys.executable,'-B','-c',code,str(ADMIN),str(self.root/'admin'),json.dumps(self.owner),str(uuid.uuid4())],stdout=subprocess.PIPE)
  try:
   self.assertEqual(child.stdout.readline(),b'ready\n');child.kill();child.wait(timeout=5)
  finally:
   if child.poll() is None:child.kill();child.wait()
   child.stdout.close()
  self.assertEqual(migrations.version(self.a.db),0);self.assertEqual(self.a.get('applied_state'),self.state);self.op('up');self.a.check_consistency()
 def test_domain_tombstones_survive_down_and_up(self):
  self.op('up');s=self.a.get('applied_state');s['sender_domains']=[dict(domain='retired.test',enabled=False,deleted=True,selector='mail08',key_ref='secret:mail-dkim/retired')];self.a.begin();self.a.store(s);self.a.put('applied_state',s);self.a.commit();self.op('down');self.op('up');self.assertEqual(self.a.get('applied_state')['sender_domains'],s['sender_domains']);self.a.check_consistency()
 def test_request_namespace_and_receipt_fingerprint(self):
  id=str(uuid.uuid4());self.a.db.execute('INSERT INTO operations VALUES(?,?,?,?,?,?,?,?,?)',(id,'{}',7,7,'applied','{}','reference','{}',os.getuid()))
  with self.assertRaisesRegex(Refusal,'MAIL_REQUEST_CONFLICT'):self.op('up',id)
  id=str(uuid.uuid4());self.op('up',id)
  with self.assertRaisesRegex(Refusal,'MAIL_REQUEST_CONFLICT'):migrations.transition(self.a,'up',id,7,self.service,'b'*64,authorized=True)
 def test_unknown_schema_is_not_repaired(self):
  self.a.db.execute('PRAGMA user_version=99')
  with self.assertRaisesRegex(Refusal,'MAIL_SCHEMA_UNSUPPORTED'):Authority(self.root/'admin',self.owner)
  self.assertEqual(migrations.version(self.a.db),99)
 def test_explicit_migration_authorization(self):
  with self.assertRaisesRegex(Refusal,'MAIL_NOT_AUTHORIZED'):migrations.transition(self.a,'up',str(uuid.uuid4()),7,self.service,'a'*64)
if __name__=='__main__':os.umask(0o077);unittest.main()
