"""Explicit versioned migrations of the existing authority; no replacement database."""
import copy,hashlib,json,re,uuid
from model import refuse
from storage import encode

LEGACY=0
CURRENT=2
def version(db):return db.execute('PRAGMA user_version').fetchone()[0]
def _phase_hook(phase):pass

def catalog(service):
 out=[]
 for domain in sorted(service.get('sender_domains',[])):
  key=next((k for k in service['dkim'] if k['domain']==domain),None)
  state=next((d for d in service.get('domain_states',[]) if d['domain']==domain),dict(enabled=True,deleted=False))
  if key is None:refuse('MAIL_INTEGRITY_FAILURE')
  out.append(dict(domain=domain,enabled=state['enabled'],deleted=state['deleted'],selector=key['selector'],key_ref=key['key_ref']))
 return out

def transition(authority,direction,request_id,revision,service,source_receipt,*,authorized=False,secret_sources=()):
 if not authorized:refuse('MAIL_NOT_AUTHORIZED')
 if direction not in ('up','down') or not isinstance(request_id,str):refuse('MAIL_USAGE')
 try:
  if str(uuid.UUID(request_id))!=request_id:refuse('MAIL_USAGE')
 except ValueError:refuse('MAIL_USAGE')
 if not re.fullmatch('[a-f0-9]{64}',source_receipt or ''):refuse('MAIL_NOT_AUTHORIZED')
 db=authority.db;before=version(db)
 if before not in (LEGACY,CURRENT):refuse('MAIL_SCHEMA_UNSUPPORTED')
 intent=encode(dict(direction=direction,revision=revision,service_sha256=hashlib.sha256(encode(service).encode()).hexdigest(),sdk_receipt_sha256=source_receipt,secret_sources_sha256=hashlib.sha256(encode(secret_sources).encode()).hexdigest()))
 exists=db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_migrations'").fetchone()
 prior=db.execute('SELECT intent,result FROM schema_migrations WHERE id=?',(request_id,)).fetchone() if exists else None
 if prior:
  if prior[0]!=intent:refuse('MAIL_REQUEST_CONFLICT')
  return json.loads(prior[1])
 if authority.operation(request_id):refuse('MAIL_REQUEST_CONFLICT')
 if authority.pending():refuse('MAIL_RECOVERY_REQUIRED')
 if authority.get('desired_revision')!=authority.get('applied_revision') or revision!=authority.get('applied_revision'):refuse('MAIL_REVISION_CONFLICT')
 if direction=='up' and before!=LEGACY or direction=='down' and before!=CURRENT:refuse('MAIL_SCHEMA_TRANSITION_INVALID')
 desired=authority.get('desired_state');applied=authority.get('applied_state')
 if desired is None or applied is None or desired!=applied:refuse('MAIL_INTEGRITY_FAILURE')
 if direction=='down':
  if service.get('sender_domains') or any(not d['deleted'] for d in desired.get('sender_domains',[])) or any(not a['deleted'] and ('submission_limits' in a or a.get('sender_only')) for a in desired['accounts']):refuse('MAIL_SCHEMA_FEATURES_IN_USE')
 nextstate=copy.deepcopy(desired)
 if direction=='up':
  nextstate['sender_domains']=catalog(service)
  if exists:
   # Retired domain/key identities survive an explicit down/up cycle.
   for old_preimage,old_result in db.execute('SELECT preimage,result FROM schema_migrations ORDER BY rowid DESC'):
    if json.loads(old_result).get('schema_version')==LEGACY:
     names={d['domain'] for d in nextstate['sender_domains']}
     nextstate['sender_domains'] += [d for d in json.loads(old_preimage)['desired_state'].get('sender_domains',[]) if d['deleted'] and d['domain'] not in names]
     break
 else:nextstate.pop('sender_domains',None)
 result=dict(contract='drumee.mail-admin-schema/1',operation_id=request_id,changed=True,from_version=before,schema_version=CURRENT if direction=='up' else LEGACY,desired_revision=revision,applied_revision=revision)
 preimage=encode(dict(schema_version=before,desired_state=desired,applied_state=applied))
 _phase_hook('before-transaction')
 authority.begin()
 try:
  db.execute('CREATE TABLE IF NOT EXISTS schema_migrations(id TEXT PRIMARY KEY,intent TEXT NOT NULL,preimage TEXT NOT NULL,result TEXT NOT NULL,at TEXT NOT NULL DEFAULT (strftime(\'%Y-%m-%dT%H:%M:%fZ\',\'now\')))')
  if direction=='up':db.execute('CREATE TABLE sender_domains(domain TEXT PRIMARY KEY,data TEXT NOT NULL)')
  _phase_hook('after-ddl')
  if direction=='up':
   db.execute('PRAGMA user_version=2');authority.put('admin_schema_version',2)
   authority.store(nextstate)
  else:
   db.execute('DROP TABLE sender_domains');db.execute('PRAGMA user_version=0');db.execute("DELETE FROM meta WHERE key='admin_schema_version'");authority.put('desired_state',nextstate)
  authority.put('applied_state',nextstate)
  _phase_hook('after-state')
  db.execute('INSERT INTO schema_migrations(id,intent,preimage,result) VALUES(?,?,?,?)',(request_id,intent,preimage,encode(result)))
  _phase_hook('before-commit');authority.commit()
 except BaseException:
  if db.in_transaction:db.rollback()
  raise
 _phase_hook('after-commit')
 return result
