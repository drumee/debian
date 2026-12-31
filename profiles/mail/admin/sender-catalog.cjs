"use strict";
// Internal phase of the existing SQLite operation, never an independent CLI.
const fs=require("node:fs"),crypto=require("node:crypto"),cp=require("node:child_process");
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const hash=v=>crypto.createHash("sha256").update(typeof v==="string"||Buffer.isBuffer(v)?v:JSON.stringify(canonical(v))).digest("hex");
const api={phase:()=>{},apply,plan};module.exports=api;
function plan(M,F,cfg,input){
 if(!Array.isArray(input.catalog))throw Error("MAIL_SENDER_CATALOG_INVALID");
 if(input.new_key_file){
  let key;try{key=crypto.createPrivateKey(F.read(input.new_key_file,true));}catch{throw Error("MAIL_DKIM_KEY_INVALID");}
  if(key.asymmetricKeyType!=="rsa"||key.asymmetricKeyDetails.modulusLength<2048)throw Error("MAIL_DKIM_KEY_INVALID");
 }
 const material=input.catalog.filter(d=>!d.deleted).map(d=>{
  const existing=cfg.secret_sources.find(s=>s.ref===d.key_ref),key_file=existing?.file||(d.domain===input.domain?input.new_key_file:null);
  if(!key_file)throw Error("MAIL_DOMAIN_KEY_INVALID");return {...d,key_file};
 });
 const root=cfg.service.deployment.root,registry=JSON.parse(F.read(root+"/durable/registry/public/current.json",true));
 const previous=M.planMailService(cfg.service,{registry,secret_sources:cfg.secret_sources}),next=M.planMailSenderCatalog(previous,material);
 if(!next.applicable)throw Error("MAIL_SENDER_CATALOG_INVALID");return {previous,next};
}
function apply(M,F,configFile,input){
 const read=p=>JSON.parse(F.read(p,true)),cfg=read(configFile),root=cfg.service.deployment.root,state=root+"/durable/operator-state";
 if(!/^[a-f0-9-]{36}$/.test(input.operation_id)||!Array.isArray(input.catalog)||!Array.isArray(input.previous_catalog))throw Error("MAIL_USAGE");
 const id=input.operation_id,file=state+"/sender-catalog-"+id+".json",source=input.new_key_file;
 const intent={operation_id:id,catalog:input.catalog,previous_catalog:input.previous_catalog,new_key_file:source||null,new_key_sha256:source?hash(F.read(source,true)):null};
 let j=fs.existsSync(file)?read(file):null;
 if(j&&j.intent_sha256!==hash(intent))throw Error("MAIL_REQUEST_CONFLICT");
 const barrier=state+"/professional-maintenance-pending";
 function releaseBarrier(){
  if(!fs.existsSync(barrier))return;
  if(read(barrier).id!==id)throw Error("MAIL_RECOVERY_REQUIRED");
  fs.unlinkSync(barrier);const fd=fs.openSync(state,"r");try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 }
 if(j?.phase==="complete"){releaseBarrier();return j.result;}
 const load=()=>read(root+"/candidates/"+F.read(state+"/runtime-revision").toString().trim()+"/prepared.json");
 let current=load();
 const context=p=>({authorized:true,acceptance:cfg.acceptance,activation:require("../private-activation.cjs").read(cfg),professional:p.professional_activation||require("../professional-activation.cjs").read(cfg),maintenance_id:id});
 if(!j){
  M.operateMailService(current,"preflight",context(current));
  const actual=(cfg.service.sender_domains||[]).map(domain=>{const key=cfg.service.dkim.find(k=>k.domain===domain),s=cfg.service.domain_states?.find(d=>d.domain===domain)||{enabled:true,deleted:false};return {domain,enabled:s.enabled,deleted:s.deleted,selector:key.selector,key_ref:key.key_ref};}).sort((a,b)=>a.domain.localeCompare(b.domain));
  const expected=input.previous_catalog.filter(d=>!d.deleted).sort((a,b)=>a.domain.localeCompare(b.domain));
  if(hash(actual)!==hash(expected))throw Error("MAIL_INTEGRITY_FAILURE");
  const {next}=plan(M,F,cfg,input);
  j={id,intent_sha256:hash(intent),phase:"prepared",previous:current,previous_config:cfg,next_revision:next.revision,next_config:{...cfg,service:next.spec,secret_sources:next.secret_sources}};
  F.atomic(file,JSON.stringify(j));api.phase("catalog-prepared");
 }
 if(fs.existsSync(barrier)&&read(barrier).id!==id)throw Error("MAIL_RECOVERY_REQUIRED");
 F.atomic(barrier,JSON.stringify({id}));
 if(j.phase==="prepared"){
  current=load();
  if(current.revision!==j.next_revision){
   if(current.revision!==j.previous.revision)throw Error("MAIL_RECOVERY_REQUIRED");
   M.operateMailService(current,"stop",context(current));api.phase("catalog-stopped");
   const transitionFile=state+"/domain-transition.json",native=fs.existsSync(transitionFile)?read(transitionFile):null;
   if(native&&native.phase!=="completed"){
    if(native.from!==j.previous.revision||native.to!==j.next_revision)throw Error("MAIL_RECOVERY_REQUIRED");
    const decision=fs.existsSync(root+"/candidates/"+j.next_revision+"/prepared.json")?"commit":"rollback";
    current=M.recoverMailDomainChange(j.previous,decision,context(j.previous));
   }
   if(current.revision!==j.next_revision){
    const registry=read(root+"/durable/registry/public/current.json"),previous=M.planMailService(j.previous_config.service,{registry,secret_sources:j.previous_config.secret_sources});
    // Derived registry domain/state fields are regenerated from the new transport.
    const clean=structuredClone(registry);delete clean.domains;delete clean.sender_domains;delete clean.domain_states;
    const planned=M.planMailService(j.next_config.service,{registry:clean,secret_sources:j.next_config.secret_sources});
    current=M.changeMailDomains(current,previous,planned,context(current));
   }
  }
  j.phase="committed";F.atomic(file,JSON.stringify(j));api.phase("catalog-native-committed");
 }
 current=load();if(current.revision!==j.next_revision)throw Error("MAIL_RECOVERY_REQUIRED");
 const updated=structuredClone(j.next_config);
 if(current.professional_activation){
  const receipt=state+"/professional-approval-"+current.revision+".json",bytes=JSON.stringify(current.professional_activation);F.atomic(receipt,bytes,0o400);updated.professional_activation={file:receipt,sha256:hash(bytes)};
 }
 F.atomic(configFile,JSON.stringify(updated));api.phase("catalog-config-committed");
 M.operateMailService(current,"start",context(current));
 const until=Date.now()+60000;let ready=false;
 while(Date.now()<until&&!ready){
  const r=cp.spawnSync("/usr/bin/docker",["inspect",...Object.keys(current.compose.services).map(k=>current.project+"-"+k+"-1")],{encoding:"utf8",timeout:10000});
  ready=r.status===0&&JSON.parse(r.stdout).every(c=>c.State.Running&&!c.State.Paused&&(!c.State.Health||c.State.Health.Status==="healthy"));
  if(!ready)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,200);
 }
 if(!ready)throw Error("MAIL_SERVICE_NOT_READY");
 j.phase="complete";j.result={revision:current.revision,cold_maintenance:true,queue_retained:true,images_rebuilt:false};F.atomic(file,JSON.stringify(j));
 api.phase("catalog-receipt-committed");releaseBarrier();api.phase("catalog-complete");return j.result;
}
