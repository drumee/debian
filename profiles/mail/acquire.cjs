"use strict";
process.umask(0o077);
// Explicit local qualification acquisition; no publication or registry fallback.
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto"), { execFileSync } = require("node:child_process");
const receipt = require("./infra-source-lock.json"), archive = path.resolve(process.argv[2]);
const data = fs.readFileSync(archive);
if (crypto.createHash("sha256").update(data).digest("hex") !== receipt.sha256 || "sha512-" + crypto.createHash("sha512").update(data).digest("base64") !== receipt.integrity) throw Error("MAIL_ARCHIVE_INTEGRITY_MISMATCH");
const cache=path.join(__dirname,".cache"),consumer=path.join(cache,"consumer"),verify=require("./consumer.cjs").verify;
fs.mkdirSync(cache,{recursive:true,mode:0o700});
const cacheStat=fs.lstatSync(cache);
if(!cacheStat.isDirectory()||cacheStat.isSymbolicLink()||cacheStat.uid!==process.getuid()||(cacheStat.mode&0o077))throw Error("MAIL_ACQUISITION_PATH_UNSAFE");
if(fs.existsSync(consumer)&&fs.lstatSync(consumer).isSymbolicLink())throw Error("MAIL_INSTALLED_MEMBER_UNSAFE");
if(fs.existsSync(consumer)){
  // Never overlay an existing SDK or manufacture approval for its bytes.
  verify(path.join(consumer,"node_modules/@drumee/infra-layer"),receipt);
  console.log(JSON.stringify({acquired:false,already_installed:true,source:receipt.revision,sha256:receipt.sha256,published:false}));
}else{
  const stage=path.join(cache,"consumer-stage-"+crypto.randomUUID());fs.mkdirSync(stage,{mode:0o700});
  fs.writeFileSync(path.join(stage,"package.json"),JSON.stringify({private:true,dependencies:{"@drumee/infra-layer":"file:"+archive}}),{mode:0o600});
  execFileSync("npm",["install","--offline","--ignore-scripts","--no-audit","--no-fund","--cache",path.join(cache,"npm-cache")],{cwd:stage,stdio:"pipe"});
  verify(path.join(stage,"node_modules/@drumee/infra-layer"),receipt);
  // Atomic no-replace promotion; an interrupted/failed private stage is retained.
  const code="import ctypes,os,sys;c=ctypes.CDLL(None,use_errno=True);r=c.renameat2(-100,os.fsencode(sys.argv[1]),-100,os.fsencode(sys.argv[2]),1);e=ctypes.get_errno();\nif r:\n if e==17:sys.exit(17)\n raise OSError(e,os.strerror(e))\nf=os.open(sys.argv[3],os.O_RDONLY|os.O_DIRECTORY);os.fsync(f);os.close(f)";
  try{execFileSync("/usr/bin/python3",["-I","-c",code,stage,consumer,cache],{stdio:"pipe"});}
  catch(error){if(error.status!==17)throw error;verify(path.join(consumer,"node_modules/@drumee/infra-layer"),receipt);}
  verify(path.join(consumer,"node_modules/@drumee/infra-layer"),receipt);
  console.log(JSON.stringify({acquired:true,source:receipt.revision,sha256:receipt.sha256,published:false}));
}
