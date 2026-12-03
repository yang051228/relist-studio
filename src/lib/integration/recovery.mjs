// Synthetic demo only. Never persist photos, credentials, or real customer data.
export const DEMO_STORAGE_KEY='kc-demo-onboarding-v1';
export const TTL=8*60*60*1000;
const details=x=>Object.fromEntries(Object.entries({brand:100,color:100,features:200,confirmedSize:30}).filter(([k])=>typeof x?.[k]==='string').map(([k,n])=>[k,x[k].slice(0,n)]));
const cleanMeasurements=m=>Object.fromEntries(['length','shoulder','chest','sleeve','waist','rise','thigh'].filter(k=>typeof m?.[k]==='number'||typeof m?.[k]==='string').map(k=>[k,String(m[k]).slice(0,12)]));
function cleanItem(x){
 const out={code:x.code,...details(x)};
 if(['상의','하의','외투','원피스'].includes(x.category))out.category=x.category;
 if(['S등급','우수','일반'].includes(x.grade))out.grade=x.grade;
 if(['필요','불필요'].includes(x.care))out.care=x.care;
 if(x.tag===true)out.tag=true;
 if(x.measurements&&typeof x.measurements==='object')out.measurements=cleanMeasurements(x.measurements);
 return out;
}
export function encodeDraft(value,now=Date.now()){
 const {session,category,grade,care,tag,measurements}=value;
 if(!session||session.box!=='99'||session.customer!=='C999')return null;
 const raw=JSON.stringify({version:1,expires:now+TTL,session:{box:'99',customer:'C999',items:session.items.map(cleanItem)},category,grade,care,tag:tag===true,measurements:cleanMeasurements(measurements),...details(value)});
 if(session.items.length>997||raw.length>10000000)throw Error('임시 저장 용량 초과');
 return raw;
}
export function decodeDraft(raw,now=Date.now()){
 try{if(!raw||raw.length>100000)return null;const d=JSON.parse(raw);
 if(d.version!==1||!Number.isFinite(d.expires)||d.expires<=now||d.expires>now+TTL||d.session?.box!=='99'||d.session?.customer!=='C999'||!Array.isArray(d.session.items)||d.session.items.length>997)return null;
 const codes=d.session.items.map(x=>x?.code);
 if(codes.some(c=>typeof c!=='string'||!/^99-C999-\d{3}$/.test(c)||Number(c.slice(-3))<3)||new Set(codes).size!==codes.length)return null;
 if(!['상의','하의','외투','원피스'].includes(d.category)||!['','S등급','우수','일반'].includes(d.grade)||!['','필요','불필요'].includes(d.care)||typeof d.tag!=='boolean'||!d.measurements||typeof d.measurements!=='object')return null;
 const allowed=['length','shoulder','chest','sleeve','waist','rise','thigh'];
 const measurements=Object.fromEntries(allowed.filter(k=>typeof d.measurements[k]==='string'&&d.measurements[k].length<=12).map(k=>[k,d.measurements[k]]));
 return {session:{box:'99',customer:'C999',items:d.session.items.map(cleanItem)},category:d.category,grade:d.grade,care:d.care,tag:d.tag,measurements,brand:'',color:'',features:'',confirmedSize:'',...details(d)};
 }catch{return null;}
}
export function createSnapshotCache(load,{ttl=60000,now=Date.now}={}){
 let value,expires=0,pending;
 return async function read(){
 if(value!==undefined&&now()<expires)return structuredClone(value);
 if(!pending)pending=Promise.resolve().then(load).then(v=>{value=structuredClone(v);expires=now()+ttl;return value;}).finally(()=>{pending=undefined;});
 return structuredClone(await pending);
 };
}
