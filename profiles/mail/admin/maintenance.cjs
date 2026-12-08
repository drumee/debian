"use strict";
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
process.umask(0o077);
const M=require("../consumer.cjs").api(),F=require("../.cache/consumer/node_modules/@drumee/infra-layer/lib/filesystem-safety.js");
const read=file=>JSON.parse(F.read(file,true));
function execute(argv){
 const family=argv.shift(),action=["domain","identity","sources","tls"].includes(family)?argv.shift():family,selector=argv.shift(),opts={};
 for(let i=0;i<argv.length;i++){const arg=argv[i];if(["--execute","--json","--resume"].includes(arg))opts[arg.slice(2)]=true;else if(["--config","--if-revision","--request-id","--selector","--key-ref","--key-file","--certificate-file","--ca-file","--backup-id","--confirm-mailbox","--decision"].includes(arg)&&argv[i+1])opts[arg.slice(2)]=argv[++i];else throw Error("MAIL_CLI_USAGE");}
 if(!opts.config||!opts.execute||!selector||!["domain","identity","sources","backup-mailbox","restore-mailbox","upgrade","tls"].includes(family))throw Error("MAIL_CLI_USAGE");
 const cfg=require("../config.cjs").validate(read(opts.config)),root=cfg.service.deployment.root,state=root+"/durable/operator-state",id=opts["request-id"]||crypto.randomUUID();
 if(!/^[a-f0-9-]{36}$/.test(id))throw Error("MAIL_REQUEST_INVALID");
 const file=state+"/professional-request-"+id+".json",intent={family,action,selector,options:Object.fromEntries(Object.entries(opts).filter(([k])=>!["execute","json","request-id","decision"].includes(k)))};
 const hash=crypto.createHash("sha256").update(JSON.stringify(intent)).digest("hex");let journal=fs.existsSync(file)?read(file):null;
 if(journal&&action!=="reconcile"&&journal.intent_hash!==hash)throw Error("MAIL_REQUEST_CONFLICT");
 if(journal?.phase==="complete")return journal.result;
 let current=read(state+"/prepared.json"),professional=require("../professional-activation.cjs").read(cfg);
 function liveFingerprint(){const target=fs.readlinkSync(root+"/durable/tls/current");if(!/^generation-[a-f0-9]{64}$/.test(target))throw Error("MAIL_TLS_PROJECTION_MISMATCH");return new crypto.X509Certificate(F.read(root+"/durable/tls/"+target+"/certificate.pem")).fingerprint256;}
 let context={authorized:true,activation:require("../private-activation.cjs").read(cfg),professional,acceptance:cfg.acceptance,maintenance_id:id};
 if(["domain","identity","sources"].includes(family)&&action==="reconcile"){
  if(!journal||!["commit","rollback"].includes(opts.decision))throw Error("MAIL_RECOVERY_REQUIRED");
  const native=read(state+"/domain-transition.json");
  if(native.phase!=="completed")current=M.recoverMailDomainChange(journal.previous,opts.decision,{...context,professional:journal.previous.professional_activation,next_professional:journal.next_config?.professional_activation_value});
  else current=read(state+"/prepared.json");
  const chosen=current.revision===journal.previous.revision?journal.previous_config:journal.next_config;
  if(!chosen)throw Error("MAIL_RECOVERY_REQUIRED");
  return finish(current,chosen,journal);
 }
 if(family==="tls"){
  if(selector!==current.hostname||!["rotate","reconcile"].includes(action))throw Error("MAIL_CLI_USAGE");
  if(action==="reconcile"){
   if(!journal?.next_config||!journal.previous_config)throw Error("MAIL_RECOVERY_REQUIRED");
   const nativeFile=state+"/tls-intent.json";
   if(fs.existsSync(nativeFile)&&read(nativeFile).phase==="rollback-incomplete")M.reconcileMailTLS(current,context);
   const fingerprint=liveFingerprint();
   if(fingerprint===journal.expected_fingerprint)return finishTLS(journal.next_config,{reconciled:true,fingerprint});
   if(fingerprint===journal.previous_fingerprint)return finishTLS(journal.previous_config,{rolled_back:true,fingerprint});
   throw Error("MAIL_RECOVERY_REQUIRED");
  }
  if(opts["if-revision"]!==current.revision)throw Error("MAIL_REVISION_CONFLICT");
  if(!opts["certificate-file"]||!opts["key-file"]||!opts["ca-file"])throw Error("MAIL_CLI_USAGE");
  const sources={certificate_file:opts["certificate-file"],key_file:opts["key-file"],ca_file:opts["ca-file"]};
  const next=structuredClone(cfg),paths={[cfg.service.tls.certificate_ref]:sources.certificate_file,[cfg.service.tls.key_ref]:sources.key_file,[cfg.service.tls.client_ca_ref]:sources.ca_file};
  for(const entry of next.secret_sources)if(paths[entry.ref])entry.file=paths[entry.ref];
  const expected=new crypto.X509Certificate(F.read(sources.certificate_file,true)).fingerprint256;
  if(journal&&journal.expected_fingerprint!==expected)throw Error("MAIL_REQUEST_CONFLICT");
  journal ||= {id,intent_hash:hash,intent,phase:"prepared",previous_config:cfg,next_config:next,expected_fingerprint:expected,previous_fingerprint:liveFingerprint()};
  F.atomic(file,JSON.stringify(journal));F.atomic(state+"/professional-maintenance-pending",JSON.stringify({id}));
  return finishTLS(next,M.rotateMailTLS(current,sources,context));
  function finishTLS(configuration,result){
   F.atomic(opts.config,JSON.stringify(configuration));F.atomic(file,JSON.stringify({...journal,phase:"complete",result}));
   if(fs.existsSync(state+"/professional-maintenance-pending"))fs.unlinkSync(state+"/professional-maintenance-pending");return result;
  }
 }
 if(opts["if-revision"]!==current.revision)throw Error("MAIL_REVISION_CONFLICT");
 M.operateMailService(current,"preflight",context);
 const registry=read(root+"/durable/registry/public/current.json");
 if(!["domain","identity","sources","upgrade"].includes(family)){
  const box=registry.mailboxes.find(b=>b.id===selector||b.address===selector);if(!box)throw Error("MAIL_NOT_FOUND");
  const result=family==="backup-mailbox"?M.backupMailMailbox(current,box.id,context):M.restoreMailMailbox(current,opts["backup-id"],box.id,{...context,confirm_mailbox:opts["confirm-mailbox"],resume:opts.resume===true});
  F.atomic(file,JSON.stringify({id,intent_hash:hash,phase:"complete",result}));return result;
 }
 const previous=M.planMailService(cfg.service,{registry,secret_sources:cfg.secret_sources});
 if(["identity","sources"].includes(family)&&action!=="set")throw Error("MAIL_CLI_USAGE");
 const next=family==="sources"?M.planMailSubmissionSources(previous,selector.split(",")):family==="identity"?M.planMailIdentityChange(previous,selector):family==="upgrade"?previous:M.planMailDomainChange(previous,{domain:selector,action,...(opts.selector?{selector:opts.selector}:{}),...(opts["key-ref"]?{key_ref:opts["key-ref"]}:{}),...(opts["key-file"]?{key_file:opts["key-file"]}:{})});
 journal={id,intent_hash:hash,intent,phase:"prepared",previous:current,previous_config:cfg,next_config:{...cfg,service:next.spec,secret_sources:next.secret_sources}};
 F.atomic(file,JSON.stringify(journal));F.atomic(state+"/professional-maintenance-pending",JSON.stringify({id}));
 M.operateMailService(current,"stop",context);
 current=family==="upgrade"?M.upgradeMailService(current,next,context):M.changeMailDomains(current,previous,next,{...context,identity_change:family==="identity",submission_sources_change:family==="sources"});
 journal.phase="committed";journal.next_config.professional_activation_value=current.professional_activation;F.atomic(file,JSON.stringify(journal));
 return finish(current,journal.next_config,journal);
 function finish(selected,configuration,record){
  const updated={...configuration};delete updated.professional_activation_value;
  if(selected.professional_activation){const approval=state+"/professional-approval-"+selected.revision+".json",data=JSON.stringify(selected.professional_activation);F.atomic(approval,data,0o400);updated.professional_activation={file:approval,sha256:crypto.createHash("sha256").update(data).digest("hex")};}
  F.atomic(opts.config,JSON.stringify(updated));
  const target={authorized:true,acceptance:updated.acceptance,professional:selected.professional_activation,activation:require("../private-activation.cjs").read(updated),maintenance_id:id};
  M.operateMailService(selected,"start",target);
  const cp=require("node:child_process"),until=Date.now()+60000;let ready=false;
  while(Date.now()<until&&!ready){
   const names=Object.keys(selected.compose.services).map(role=>selected.project+"-"+role+"-1");
   const result=cp.spawnSync("/usr/bin/docker",["inspect",...names],{encoding:"utf8",timeout:10000});
   if(result.status===0)ready=JSON.parse(result.stdout).every(c=>c.State.Running&&!c.State.Paused&&(!c.State.Health||c.State.Health.Status==="healthy"));
   if(!ready)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,200);
  }
  if(!ready)throw Error("MAIL_SERVICE_NOT_READY");
  const result={id,changed:true,revision:selected.revision,domain:selector,queue_retained:true,images_rebuilt:false,cold_maintenance:true};
  F.atomic(file,JSON.stringify({...record,phase:"complete",result}));
  if(fs.existsSync(state+"/professional-maintenance-pending"))fs.unlinkSync(state+"/professional-maintenance-pending");
  return result;
 }
}
try{console.log(JSON.stringify({ok:true,data:execute(process.argv.slice(2))}));}
catch(error){console.log(JSON.stringify({ok:false,code:/^[A-Z0-9_]+$/.test(error.code||error.message)?error.code||error.message:"MAIL_MAINTENANCE_FAILED"}));process.exitCode=7;}
