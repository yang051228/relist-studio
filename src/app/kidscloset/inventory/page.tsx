'use client';
import {useState,useMemo,useRef,useEffect} from 'react';
import Link from 'next/link';
import {filterInventory} from '@/lib/integration/inventory.mjs';
type Item={key:number;code:string;category:string;brand:string;grade:string;size:string;measurements:unknown[];status:string;saleStatus:string};
type Data={items:Item[];summary:{total:number;photos:number;matched:number;unmatched:number}};
const labels:Record<string,string>={matched:'사진 연결',missing:'사진 누락',ambiguous:'중복 확인',invalid:'번호 오류'};
const measurements=['상의 총장','어깨','가슴','팔길이','하의 총장','허리','밑위','허벅지'];
export default function Inventory(){
 const [data,setData]=useState<Data|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[query,setQuery]=useState(''),[status,setStatus]=useState('all'),[sale,setSale]=useState('all'),[page,setPage]=useState(1),[detail,setDetail]=useState<Item|null>(null);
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
   if(!abort.signal.aborted){setData(next);setPage(1);setDetail(null);}
  }catch(e){if(!abort.signal.aborted)setError(e instanceof Error?e.message:'조회 실패');}
  finally{active.current=false;controller.current=null;if(!abort.signal.aborted)setBusy(false);}
 }
 const items=useMemo(()=> (data?.items??[]).filter(i=>sale==='all'||(sale==='sold'?i.saleStatus.trim()==='판매완료':i.saleStatus.trim()!=='판매완료')),[data,sale]);
 const result=filterInventory(items,{query,status,page,pageSize:24});
 const [cooldown,setCooldown]=useState(0);
 useEffect(()=>{const timer=setInterval(()=>setCooldown(Math.max(0,Math.ceil((last.current+60000-Date.now())/1000))),1000);return()=>clearInterval(timer);},[]);
 return <section className="max-w-6xl mx-auto px-4 py-8 space-y-6">
 <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-semibold text-emerald-700">KIDS CLOSET · 읽기 전용 Preview</p><h1 className="text-3xl font-bold mt-2">재고 관리</h1><p className="text-sm text-slate-600 mt-2">운영 시트와 식별 사진 파일의 연결 현황을 확인하세요.</p></div><button type="button" disabled={busy||cooldown>0} onClick={()=>{setCooldown(60);void load()}} className="rounded-lg bg-emerald-800 text-white px-5 py-3 font-semibold disabled:opacity-50">{busy?'재고 조회 중…':cooldown>0?'다시 조회 '+cooldown+'초':data?'재고 새로고침':'실제 재고 불러오기'}</button></header>
 <p className="text-xs text-slate-500">수동 조회 · 원본 시트 변경 없음 · AI 호출 없음 · 사진 파일명 기준 매칭</p>
 {error&&<div role="alert" className="p-4 border border-red-200 rounded-xl text-red-800 bg-red-50">{error} <Link href="/login" className="underline">로그인</Link>{data&&<p>이전에 조회한 결과가 표시됩니다.</p>}</div>}
 {!data&&<div className="rounded-xl border bg-white p-12 text-center text-slate-600">{busy?'실제 재고와 사진 목록을 확인하고 있습니다.':'위 버튼을 눌러 실제 재고를 불러오세요.'}</div>}
 {data&&<>
 <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[['전체 등록 상품',data.summary.total],['식별 사진 파일',data.summary.photos],['사진 연결',data.summary.matched],['연결 확인 필요',data.summary.total-data.summary.matched]].map(([label,value])=><div key={label} className="bg-white border border-slate-200 rounded-xl p-4"><p className="text-sm text-slate-600">{label}</p><p className="text-3xl font-bold mt-2">{value}</p></div>)}</div>
 <div className="flex flex-wrap gap-3"><input aria-label="재고 검색" placeholder="상품번호, 브랜드, 카테고리, 사이즈" className="flex-1 min-w-52 border rounded-lg bg-white px-3 py-2" value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}}/><select aria-label="사진 상태" className="border rounded-lg bg-white p-2" value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="all">사진 상태 전체</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><select aria-label="판매 상태" className="border rounded-lg bg-white p-2" value={sale} onChange={e=>{setSale(e.target.value);setPage(1)}}><option value="all">판매 상태 전체</option><option value="sold">판매완료</option><option value="other">판매완료 기록 없음</option></select></div>
 <p className="text-sm text-slate-600">검색 결과 {result.total}개</p>
 <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">{result.items.map((item:Item)=><button type="button" key={item.key} onClick={()=>setDetail(item)} className="bg-white border border-slate-200 hover:border-emerald-600 rounded-xl p-4 text-left space-y-2"><div className="flex justify-between gap-2 text-xs"><span className={item.status==='matched'?'text-emerald-700':'text-amber-800'}>{labels[item.status]??item.status}</span><span className="text-slate-500">{item.saleStatus||'판매완료 기록 없음'}</span></div><p className="font-mono text-xs text-slate-600">{item.code}</p><h2 className="font-semibold">{item.category||'미분류'}</h2><p className="text-sm">{item.brand||'브랜드 미입력'}</p><p className="text-xs text-slate-600">등급 {item.grade||'미입력'} · 사이즈 {item.size||'미입력'}</p><p className="text-xs text-slate-500">식별 이미지 원본은 아직 표시되지 않습니다.</p></button>)}</div>
 {!result.total&&<p className="text-center p-8">검색 결과가 없습니다.</p>}
 <div className="flex items-center justify-center gap-4"><button className="border rounded px-3 py-2 disabled:opacity-40" disabled={result.page<=1} onClick={()=>setPage(result.page-1)}>이전</button><span>{result.page} / {result.pages}</span><button className="border rounded px-3 py-2 disabled:opacity-40" disabled={result.page>=result.pages} onClick={()=>setPage(result.page+1)}>다음</button></div>
 {detail&&<section role="dialog" aria-label="상품 상세" className="border bg-white rounded-xl p-5 space-y-3"><button type="button" onClick={()=>setDetail(null)} className="float-right underline">닫기</button><h2 className="font-bold text-xl">{detail.code}</h2><p>{detail.brand} · {detail.category} · {detail.grade} · {detail.size||'사이즈 미입력'}</p><p>{labels[detail.status]} · {detail.saleStatus||'판매완료 기록 없음'}</p><dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">{measurements.map((name,i)=><div key={name} className="bg-slate-50 rounded p-2"><dt className="text-xs text-slate-600">{name}</dt><dd>{detail.measurements[i]==null||detail.measurements[i]===''?'미입력':String(detail.measurements[i])}</dd></div>)}</dl><p className="text-xs text-slate-500">원본 기록 그대로 표시 · 수정 및 판매 콘텐츠 생성은 아직 연결하지 않았습니다.</p></section>}
 </>}
 </section>;
}
