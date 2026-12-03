'use client';
import {useEffect,useRef,useState} from 'react';
import {DEMO_STORAGE_KEY,encodeDraft,decodeDraft} from '@/lib/integration/recovery.mjs';
import {nextCode,saveMockItem,measurementKeys} from '@/lib/integration/onboarding.mjs';
import {mockBasicAnalysis} from '@/lib/integration/analysis-preview.mjs';
import {recommendSize} from '@/lib/kidscloset-size';
import {optimizePhoto} from '@/lib/optimize-photo';
type Item={code:string;brand?:string;color?:string;features?:string;confirmedSize?:string};
type Session={box:string;customer:string;items:Item[]};
type Suggestion={category:string;brand:string;color:string;features:string[]};
const names:Record<string,string>={length:'총장',shoulder:'어깨',chest:'가슴',sleeve:'팔길이',waist:'허리',rise:'밑위',thigh:'허벅지'};
export default function OnboardingDemo(){
 const [box,setBox]=useState('99'),[customer,setCustomer]=useState('C999'),[session,setSession]=useState<Session|null>(null);
 const [category,setCategory]=useState('상의'),[grade,setGrade]=useState(''),[care,setCare]=useState(''),[tag,setTag]=useState(false),[photo,setPhoto]=useState<File|null>(null),[measurements,setMeasurements]=useState<Record<string,string>>({}),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [restored,setRestored]=useState(false),[storageReady,setStorageReady]=useState(false),[storageWarning,setStorageWarning]=useState('');
 const saving=useRef(false);
 const [suggestion,setSuggestion]=useState<Suggestion|null>(null),[brand,setBrand]=useState(''),[color,setColor]=useState(''),[features,setFeatures]=useState(''),[confirmedSize,setConfirmedSize]=useState('');
 const clearDetails=()=>{setSuggestion(null);setBrand('');setColor('');setFeatures('');setConfirmedSize('');};
 useEffect(()=>{
  try{const raw=sessionStorage.getItem(DEMO_STORAGE_KEY);const d=decodeDraft(raw);if(d){setSession(d.session);setBox(d.session.box);setCustomer(d.session.customer);setCategory(d.category);setGrade(d.grade);setCare(d.care);setTag(d.tag);setMeasurements(d.measurements);setBrand(d.brand);setColor(d.color);setFeatures(d.features);setConfirmedSize(d.confirmedSize);setRestored(true);}else if(raw){sessionStorage.removeItem(DEMO_STORAGE_KEY);}}catch{setStorageWarning('임시 저장을 사용할 수 없습니다.');}finally{setStorageReady(true);}
 },[]);
 useEffect(()=>{
  if(!storageReady)return;
  try{const raw=encodeDraft({session,category,grade,care,tag,measurements,brand,color,features,confirmedSize});if(raw)sessionStorage.setItem(DEMO_STORAGE_KEY,raw);else sessionStorage.removeItem(DEMO_STORAGE_KEY);}catch{setStorageWarning('임시 저장에 실패했습니다.');}
 },[storageReady,session,category,grade,care,tag,measurements,brand,color,features,confirmedSize]);
 const keys=measurementKeys[category as keyof typeof measurementKeys] as string[];
 const size=recommendSize(category,measurements);
 const existing=['99-C999-001','99-C999-002'];
 let code='';try{if(session)code=nextCode(session.box,session.customer,[...existing,...session.items.map(x=>x.code)]);}catch{/* exhausted sequence: disable registration */}
 return <section className="max-w-xl mx-auto p-5 space-y-4"><header><p className="text-amber-700 font-bold text-sm">가상 환경 · 동일 탭에서 최대 8시간 임시 복구 · 실제 저장 없음</p><h1 className="text-2xl font-bold">박스 단위 연속 온보딩</h1></header>
 {storageWarning&&<p role="status">{storageWarning}</p>}{restored&&<p role="status">이전 입력을 복구했습니다. 사진은 다시 선택해야 합니다. 저장된 가상 상품정보도 복구했습니다.</p>}
 {!storageReady?<p>임시 작업 확인 중</p>:!session?<form className="space-y-3" onSubmit={e=>{e.preventDefault();try{nextCode(box,customer,existing);setSession({box,customer,items:[]});setError('')}catch(e){setError((e as Error).message)}}}><label className="block">수거 박스 (가상)<select aria-label="수거 박스 (가상)" className="block border p-2 rounded w-full" value={box} onChange={e=>{setBox(e.target.value);setCustomer('C999')}}><option value="99">99 · 테스트 고객 C999</option></select></label><label className="block">고객번호 (가상)<input className="block border p-2 rounded w-full" value={customer} readOnly/></label><button className="bg-indigo-600 text-white p-3 rounded-lg">시작</button></form>:<form className="space-y-4" onSubmit={e=>{e.preventDefault();if(busy||saving.current||!code)return;saving.current=true;try{if(!confirmedSize.trim())throw Error('사이즈를 직접 확정하세요.');const next=saveMockItem(session,{category,grade,care,tag,photo:!!photo,measurements},existing);const items:Item[]=next.items;setSession({...next,items:items.map((item,i)=>i===items.length-1?{...item,brand:brand.trim(),color:color.trim(),features:features.trim(),confirmedSize:confirmedSize.trim()}:item)});clearDetails();setGrade('');setCare('');setTag(false);setPhoto(null);setMeasurements({});setCategory('상의');setError('');setRestored(false)}catch(e){setError((e as Error).message)}finally{queueMicrotask(()=>{saving.current=false})}}}>
 <div className="border bg-white rounded p-3"><b>{code||'일련번호 한도 초과'}</b><p>등록 완료 {session.items.length}벌</p></div>
 <label className="block">식별 사진 (테스트 사진만)<input key={code} type="file" accept="image/*" capture="environment" disabled={busy} onChange={async e=>{const f=e.target.files?.[0];setPhoto(null);setSuggestion(null);if(!f)return;setBusy(true);try{if(f.size>15*1024*1024)throw Error('원본 15MB 이하만 허용');setPhoto(await optimizePhoto(f));setError('')}catch(e){setError((e as Error).message)}finally{setBusy(false)}}}/></label><p>{busy?'압축 중':photo?Math.round(photo.size/1024)+'KB · 기기 내 처리 완료':'사진 대기'}</p>
 <div className="border rounded p-3 space-y-2"><p className="font-semibold">기본 상품정보 · 가상 AI 예시</p><p className="text-xs">실제 사진 분석이 아닙니다. 예시를 선택하여 추천 검수 흐름만 체험합니다.</p><div className="flex gap-2"><button type="button" disabled={busy} onClick={()=>setSuggestion(mockBasicAnalysis('top'))} className="border rounded p-2">상의 예시</button><button type="button" disabled={busy} onClick={()=>setSuggestion(mockBasicAnalysis('bottom'))} className="border rounded p-2">하의 예시</button></div>
 {suggestion&&<div className="space-y-2"><p>{suggestion.category} · {suggestion.brand} · {suggestion.color} · {suggestion.features.join(', ')}</p><button type="button" onClick={()=>{if(!brand.trim())setBrand(suggestion.brand);if(!color.trim())setColor(suggestion.color);if(!features.trim())setFeatures(suggestion.features.join(', '));setSuggestion(null)}} className="border rounded p-2">빈 항목만 적용</button><button type="button" onClick={()=>{if(suggestion.category!==category&&Object.hasOwn(measurementKeys,suggestion.category)){if(Object.keys(measurements).length&&!window.confirm("카테고리 변경 시 실측값과 확정 사이즈가 초기화됩니다. 변경할까요?"))return;setCategory(suggestion.category);setMeasurements({});setConfirmedSize("");}}} className="ml-2 border rounded p-2">추천 카테고리 적용</button><button type="button" onClick={()=>setSuggestion(null)} className="ml-2">무시</button></div>}
 <label className="block">브랜드<input maxLength={100} className="block border rounded p-2 w-full" value={brand} onChange={e=>setBrand(e.target.value)}/></label><label className="block">색상<input maxLength={100} className="block border rounded p-2 w-full" value={color} onChange={e=>setColor(e.target.value)}/></label><label className="block">디자인 특징<input maxLength={200} className="block border rounded p-2 w-full" value={features} onChange={e=>setFeatures(e.target.value)}/></label></div>
 <label className="block">카테고리<select aria-label="카테고리" className="border p-2 ml-2" value={category} onChange={e=>{setCategory(e.target.value);setMeasurements({});setConfirmedSize('')}}>{Object.keys(measurementKeys).map(k=><option key={k}>{k}</option>)}</select></label>
 <label className="block">등급<select aria-label="등급" className="border p-2 ml-2" value={grade} onChange={e=>setGrade(e.target.value)}><option value="">선택</option>{['S등급','우수','일반'].map(x=><option key={x}>{x}</option>)}</select></label>
 <label className="block">케어<select aria-label="케어" className="border p-2 ml-2" value={care} onChange={e=>setCare(e.target.value)}><option value="">선택</option><option>필요</option><option>불필요</option></select></label>
 <div className="grid grid-cols-2 gap-2">{keys.map(k=><label key={k}>{names[k]} (cm)<input className="block border p-2 w-full rounded" type="number" min="0.1" max="200" step="0.1" value={measurements[k]??''} onChange={e=>{setMeasurements(m=>({...m,[k]:e.target.value}));setConfirmedSize('')}}/></label>)}</div>
 <p>사이즈 후보: {keys.every(k=>Number(measurements[k])>0)&&size?.sizes.length?size.sizes.join(', '):'직접 확인 필요'}</p>
 <label className="block">확정 사이즈<input maxLength={30} className="block border p-2 rounded w-full" value={confirmedSize} onChange={e=>setConfirmedSize(e.target.value)} placeholder="추천값 또는 직접 입력"/></label>
 {keys.every(k=>Number(measurements[k])>0)&&size?.sizes.map(n=><button key={n} type="button" className="border rounded p-2 mr-2" onClick={()=>setConfirmedSize(String(n))}>{n} 적용</button>)}
 <label className="block"><input type="checkbox" checked={tag} onChange={e=>setTag(e.target.checked)}/> 태그 부착 확인</label>
 <button disabled={busy||!code} className="bg-indigo-600 text-white p-3 rounded-lg w-full">가상 등록 및 다음 상품</button>
 <button type="button" disabled={busy} onClick={()=>{if(!window.confirm('가상 작업 내역과 임시 입력을 삭제할까요?'))return;setSession(null);clearDetails();setPhoto(null);setTag(false);setGrade('');setCare('');setMeasurements({});setCategory('상의');setRestored(false);setError('');}} className="border rounded p-2 w-full">가상 박스 종료 및 초기화</button>
 </form>}{error&&<p role="alert" className="text-red-700">{error}</p>}</section>
}
