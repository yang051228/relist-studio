'use client';
import {useState,useMemo,useRef,useEffect} from 'react';
import Link from 'next/link';
import {filterInventory} from '@/lib/integration/inventory.mjs';
import {normalizeProductCode} from '@/lib/integration/safety.mjs';
import {validateSalesPhotos} from '@/lib/integration/sales-selection.mjs';
import {optimizePhoto} from '@/lib/optimize-photo';
type Item={key:number;code:string;category:string;brand:string;grade:string;size:string;measurements:unknown[];status:string;saleStatus:string};
type Data={items:Item[];summary:{total:number;photos:number;matched:number;unmatched:number}};
const labels:Record<string,string>={matched:'사진 연결',missing:'사진 누락',ambiguous:'중복 확인',invalid:'번호 오류'};
const measurements=['상의 총장','어깨','가슴','팔길이','하의 총장','허리','밑위','허벅지'];
function eligible(item:Item,all:Item[]){
 const canonical=normalizeProductCode(item.code);
 return !!canonical&&item.status==='matched'&&item.saleStatus.trim()===''&&all.filter(x=>normalizeProductCode(x.code)===canonical).length===1;
}
function IdentificationPhoto({code}:{code:string}){
 const [url,setUrl]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const active=useRef<AbortController|null>(null),objectUrl=useRef('');
 useEffect(()=>()=>{active.current?.abort();if(objectUrl.current)URL.revokeObjectURL(objectUrl.current);},[]);
 async function load(){
  if(active.current||url)return;
  const abort=new AbortController();active.current=abort;setBusy(true);setError('');
  try{
   const canonical=normalizeProductCode(code);
   if(!canonical)throw Error('상품번호 확인 필요');
   const res=await fetch('/api/kidscloset/image?code='+encodeURIComponent(canonical),{credentials:'same-origin',cache:'no-store',signal:abort.signal});
   if(!res.ok)throw Error(res.status===404?'사진 조회 기능이 아직 활성화되지 않았습니다.':'사진을 불러오지 못했습니다. 잠시 후 다시 시도하세요.');
   const blob=await res.blob();
   if(!['image/jpeg','image/png','image/webp'].includes(blob.type)||blob.size<1||blob.size>8*1024*1024)throw Error('지원되지 않는 사진입니다.');
   if(!abort.signal.aborted){objectUrl.current=URL.createObjectURL(blob);setUrl(objectUrl.current);}
  }catch(e){if(!abort.signal.aborted)setError(e instanceof Error?e.message:'사진 조회 실패');}
  finally{active.current=null;if(!abort.signal.aborted)setBusy(false);}
 }
 return <div className="bg-slate-50 rounded-xl p-3 space-y-2">{url?<img src={url} alt={code+' 식별 사진'} className="max-h-96 w-full object-contain rounded-lg"/>:<button type="button" disabled={busy} onClick={()=>void load()} className="border rounded-lg bg-white p-2 disabled:opacity-50">{busy?'식별 사진 조회 중…':'식별 사진 보기'}</button>}{error&&<p role="alert" className="text-sm text-amber-800">{error}</p>}<p className="text-xs text-slate-500">식별용 원본 · 필요한 상품만 조회 · 판매용 사진과 별도</p></div>;
}
type CopyResult={title_candidates:string[];photo_captions:{image_index:number;headline:string;detail:string}[];full_post_text:string};
function CopyTest({code,photos,onBusy}:{code:string;photos:File[];onBusy:(v:boolean)=>void}){
 const [prepared,setPrepared]=useState(false),[running,setRunning]=useState(false),[attempted,setAttempted]=useState(false),[message,setMessage]=useState(''),[generated,setGenerated]=useState<CopyResult|null>(null);
 const lock=useRef(false);
 const [savedRevision,setSavedRevision]=useState<number|null>(null),[draftBusy,setDraftBusy]=useState(false);
 async function persist(save:boolean){
  if(lock.current||(save&&(!generated||savedRevision===null)))return;
  if(!save&&generated&&!window.confirm('현재 편집 내용을 저장된 내용으로 바꿀까요?'))return;
  lock.current=true;setDraftBusy(true);onBusy(true);setMessage('');
  try{
   const c=normalizeProductCode(code);if(!c)throw Error('상품번호 오류');
   const endpoint='/api/kidscloset/sales-copy';
   const res=await fetch(save?endpoint:endpoint+'?code='+encodeURIComponent(c),{method:save?'POST':'GET',credentials:'same-origin',cache:'no-store',...(save?{headers:{'Content-Type':'application/json'},body:JSON.stringify({code:c,revision:savedRevision,content:generated})}:{})});
   const b=await res.json();
   if(!res.ok||b.code!==c||!Number.isInteger(b.revision)||b.revision<0||(save&&b.revision!==(savedRevision??-1)+1)||(b.revision>0&&!b.content))throw Error(b.error||'콘텐츠 처리 실패');
   setSavedRevision(b.revision);if(!save&&b.content)setGenerated(b.content);setMessage(save?'저장 완료':b.content?'저장된 콘텐츠 조회 완료':'저장된 콘텐츠 없음');
  }catch(e){setSavedRevision(null);setMessage((e instanceof Error?e.message:'처리 실패')+' · 현재 문구를 복사한 뒤 다시 조회하세요.');}
  finally{lock.current=false;setDraftBusy(false);onBusy(false);}
 }
 useEffect(()=>{setPrepared(false);setMessage('');},[code,photos]);
 async function run(execute:boolean){
  if(lock.current||!photos.length||attempted||(execute&&!prepared))return;
  if(execute&&!window.confirm('이 상품의 판매용 사진을 Gemini에 전송하고 승인된 전체 테스트 1회를 사용합니다. 실패해도 자동 재시도하지 않습니다. 계속할까요?'))return;
  lock.current=true;setRunning(true);onBusy(true);setMessage('');
  if(execute)setAttempted(true);
  try{
   const canonical=normalizeProductCode(code);if(!canonical)throw Error('상품번호 오류');
   const form=new FormData();form.append('code',canonical);form.append('confirm','selected-sales-test');if(execute)form.append('execute','one-shot');photos.forEach(f=>form.append('photos',f));
   const res=await fetch('/api/kidscloset/copy-test',{method:'POST',body:form,credentials:'same-origin',cache:'no-store'});
   const body=await res.json();
   if(!res.ok)throw Error(typeof body.error==='string'?body.error:'요청 실패');
   if(execute){if(!body.success||body.code!==canonical||!body.generated)throw Error('응답 확인 필요');setGenerated(body.generated);setMessage('생성 완료 · 결과를 복사한 후 검수하세요.');}
   else{if(!body.prepared)throw Error('사전 검증 실패');setPrepared(true);setMessage('상품과 사진 검증 완료 · AI 호출 0회');}
  }catch(e){setMessage((e instanceof Error?e.message:'요청 실패')+(execute?' · 호출 기록 확인 전 재시도하지 마세요.':''));}
  finally{lock.current=false;setRunning(false);onBusy(false);}
 }
 const updateCaption=(idx:number,k:'headline'|'detail',v:string)=>setGenerated(old=>old?{...old,photo_captions:old.photo_captions.map((p,i)=>i===idx?{...p,[k]:v}:p)}:null);
 async function copy(value:string){try{await navigator.clipboard.writeText(value);setMessage('복사 완료');}catch{setMessage('복사 권한을 확인하거나 직접 선택해서 복사하세요.');}}
 return <section className="border border-emerald-200 rounded-xl p-4 space-y-3"><h3 className="font-semibold">판매 콘텐츠 관리</h3><div className="flex flex-wrap gap-2"><button type="button" disabled={running||draftBusy} onClick={()=>void persist(false)} className="border rounded p-2">저장 콘텐츠 불러오기</button><button type="button" disabled={running||draftBusy||!generated||savedRevision===null} onClick={()=>void persist(true)} className="border rounded p-2 disabled:opacity-40">편집 콘텐츠 저장</button><button type="button" disabled={running||draftBusy||!!generated||savedRevision!==0||!photos.length} onClick={()=>setGenerated({title_candidates:['','',''],photo_captions:photos.map((_,image_index)=>({image_index,headline:'',detail:''})),full_post_text:''})} className="border rounded p-2 disabled:opacity-40">직접 작성</button></div><p className="text-xs text-slate-600">AI 테스트를 실행할 때만 사진과 상품 정보를 Gemini로 전송합니다. 저장 버튼을 눌러야 문구가 보존되며 자동 게시·재시도는 하지 않습니다. 저장된 사진별 문구는 기존 사진 순서에 맞춰 검수하세요.</p><div className="flex flex-wrap gap-2"><button type="button" disabled={running||draftBusy||attempted||!photos.length} onClick={()=>void run(false)} className="border rounded p-2 disabled:opacity-40">상품 및 사진 사전 검증</button><button type="button" disabled={running||draftBusy||attempted||!prepared} onClick={()=>void run(true)} className="bg-emerald-800 text-white rounded p-2 disabled:opacity-40">AI 생성 테스트 1회 실행</button></div>{running&&<p role="status">처리 중…</p>}{message&&<p role="status" className="text-sm">{message}</p>}{generated&&<div className="space-y-4"><h4 className="font-bold">상품명 후보</h4>{generated.title_candidates.map((v,i)=><div key={i} className="flex gap-2"><input disabled={draftBusy} aria-label={'상품명 후보 '+(i+1)} className="border rounded p-2 flex-1 min-w-0" value={v} onChange={e=>setGenerated(old=>old?{...old,title_candidates:old.title_candidates.map((t,j)=>j===i?e.target.value:t)}:null)}/><button type="button" onClick={()=>void copy(v)}>복사</button></div>)}<h4 className="font-bold">사진별 PR 문구</h4>{generated.photo_captions.map((p,i)=><div key={p.image_index} className="border rounded p-2 space-y-2"><p className="text-sm">사진 {p.image_index+1} · {photos[p.image_index]?.name}</p>{(['headline','detail'] as const).map(k=><div key={k} className="flex gap-2"><input disabled={draftBusy} aria-label={'사진 '+(p.image_index+1)+' '+k} maxLength={24} className="border rounded p-2 flex-1 min-w-0" value={p[k]} onChange={e=>updateCaption(i,k,e.target.value)}/><button type="button" onClick={()=>void copy(p[k])}>복사</button></div>)}</div>)}<h4 className="font-bold">인스타그램 게시글</h4><textarea disabled={draftBusy} aria-label="인스타그램 게시글" rows={14} className="border rounded p-3 w-full" value={generated.full_post_text} onChange={e=>setGenerated(old=>old?{...old,full_post_text:e.target.value}:null)}/><button type="button" className="border rounded p-2" onClick={()=>void copy(generated.full_post_text)}>게시글 복사</button></div>}</section>;
}
export default function Inventory(){
 const [data,setData]=useState<Data|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[query,setQuery]=useState(''),[status,setStatus]=useState('all'),[sale,setSale]=useState('all'),[page,setPage]=useState(1),[detail,setDetail]=useState<Item|null>(null);
 const [selected,setSelected]=useState<string[]>([]),[onlySelected,setOnlySelected]=useState(false),[draft,setDraft]=useState<Item|null>(null),[photos,setPhotos]=useState<File[]>([]),[photoBusy,setPhotoBusy]=useState(false),[notice,setNotice]=useState('');
 const [copyBusy,setCopyBusy]=useState(false);
 const [queueMode,setQueueMode]=useState<'unknown'|'shared'|'local'|'error'>('unknown');
 const [queueBusy,setQueueBusy]=useState(false);
 const queueLock=useRef(false);
 const parseQueue=(body:unknown):string[]=>{const codes=(body as {codes?:unknown})?.codes;if(!Array.isArray(codes)||codes.length>30||!codes.every(c=>typeof c==='string'&&normalizeProductCode(c)===c)||new Set(codes).size!==codes.length)throw Error('공유 목록 응답 오류');return codes;};
 async function refreshQueue(){
  if(queueLock.current)return;queueLock.current=true;setQueueBusy(true);
  try{const res=await fetch('/api/kidscloset/sales-queue',{credentials:'same-origin',cache:'no-store'});if(res.status===404){setQueueMode('local');setSelected([]);return;}if(!res.ok)throw Error('공유 목록을 불러오지 못했습니다.');const nextCodes=parseQueue(await res.json());setSelected(nextCodes);setQueueMode('shared');if(draft&&!nextCodes.includes(normalizeProductCode(draft.code)??draft.code)){setDraft(null);setPhotos([]);}}
  catch(e){setQueueMode('error');setNotice(e instanceof Error?e.message:'공유 목록 조회 실패');}
  finally{queueLock.current=false;setQueueBusy(false);}
 }
 const photoTask=useRef(false);
 const active=useRef(false),controller=useRef<AbortController|null>(null),last=useRef(0);
 useEffect(()=>()=>controller.current?.abort(),[]);
 async function load(){
  if(active.current||Date.now()-last.current<60000)return;
  active.current=true;last.current=Date.now();setBusy(true);setError('');
  const abort=new AbortController();controller.current=abort;
  try{
   const res=await fetch('/api/kidscloset/inventory',{cache:'no-store',credentials:'same-origin',signal:abort.signal});
   if(!res.ok)throw Error(res.status===401?'로그인이 필요합니다.':res.status===403?'재고 조회 권한이 없습니다.':res.status===404?'현재 환경에서는 실제 재고 조회가 비활성화되어 있습니다.':'재고를 조회하지 못했습니다. 1분 후 다시 시도해 주세요.');
   const next=await res.json() as Data;
   if(!Array.isArray(next.items)||!next.summary)throw Error('잘못된 재고 응답입니다.');
   if(!abort.signal.aborted){setData(next);setPage(1);setDetail(null);setDraft(null);setPhotos([]);await refreshQueue();}
  }catch(e){if(!abort.signal.aborted){setError(e instanceof Error?e.message:'조회 실패');setData(null);setSelected([]);setDetail(null);setDraft(null);setPhotos([]);}}
  finally{active.current=false;controller.current=null;if(!abort.signal.aborted)setBusy(false);}
 }
 const queue=(data?.items??[]).filter(i=>selected.includes(normalizeProductCode(i.code)??i.code)&&eligible(i,data?.items??[]));
 const staleCodes=selected.filter(c=>!queue.some(i=>(normalizeProductCode(i.code)??i.code)===c));
 async function removeStale(code:string){
  if(busy||copyBusy||photoTask.current||queueLock.current||queueMode==='unknown'||queueMode==='error'||!staleCodes.includes(code))return;
  if(queueMode==='local'){setSelected(old=>old.filter(c=>c!==code));return;}
  queueLock.current=true;setQueueBusy(true);setNotice('');
  try{const res=await fetch('/api/kidscloset/sales-queue',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'remove',code})});const body=await res.json();if(!res.ok)throw Error(body.error||'목록 변경 실패');setSelected(parseQueue(body));if(normalizeProductCode(draft?.code??'')===code){setDraft(null);setPhotos([]);}}
  catch(e){setQueueMode('error');setNotice((e instanceof Error?e.message:'목록 변경 실패')+' · 공유 목록을 다시 조회하세요.');}
  finally{queueLock.current=false;setQueueBusy(false);}
 }

 async function toggle(item:Item){
  if(busy||copyBusy||photoTask.current||queueLock.current||queueMode==='unknown'||queueMode==='error')return;
  if(queueMode==='shared'){
   const code=normalizeProductCode(item.code);if(!code)return;
   const removing=selected.includes(code);if(!removing&&!eligible(item,data?.items??[])){setNotice('판매 상태, 상품번호 및 사진 연결을 확인하세요.');return;}
   queueLock.current=true;setQueueBusy(true);setNotice('');
   try{const res=await fetch('/api/kidscloset/sales-queue',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:removing?'remove':'select',code})});const body=await res.json();if(!res.ok)throw Error(body.error||'목록 변경 실패');setSelected(parseQueue(body));if(removing&&normalizeProductCode(draft?.code??'')===code){setDraft(null);setPhotos([]);}}
   catch(e){setQueueMode('error');setNotice((e instanceof Error?e.message:'목록 변경 실패')+' · 공유 목록을 다시 조회하세요.');}
   finally{queueLock.current=false;setQueueBusy(false);}return;
  }
  if(selected.includes(normalizeProductCode(item.code)??item.code)){setSelected(old=>old.filter(c=>c!==(normalizeProductCode(item.code)??item.code)));if(draft?.code===item.code){setDraft(null);setPhotos([]);}return;}
  if(!eligible(item,data?.items??[])){setNotice('판매 상태, 상품번호 및 사진 연결을 먼저 확인하세요.');return;}
  if(selected.length>=30){setNotice('최대 30개까지 선별할 수 있습니다.');return;}
  setSelected(old=>[...old,normalizeProductCode(item.code)??item.code]);setNotice('');
 }
 const items=useMemo(()=> (data?.items??[]).filter(i=>!onlySelected||selected.includes(normalizeProductCode(i.code)??i.code)).filter(i=>sale==='all'||(sale==='sold'?i.saleStatus.trim()==='판매완료':i.saleStatus.trim()!=='판매완료')),[data,sale,onlySelected,selected]);
 const result=filterInventory(items,{query,status,page,pageSize:24});
 const [cooldown,setCooldown]=useState(0);
 useEffect(()=>{const timer=setInterval(()=>setCooldown(Math.max(0,Math.ceil((last.current+60000-Date.now())/1000))),1000);return()=>clearInterval(timer);},[]);
 return <section className="max-w-6xl mx-auto px-4 py-8 space-y-6">
 <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-semibold text-emerald-700">KIDS CLOSET · 읽기 전용 Preview</p><h1 className="text-3xl font-bold mt-2">재고 관리</h1><p className="text-sm text-slate-600 mt-2">운영 시트와 식별 사진 파일의 연결 현황을 확인하세요.</p></div><button type="button" disabled={busy||photoBusy||copyBusy||cooldown>0} onClick={()=>{setCooldown(60);void load()}} className="rounded-lg bg-emerald-800 text-white px-5 py-3 font-semibold disabled:opacity-50">{busy?'재고 조회 중…':cooldown>0?'다시 조회 '+cooldown+'초':data?'재고 새로고침':'실제 재고 불러오기'}</button></header>
 <Link href="/kidscloset/onboarding" className="inline-block rounded-lg border border-emerald-800 text-emerald-800 px-4 py-2 font-semibold">신규 상품 온보딩</Link>
 <p className="text-xs text-slate-500">수동 조회 · 원본 시트 변경 없음 · AI는 명시적 1회 테스트만 · 사진 파일명 기준 매칭</p>
 {error&&<div role="alert" className="p-4 border border-red-200 rounded-xl text-red-800 bg-red-50">{error} <Link href="/login" className="underline">로그인</Link>{data&&<p>이전에 조회한 결과가 표시됩니다.</p>}</div>}
 {!data&&<div className="rounded-xl border bg-white p-12 text-center text-slate-600">{busy?'실제 재고와 사진 목록을 확인하고 있습니다.':'위 버튼을 눌러 실제 재고를 불러오세요.'}</div>}
 {data&&<>
 <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[['전체 등록 상품',data.summary.total],['식별 사진 파일',data.summary.photos],['사진 연결',data.summary.matched],['연결 확인 필요',data.summary.total-data.summary.matched]].map(([label,value])=><div key={label} className="bg-white border border-slate-200 rounded-xl p-4"><p className="text-sm text-slate-600">{label}</p><p className="text-3xl font-bold mt-2">{value}</p></div>)}</div>
 <div className="flex flex-wrap gap-3"><input aria-label="재고 검색" placeholder="상품번호, 브랜드, 카테고리, 사이즈" className="flex-1 min-w-52 border rounded-lg bg-white px-3 py-2" value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}}/><select aria-label="사진 상태" className="border rounded-lg bg-white p-2" value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="all">사진 상태 전체</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><select aria-label="판매 상태" className="border rounded-lg bg-white p-2" value={sale} onChange={e=>{setSale(e.target.value);setPage(1)}}><option value="all">판매 상태 전체</option><option value="sold">판매완료</option><option value="other">판매완료 기록 없음</option></select></div>
 <div className="flex flex-wrap gap-2 items-center"><button type="button" aria-pressed={!onlySelected} onClick={()=>{setOnlySelected(false);setPage(1);setStatus('all');setSale('all');setQuery('')}} className="border rounded-lg p-2">전체 재고</button><button type="button" aria-pressed={onlySelected} onClick={()=>{setOnlySelected(true);setPage(1);setStatus('all');setSale('all');setQuery('')}} className="border rounded-lg p-2">판매 준비 목록 ({selected.length})</button><span className="text-xs text-slate-500">{queueMode==='shared'?'운영진 공통 목록 · 서버 저장':queueMode==='local'?'공유 기능 비활성화 · 현재 화면에서만 유지':queueMode==='error'?'공유 목록 확인 필요':'공유 목록 조회 대기'} · 판매 상태가 비어 있고 사진이 연결된 상품만 선별 가능.</span></div>
 <button type="button" disabled={busy||queueBusy||copyBusy||photoBusy} onClick={()=>void refreshQueue()} className="border rounded p-2 disabled:opacity-40">{queueBusy?'목록 조회 중…':'판매 준비 목록 새로고침'}</button>{staleCodes.length>0&&<section className="border border-amber-200 rounded p-3 space-y-2"><h3 className="font-semibold">재확인이 필요한 선별 상품 ({staleCodes.length})</h3><p className="text-sm">판매 상태, 사진 연결 또는 재고 기록이 변경되었습니다. 목록에서 제외해도 저장한 판매 문구는 보존됩니다.</p>{staleCodes.map(code=><div key={code} className="flex items-center gap-3"><span>{code}</span><button type="button" disabled={busy||queueBusy||copyBusy||photoBusy||queueMode==='error'||queueMode==='unknown'} onClick={()=>void removeStale(code)} className="border rounded p-2 disabled:opacity-40">목록에서 제외</button></div>)}</section>}
 {notice&&<p role="status" className="text-sm text-amber-800">{notice}</p>}
 {draft&&<section className="border bg-white rounded-xl p-5 space-y-3"><h2 className="font-bold">{draft.code} · 판매용 사진 준비</h2><p className="text-sm">식별 사진과 별도로 판매용 사진을 1~4장 선택하세요. 원본 15MiB 이하, 압축 후 장당 1MiB 이하. 사전 검증 및 명시적 AI 테스트 실행 때만 사진을 서버에 전송합니다.</p><input aria-label="판매용 사진 선택" type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={photoBusy||copyBusy||busy} onChange={async e=>{if(photoTask.current)return;const files=Array.from(e.target.files??[]);setPhotos([]);if(!files.length)return;photoTask.current=true;setPhotoBusy(true);try{if(files.length>4||files.some(f=>!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size<1||f.size>15*1024*1024))throw Error('사진 1~4장, 장당 15MiB 이하의 JPEG/PNG/WebP만 허용합니다.');const next:File[]=[];for(const f of files)next.push(await optimizePhoto(f));validateSalesPhotos(next);setPhotos(next);setNotice('');}catch(e){setNotice(e instanceof Error?e.message:'사진 준비 실패');}finally{photoTask.current=false;setPhotoBusy(false);}}}/><p role="status">{photoBusy?'사진 압축 중…':photos.length?'판매용 사진 '+photos.length+'장 준비 완료':'사진 선택 대기'}</p><ul className="text-sm">{photos.map((f,i)=><li key={i}>{f.name} · {Math.ceil(f.size/1024)} KiB</li>)}</ul><button type="button" disabled={photoBusy||copyBusy} onClick={()=>{setDraft(null);setPhotos([])}} className="border rounded p-2">사진 준비 닫기</button><CopyTest key={draft.code} code={draft.code} photos={photos} onBusy={setCopyBusy}/></section>}
 <p className="text-sm text-slate-600">검색 결과 {result.total}개</p>
 <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">{result.items.map((item:Item)=><button type="button" key={item.key} onClick={()=>setDetail(item)} className="bg-white border border-slate-200 hover:border-emerald-600 rounded-xl p-4 text-left space-y-2"><div className="flex justify-between gap-2 text-xs"><span className={item.status==='matched'?'text-emerald-700':'text-amber-800'}>{labels[item.status]??item.status}</span><span className="text-slate-500">{item.saleStatus||'판매완료 기록 없음'}</span></div><p className="font-mono text-xs text-slate-600">{item.code}</p><h2 className="font-semibold">{item.category||'미분류'}</h2><p className="text-sm">{item.brand||'브랜드 미입력'}</p><p className="text-xs text-slate-600">등급 {item.grade||'미입력'} · 사이즈 {item.size||'미입력'}</p><p className="text-xs text-slate-500">상품 상세에서 식별 사진을 확인하세요.</p>{selected.includes(normalizeProductCode(item.code)??item.code)&&<p className="text-xs font-bold text-emerald-800">판매 대상 선별됨</p>}</button>)}</div>
 {!result.total&&<p className="text-center p-8">검색 결과가 없습니다.</p>}
 <div className="flex items-center justify-center gap-4"><button className="border rounded px-3 py-2 disabled:opacity-40" disabled={result.page<=1} onClick={()=>setPage(result.page-1)}>이전</button><span>{result.page} / {result.pages}</span><button className="border rounded px-3 py-2 disabled:opacity-40" disabled={result.page>=result.pages} onClick={()=>setPage(result.page+1)}>다음</button></div>
 {detail&&<section role="dialog" aria-label="상품 상세" className="border bg-white rounded-xl p-5 space-y-3"><button type="button" onClick={()=>setDetail(null)} className="float-right underline">닫기</button><h2 className="font-bold text-xl">{detail.code}</h2><p>{detail.brand} · {detail.category} · {detail.grade} · {detail.size||'사이즈 미입력'}</p><p>{labels[detail.status]} · {detail.saleStatus||'판매완료 기록 없음'}</p>{detail.status==='matched'&&<IdentificationPhoto key={detail.code} code={detail.code}/>}<dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">{measurements.map((name,i)=><div key={name} className="bg-slate-50 rounded p-2"><dt className="text-xs text-slate-600">{name}</dt><dd>{detail.measurements[i]==null||detail.measurements[i]===''?'미입력':String(detail.measurements[i])}</dd></div>)}</dl><p className="text-xs text-slate-500">원본 재고 기록 그대로 표시 · 판매 대상으로 선별한 뒤 판매용 사진과 콘텐츠를 관리할 수 있습니다.</p><div className="flex flex-wrap gap-2"><button type="button" className="border rounded p-2 disabled:opacity-40" disabled={busy||photoBusy||copyBusy||queueBusy||queueMode==='unknown'||queueMode==='error'||(!selected.includes(normalizeProductCode(detail.code)??detail.code)&&!eligible(detail,data.items))} onClick={()=>void toggle(detail)}>{selected.includes(normalizeProductCode(detail.code)??detail.code)?'판매 대상 취소':'판매 대상으로 선별'}</button><button type="button" className="border rounded p-2 disabled:opacity-40" disabled={busy||photoBusy||copyBusy||queueBusy||queueMode==='error'||queueMode==='unknown'||!queue.some(i=>i.code===detail.code)} onClick={()=>{setDraft(detail);setPhotos([]);setDetail(null);setNotice('')}}>판매용 사진 준비</button></div></section>}
 </>}
 </section>;
}
