'use client';
import {useState,useRef,useEffect} from 'react';
import Link from 'next/link';
import {measurementKeys} from '@/lib/integration/onboarding.mjs';
import {recommendSize} from '@/lib/kidscloset-size';
import {optimizePhoto} from '@/lib/optimize-photo';
const names:Record<string,string>={length:'총장',shoulder:'어깨',chest:'가슴',sleeve:'팔길이',waist:'허리',rise:'밑위',thigh:'허벅지'};
type Plan={code:string;photoFilename:string;cells:Record<string,string|number>;reserved:false;written:false};
const field='block border border-slate-300 rounded-lg p-2 w-full bg-white';
export default function Onboarding(){
 const [box,setBox]=useState(''),[customer,setCustomer]=useState(''),[started,setStarted]=useState(false);
 const [category,setCategory]=useState('상의'),[brand,setBrand]=useState(''),[description,setDescription]=useState(''),[grade,setGrade]=useState(''),[care,setCare]=useState(''),[tag,setTag]=useState(false);
 const [measurements,setMeasurements]=useState<Record<string,string>>({}),[size,setSize]=useState(''),[photo,setPhoto]=useState<File|null>(null),[photoUrl,setPhotoUrl]=useState(''),[photoKey,setPhotoKey]=useState(0);
 const [busy,setBusy]=useState(false),[plan,setPlan]=useState<Plan|null>(null),[error,setError]=useState('');
 const lock=useRef(false);
 const keys=measurementKeys[category as keyof typeof measurementKeys] as string[];
 const recommended=keys.every(k=>Number(measurements[k])>0)?recommendSize(category,measurements):null;
 useEffect(()=>{if(!photo){setPhotoUrl('');return;}const url=URL.createObjectURL(photo);setPhotoUrl(url);return()=>URL.revokeObjectURL(url);},[photo]);
 function invalidate(){setPlan(null);setError('');}
 async function prepare(){
  if(lock.current||!photo)return;
  lock.current=true;setBusy(true);invalidate();
  try{
   const form=new FormData();
   form.append('draft',JSON.stringify({box,customer,draft:{category,grade,care,tag,measurements},confirmedSize:size,brand,description}));
   form.append('photo',photo);
   const res=await fetch('/api/kidscloset/onboarding-plan',{method:'POST',credentials:'same-origin',cache:'no-store',body:form});
   const body=await res.json();
   if(!res.ok)throw Error(body.error||'등록 준비 실패');
   if(body.written!==false||body.reserved!==false||typeof body.code!=='string'||!body.cells)throw Error('등록 준비 응답을 확인하세요.');
   setPlan(body);
  }catch(e){setError(e instanceof Error?e.message:'등록 준비 실패');}
  finally{lock.current=false;setBusy(false);}
 }
 function clear(){setPhoto(null);setPhotoKey(k=>k+1);setCategory('상의');setBrand('');setDescription('');setGrade('');setCare('');setTag(false);setMeasurements({});setSize('');invalidate();}
 return <section className="max-w-2xl mx-auto p-5 space-y-5">
 <header className="space-y-2"><p className="text-xs font-semibold text-emerald-800">KIDS CLOSET · 읽기 전용 Preview</p><h1 className="text-2xl font-bold">신규 상품 온보딩</h1><p className="text-sm text-slate-600">기존 재고와 사진 파일을 확인해 등록 후보를 생성합니다. 아직 실제 등록 또는 번호 예약은 하지 않습니다.</p><Link href="/kidscloset/inventory" className="text-sm underline">재고 관리로 돌아가기</Link></header>
 {!started?<form className="space-y-3 border rounded-xl bg-white p-4" onSubmit={e=>{e.preventDefault();if(!/^(0|[1-9]\d{0,5})$/.test(box)||!/^C\d{3}$/.test(customer)){setError('박스번호와 고객번호(C000 형식)를 확인하세요.');return;}setStarted(true);invalidate();}}>
 <label className="block">수거 박스번호<input className={field} value={box} inputMode="numeric" onChange={e=>setBox(e.target.value.trim())} required maxLength={6}/></label>
 <label className="block">고객번호<input className={field} value={customer} onChange={e=>setCustomer(e.target.value.trim().toUpperCase())} required maxLength={4} placeholder="C000"/></label>
 <p className="text-xs text-slate-500">운영 시트에서 확인한 번호를 입력하세요. 박스와 고객의 대응 관계는 아직 자동 검증하지 않습니다.</p><button className="bg-emerald-800 text-white rounded-lg p-3 w-full">온보딩 시작</button></form>:<>
 <div className="border rounded-xl bg-white p-4"><p className="font-semibold">박스 {box} · {customer}</p><p className="text-xs text-slate-600">상품번호는 마지막 사전 검증 시 실제 재고와 대조해 산정합니다.</p><button disabled={busy} type="button" className="underline text-sm mt-2" onClick={()=>{if(window.confirm('현재 입력을 초기화하고 박스를 변경할까요?')){clear();setStarted(false);}}}>박스 변경</button></div>
 <form className="border bg-white rounded-xl p-4 space-y-4" onSubmit={e=>{e.preventDefault();void prepare();}}>
 <fieldset disabled={busy} className="space-y-4 disabled:opacity-70">
 <label className="block">식별 사진<input key={photoKey} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className={field} onChange={async e=>{const f=e.target.files?.[0];setPhoto(null);invalidate();if(!f)return;lock.current=true;setBusy(true);try{if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>15*1024*1024||!f.size)throw Error('JPEG/PNG/WebP 원본 15MiB 이하만 허용합니다.');setPhoto(await optimizePhoto(f));}catch(e){setError(e instanceof Error?e.message:'사진 준비 실패');}finally{lock.current=false;setBusy(false);}}}/></label>
 {photoUrl&&<img src={photoUrl} alt="식별 사진 미리보기" className="max-h-64 w-full object-contain rounded-lg"/>}
 {photo&&<p className="text-xs text-slate-600">사진 압축 완료 · {Math.ceil(photo.size/1024)} KiB</p>}
 <label className="block">카테고리<select className={field} value={category} onChange={e=>{setCategory(e.target.value);setMeasurements({});setSize('');invalidate();}}>{Object.keys(measurementKeys).map(k=><option key={k}>{k}</option>)}</select></label>
 <label className="block">브랜드<input className={field} value={brand} maxLength={100} onChange={e=>{setBrand(e.target.value);invalidate();}}/></label>
 <label className="block">상품 설명 (색상·디자인 등)<textarea className={field} rows={2} value={description} maxLength={200} onChange={e=>{setDescription(e.target.value);invalidate();}}/></label>
 <div className="grid grid-cols-2 gap-3"><label>등급<select className={field} required value={grade} onChange={e=>{setGrade(e.target.value);invalidate();}}><option value="">선택</option>{['S등급','우수','일반'].map(v=><option key={v}>{v}</option>)}</select></label><label>케어<select className={field} required value={care} onChange={e=>{setCare(e.target.value);invalidate();}}><option value="">선택</option><option>필요</option><option>불필요</option></select></label></div>
 <div className="grid grid-cols-2 gap-3">{keys.map(k=><label key={k}>{names[k]} (cm)<input type="number" min="0.1" max="200" step="0.1" required className={field} value={measurements[k]??''} onChange={e=>{setMeasurements(m=>({...m,[k]:e.target.value}));setSize('');invalidate();}}/></label>)}</div>
 <p className="text-sm">사이즈 추천: {recommended?.sizes.length?recommended.sizes.join(', '):'직접 확인 필요'}</p>
 {recommended?.sizes.map(n=><button key={n} type="button" className="border rounded-lg px-3 py-2 mr-2" onClick={()=>{setSize(String(n));invalidate();}}>{n} 적용</button>)}
 <label className="block">확정 사이즈<select className={field} required value={size} onChange={e=>{setSize(e.target.value);invalidate();}}><option value="">직접 선택</option>{Array.from({length:11},(_,i)=>60+10*i).map(n=><option key={n}>{n}</option>)}</select></label>
 <label className="flex gap-2 items-center"><input type="checkbox" checked={tag} onChange={e=>{setTag(e.target.checked);invalidate();}}/> 태그 부착 확인</label>
 </fieldset>
 <button disabled={busy||!photo||!tag||!size} className="bg-emerald-800 text-white rounded-lg p-3 w-full disabled:opacity-40">{busy?'처리 중…':'실제 재고 기준 등록 사전 검증'}</button></form>
 {plan&&<section className="border border-emerald-300 bg-white rounded-xl p-4 space-y-3"><h2 className="font-bold">등록 후보 · {plan.code}</h2><p className="text-sm">사진 파일명: {plan.photoFilename}</p><p className="text-amber-800 text-sm">미등록 · 미예약. 이 번호로 태그를 확정하거나 중복 등록하지 마세요.</p><details><summary>시트 입력 예정 데이터 확인</summary><dl className="grid grid-cols-2 gap-2 text-sm">{Object.entries(plan.cells).map(([k,v])=><div key={k}><dt className="text-slate-500">{k}열</dt><dd>{v}</dd></div>)}</dl></details><button type="button" className="border rounded p-2" onClick={()=>{if(window.confirm('현재 후보를 폐기하고 다음 상품을 준비할까요? 아직 실제 저장되지 않았습니다.'))clear();}}>후보 폐기 및 다음 상품 준비</button></section>}
 </>}
 {error&&<p role="alert" className="text-red-700">{error}</p>}
 </section>;
}
