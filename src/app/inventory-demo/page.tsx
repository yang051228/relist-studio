'use client';
import {useMemo,useState} from 'react';
import {inventoryView,filterInventory,syntheticInventory} from '@/lib/integration/inventory.mjs';
type Item={key:number;code:string;category:string;brand:string;grade:string;size:string;measurements:unknown[];status:string};
const labels:Record<string,string>={matched:'사진 연결',missing:'사진 누락',ambiguous:'중복 확인',invalid:'번호 오류'};
export default function InventoryDemo(){
 const data=useMemo(()=>{const f=syntheticInventory();return inventoryView(f.rows,f.photos)},[]);
 const [query,setQuery]=useState(''),[status,setStatus]=useState('all'),[page,setPage]=useState(1),[detail,setDetail]=useState<Item|null>(null);
 const result=filterInventory(data.items,{query,status,page});
 return <section className="max-w-6xl mx-auto p-5 space-y-5">
 <header><p className="text-xs font-bold text-amber-700">테스트 전용 · 실제 데이터 연결 없음</p><h1 className="text-2xl font-bold">키즈클로젯 재고 탐색</h1><p className="text-sm text-slate-600">가상 상품 {data.items.length}개 · 미등록 사진 {data.unmatched.length}개</p></header>
 <div className="flex flex-wrap gap-3"><input aria-label="재고 검색" className="border rounded-lg p-2" placeholder="상품번호, 브랜드, 사이즈" value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}}/><select aria-label="사진 상태" className="border rounded-lg p-2" value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}><option value="all">전체</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
 <p className="text-sm">검색 결과 {result.total}개</p>
 <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">{result.items.map((item:Item)=><button key={item.key} onClick={()=>setDetail(item)} className="bg-white border rounded-xl p-3 text-left"><div className="aspect-square bg-slate-100 rounded-lg grid place-items-center text-xs text-slate-500">가상 사진 · {labels[item.status]}</div><div className="font-semibold mt-2">{item.code}</div><p className="text-sm">{item.category} · {item.size}</p><p className="text-xs text-slate-600">{item.brand}</p></button>)}</div>
 <div className="flex items-center gap-4 justify-center"><button disabled={result.page<=1} onClick={()=>setPage(result.page-1)}>이전</button><span>{result.page} / {result.pages}</span><button disabled={result.page>=result.pages} onClick={()=>setPage(result.page+1)}>다음</button></div>
 {detail&&<section role="dialog" aria-label="상품 상세" className="border bg-white rounded-xl p-5"><button onClick={()=>setDetail(null)} className="float-right">닫기</button><h2 className="font-bold">{detail.code}</h2><p>{detail.brand} · {detail.category} · {detail.size} · {detail.grade}</p><p>{labels[detail.status]}</p><p>실측: {detail.measurements.filter(v=>v!==''&&v!=null).map(String).join(' / ')||'미입력'}</p></section>}
 </section>;
}
