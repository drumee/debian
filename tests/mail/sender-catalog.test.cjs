'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const backend=require('../../profiles/mail/admin/sender-catalog.cjs');
for(const phase of ['catalog-prepared','catalog-stopped','catalog-native-committed','catalog-config-committed','catalog-receipt-committed','catalog-complete'])test('catalog replay after interruption at '+phase,()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mail08-catalog-')),state=root+'/durable/operator-state',config=root+'/configuration.json',id='11111111-1111-4111-8111-111111111111';let stopped=0,started=0,changed=0;
 const a='a'.repeat(64),b='b'.repeat(64),write=(p,v)=>{fs.mkdirSync(path.dirname(p),{recursive:true,mode:0o700});fs.writeFileSync(p,typeof v==='string'?v:JSON.stringify(v),{mode:0o600});};
 const current={root,revision:a,compose:{services:{postfix:{}}},project:'synthetic-owned'};
 write(state+'/runtime-revision',a);write(root+'/candidates/'+a+'/prepared.json',current);write(root+'/durable/registry/public/current.json',{generation:1,mailboxes:[],aliases:[],accounts:[]});write(config,{acceptance:true,service:{deployment:{root},domains:[],dkim:[]},secret_sources:[]});
 const F={read:p=>fs.readFileSync(p),atomic:write};const next={applicable:true,revision:b,spec:{deployment:{root},domains:[],sender_domains:[],dkim:[]},secret_sources:[]};
 const M={planMailService:(spec,args)=>({...next,spec,...args}),planMailSenderCatalog:()=>next,operateMailService:(p,op)=>{if(op==='stop')stopped++;if(op==='start')started++;},changeMailDomains:()=>{changed++;const p={...current,revision:b};write(root+'/candidates/'+b+'/prepared.json',p);write(state+'/runtime-revision',b);return p;}};
 const input={operation_id:id,catalog:[],previous_catalog:[],domain:'synthetic.test'},spawn=cp.spawnSync;let interrupted=false;
 backend.phase=name=>{if(name===phase&&!interrupted){interrupted=true;throw Error('LAB_POWER_LOSS');}};
 cp.spawnSync=()=>({status:0,stdout:JSON.stringify([{State:{Running:true,Paused:false}}])});
 try{
  assert.throws(()=>backend.apply(M,F,config,input),/LAB_POWER_LOSS/);assert.equal(interrupted,true);
  backend.phase=()=>{};const result=backend.apply(M,F,config,input);assert.equal(result.revision,b);assert.equal(changed,1);assert.equal(fs.existsSync(state+'/professional-maintenance-pending'),false);assert.equal(JSON.parse(fs.readFileSync(state+'/sender-catalog-'+id+'.json')).phase,'complete');
  const counts=[stopped,started,changed];assert.deepEqual(backend.apply(M,F,config,input),result);assert.deepEqual([stopped,started,changed],counts);
  write(state+'/professional-maintenance-pending',{id:'22222222-2222-4222-8222-222222222222'});
  assert.throws(()=>backend.apply(M,F,config,input),/MAIL_RECOVERY_REQUIRED/);
  assert.equal(JSON.parse(fs.readFileSync(state+'/professional-maintenance-pending')).id,'22222222-2222-4222-8222-222222222222');
 }finally{backend.phase=()=>{};cp.spawnSync=spawn;fs.rmSync(root,{recursive:true});}
});
