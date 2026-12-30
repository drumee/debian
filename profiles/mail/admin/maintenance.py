"""Share the existing administrative descriptor lock for professional maintenance."""
import json,os,pathlib,sqlite3,subprocess,sys
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent))
from storage import private_read,service_lock
from model import Refusal,refuse
try:
 args=sys.argv[1:];cfg=json.loads(private_read(args[args.index('--config')+1]));root=pathlib.Path(cfg['service']['deployment']['root'])
 if len(args)>1 and args[0]=='domain' and args[1]=='create-sender':refuse('MAIL_DOMAIN_ADMINISTRATION_REQUIRED')
 with service_lock(root,timeout=15) as fd:
  db=root/'durable/operator-state/admin/registry.sqlite3'
  if db.exists():
   connection=sqlite3.connect(db.as_uri()+'?mode=ro',uri=True)
   try:
    if connection.execute("SELECT id FROM operations WHERE phase NOT IN ('applied','aborted') LIMIT 1").fetchone():refuse('MAIL_RECOVERY_REQUIRED')
    if args[0]=='domain':
     if len(args)>1 and args[1]=='create-sender':refuse('MAIL_DOMAIN_ADMINISTRATION_REQUIRED')
     if connection.execute('PRAGMA user_version').fetchone()[0]==2 and len(args)>2 and connection.execute('SELECT domain FROM sender_domains WHERE domain=?',(args[2],)).fetchone():refuse('MAIL_DOMAIN_ADMINISTRATION_REQUIRED')
   finally:connection.close()
  result=subprocess.run(['/usr/bin/node',str(pathlib.Path(__file__).with_name('maintenance.cjs')),*args],pass_fds=(fd,),env={'PATH':'/usr/bin:/bin','LANG':'C','LC_ALL':'C','HOME':'/'})
  sys.exit(result.returncode)
except Refusal as error:print(json.dumps({'ok':False,'code':error.code}));sys.exit(7)
except (ValueError,OSError,KeyError,IndexError):print(json.dumps({'ok':False,'code':'MAIL_CLI_USAGE'}));sys.exit(2)
