"use strict";
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
function read(cfg){
 if(!cfg.professional_activation)return undefined;
 if(cfg.acceptance||cfg.private_activation||cfg.acceptance_private_listener)throw Error("MAIL_PROFESSIONAL_APPROVAL_MISMATCH");
 const ref=cfg.professional_activation;
 if(Object.keys(ref).sort().join(",")!=="file,sha256"||!path.isAbsolute(ref.file)||fs.realpathSync(ref.file)!==ref.file||!/^[a-f0-9]{64}$/.test(ref.sha256))throw Error("MAIL_PROFESSIONAL_APPROVAL_INVALID");
 const fd=fs.openSync(ref.file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
 try{const st=fs.fstatSync(fd);if(!st.isFile()||st.nlink!==1||![0,cfg.service.deployment.owner_uid].includes(st.uid)||(st.mode&0o222)||st.size>65536)throw Error("MAIL_PROFESSIONAL_APPROVAL_UNSAFE");const bytes=fs.readFileSync(fd);if(crypto.createHash("sha256").update(bytes).digest("hex")!==ref.sha256)throw Error("MAIL_PROFESSIONAL_APPROVAL_MISMATCH");return JSON.parse(bytes);}finally{fs.closeSync(fd);}
}
module.exports={read};
