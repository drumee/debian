"use strict";
// Private orchestration bridge. stdout is captured by the authority, never relayed.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto"),{spawnSync}=require("node:child_process");
let M,cfg,root,activation,professional;
function read(file){const s=fs.lstatSync(file);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.uid!==process.getuid()||(s.mode&0o077))throw Error("MAIL_STORAGE_UNSAFE");return JSON.parse(fs.readFileSync(file));}
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
function prepared(resourceOnly=false){const p=read(root+"/durable/operator-state/prepared.json");const owner=read(root+"/owner.json");if(!resourceOnly&&p.transport_digest!==crypto.createHash("sha256").update(JSON.stringify(canonical(cfg.service))).digest("hex")||p.root!==root||p.project!==cfg.service.deployment.project||owner.id!==cfg.service.deployment.id||owner.uid!==process.getuid()||owner.gid!==process.getgid())throw Error("MAIL_RESOURCE_IDENTITY_MISMATCH");return p;}
try{
 M=require("../consumer.cjs").api();cfg=require("../config.cjs").validate(JSON.parse(fs.readFileSync(process.argv[3])));root=cfg.service.deployment.root;activation=require("../private-activation.cjs").read(cfg);professional=require("../professional-activation.cjs").read(cfg);
 const action=process.argv[2];prepared(action==="sender-catalog");let result;
 if(action==="runtime"){M.operateMailService(prepared(),"preflight",{authorized:true,professional,activation});const r=spawnSync("/usr/bin/docker",["--host","unix:///var/run/docker.sock","ps","-q","--filter","label=com.docker.compose.project="+cfg.service.deployment.project],{encoding:"utf8",env:{PATH:"/usr/bin:/bin",HOME:"/",DOCKER_CONFIG:"/etc/docker"}});if(r.status!==0)throw Error("MAIL_DEPENDENCY_UNAVAILABLE");result={running:r.stdout.trim().split("\n").filter(Boolean).length};}
 else if(action==="identity")result={bound:true,service:cfg.service,runtime_revision:prepared().revision};
 else if(action==="features"){
  M.operateMailService(prepared(),"preflight",{authorized:true,professional,activation});
  if(typeof M.getMailAdministrationContract!=="function")throw Error("MAIL_SCHEMA_MIGRATION_REQUIRED");
  result={...M.getMailAdministrationContract(),sdk_receipt_sha256:crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname,"../infra-source-lock.json"))).digest("hex")};
 }else if(action==="sender-catalog"){
  const input=JSON.parse(fs.readFileSync(0)),database=root+"/durable/operator-state/admin/registry.sqlite3",s=fs.lstatSync(database);
  if(!s.isFile()||s.isSymbolicLink()||s.uid!==process.getuid()||(s.mode&0o077)||s.nlink!==1||!/^[a-f0-9-]{36}$/.test(input.operation_id))throw Error("MAIL_STORAGE_UNSAFE");
  const code="import json,sqlite3,sys;d=sqlite3.connect('file:'+sys.argv[1]+'?mode=ro',uri=True);d.execute('PRAGMA trusted_schema=OFF');r=d.execute('SELECT intent,state,phase FROM operations WHERE id=?',(sys.argv[2],)).fetchone();print(json.dumps(dict(intent=json.loads(r[0]),state=json.loads(r[1]),phase=r[2]) if r else None))";
  const probe=spawnSync("/usr/bin/python3",["-I","-c",code,database,input.operation_id],{encoding:"utf8",timeout:10000});
  if(probe.status!==0)throw Error("MAIL_RECOVERY_REQUIRED");const operation=JSON.parse(probe.stdout);
  if(!operation||operation.intent.family!=="sender-domain"||operation.phase!=="validated"||JSON.stringify(canonical(operation.state.sender_domains))!==JSON.stringify(canonical(input.catalog))||operation.intent.selector!==input.domain||(operation.intent.options.key_file||null)!==(input.new_key_file||null))throw Error("MAIL_NOT_AUTHORIZED");
  result=require("./sender-catalog.cjs").apply(M,require("../.cache/consumer/node_modules/@drumee/infra-layer/lib/filesystem-safety.js"),process.argv[3],input);
 }else if(action==="sender-catalog-validate"){
  M.operateMailService(prepared(),"preflight",{authorized:true,professional,activation});
  const input=JSON.parse(fs.readFileSync(0)),next=require("./sender-catalog.cjs").plan(M,require("../.cache/consumer/node_modules/@drumee/infra-layer/lib/filesystem-safety.js"),cfg,input).next;
  result={applicable:true,revision:next.revision};
 }
 else if(action==="available"){M.operateMailService(prepared(),"preflight",{authorized:true,professional,activation});const r=spawnSync("/usr/bin/docker",["--host","unix:///var/run/docker.sock","ps","-q","--filter","label=com.docker.compose.project="+cfg.service.deployment.project],{encoding:"utf8",env:{PATH:"/usr/bin:/bin",HOME:"/",DOCKER_CONFIG:"/etc/docker"}});if(r.status!==0||r.stdout.trim().split("\n").filter(Boolean).length!==Object.keys(prepared().compose.services).length)throw Error("MAIL_DEPENDENCY_UNAVAILABLE");result={available:true};}
 else if(action==="snapshot")result=M.verifyMailCredentials(prepared(),read(cfg.verifiers_file),{authorized:true,professional,activation});
 else if(action==="inspect"){M.operateMailService(prepared(),"preflight",{authorized:true,professional,activation});result=M.validateRegistry(read(root+"/durable/registry/public/current.json"),cfg.service);}
 else if(action==="prepare"){
  const input=JSON.parse(fs.readFileSync(0));const plan=M.planMailService(cfg.service,{registry:input.registry,secret_sources:cfg.secret_sources});const p=M.prepareMailService(plan,{authorized:true,professional,activation,acceptance:cfg.acceptance,private_bind:cfg.acceptance_private_listener===true,verifiers:read(input.verifiers)});
  if(fs.existsSync(input.output)&&JSON.stringify(read(input.output))!==JSON.stringify(p))throw Error("MAIL_RESOURCE_IDENTITY_MISMATCH");
  const fd=fs.openSync(input.output,"w",0o600);try{fs.writeFileSync(fd,JSON.stringify(p));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}const d=fs.openSync(path.dirname(input.output),"r");try{fs.fsyncSync(d);}finally{fs.closeSync(d);}result={revision:p.revision};
 }else if(action==="release"){const input=JSON.parse(fs.readFileSync(0));result=M.releaseMailRegistry(read(input.prepared),{authorized:true,professional,activation});}
 else if(action==="purge-precheck"){const input=JSON.parse(fs.readFileSync(0));let active=prepared();const file=root+"/durable/operator-state/registry-intent.json";if(fs.existsSync(file)){const intent=read(file);if(intent.phase!=="applied")throw Error("MAIL_RECOVERY_REQUIRED");active=read(root+"/candidates/"+intent.revision+"/prepared.json");}result=M.purgeMailMailbox(active,{spec:cfg.service,mailbox_id:input.mailbox_id,backup_id:input.backup_id,operation_id:input.operation_id,expected_generation:input.previous,erase:false,precheck:true},{authorized:true,professional,activation,tombstone:true});}
 else if(action==="purge-check"||action==="purge-erase"){const input=JSON.parse(fs.readFileSync(0));result=M.purgeMailMailbox(read(input.prepared),{spec:cfg.service,mailbox_id:input.mailbox_id,backup_id:input.backup_id,operation_id:input.operation_id,expected_generation:input.previous,erase:action==="purge-erase"},{authorized:true,professional,activation,tombstone:true});}
 else if(action==="purge-finish"){const input=JSON.parse(fs.readFileSync(0));result=M.finishMailPurge(read(input.prepared),input.operation_id,{authorized:true,professional,activation,acceptance:cfg.acceptance});}
 else if(action==="resume-runtime"){const input=JSON.parse(fs.readFileSync(0));result=M.operateMailService(prepared(),"start",{authorized:true,professional,activation,acceptance:cfg.acceptance,recovery_target:read(input.prepared)});}
 else if(action==="apply"||action==="barrier"){const input=JSON.parse(fs.readFileSync(0));result=M[action==="barrier"?"stageMailRegistryBarrier":"activateMailRegistry"](read(input.prepared),{authorized:true,professional,activation,expected_generation:input.previous,keep_barrier:input.keep_barrier===true});}
 else if(action==="usage"){const input=JSON.parse(fs.readFileSync(0));result=M.observeMailMailbox(prepared(),input.id,{authorized:true,professional,activation});}
 else if(action==="observe")result=M.observeMailService(prepared(),{authorized:true,professional,activation,...cfg.monitoring});
 else if(action==="hash"){
  const image=cfg.service.deployment.images.dovecot.split("@").at(-1);if(!/^sha256:[0-9a-f]{64}$/.test(image))throw Error("MAIL_RESOURCE_IDENTITY_MISMATCH");const password=fs.readFileSync(0);const r=spawnSync("/usr/bin/docker",["--host","unix:///var/run/docker.sock","run","--rm","-i","--network","none","--read-only","--tmpfs","/tmp:rw,noexec,nosuid,size=16777216,mode=1777","--cap-drop","ALL","--security-opt","no-new-privileges:true","--memory","134217728","--cpus","1","--pids-limit","32","--user",cfg.service.deployment.owner_uid+":"+cfg.service.deployment.owner_gid,"--entrypoint","doveadm",image,"pw","-s","ARGON2ID"],{input:Buffer.concat([password,Buffer.from("\n"),password,Buffer.from("\n")]),env:{PATH:"/usr/bin:/bin",HOME:"/",DOCKER_CONFIG:"/etc/docker",LANG:"C"},maxBuffer:8192,timeout:30000});password.fill(0);if(r.status!==0)throw Error("MAIL_DEPENDENCY_UNAVAILABLE");const v=r.stdout.toString().trim(),m=v.match(/^\{ARGON2ID\}\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$/);if(!m||+m[1]<65536||+m[2]<3||+m[3]!==1)throw Error("MAIL_DEPENDENCY_UNAVAILABLE");result={verifier:v};
 }else throw Error("MAIL_USAGE");
 process.stdout.write(JSON.stringify({ok:true,data:result}));
}catch(e){process.stdout.write(JSON.stringify({ok:false,code:/^[A-Z0-9_]+$/.test(e.code||e.message)?e.code||e.message:"MAIL_DEPENDENCY_UNAVAILABLE"}));process.exitCode=1;}
