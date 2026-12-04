'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {createClient} from '@/lib/supabase/client';

export default function PasswordPage(){
 const router=useRouter();
 const [ready,setReady]=useState(false),[current,setCurrent]=useState(''),[next,setNext]=useState(''),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState(false);
 const locked=useRef(false);
 useEffect(()=>{let active=true;void (async()=>{try{const {data,error}=await createClient().auth.getUser();if(!active)return;if(error||!data.user?.email){router.replace('/login');return;}setReady(true);}catch{if(active)setError('로그인 상태를 확인하지 못했습니다. 다시 로그인해 주세요.');}})();return()=>{active=false;};},[router]);
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(locked.current||!ready||success)return;
  setError('');
  if(next.length<8||next.length>72||new TextEncoder().encode(next).length>72){setError('새 비밀번호는 8자 이상, UTF-8 기준 72바이트 이하로 입력해 주세요.');return;}
  if(next!==confirm){setError('새 비밀번호 확인이 일치하지 않습니다.');return;}
  if(current===next){setError('현재 비밀번호와 다른 비밀번호를 입력해 주세요.');return;}
  locked.current=true;setBusy(true);
  try{
   const supabase=createClient();
   const {data,error}=await supabase.auth.getUser();
   if(error||!data.user?.email){router.replace('/login');return;}
   const original=data.user.id;
   const verified=await supabase.auth.signInWithPassword({email:data.user.email,password:current});
   if(verified.error||verified.data.user?.id!==original||!verified.data.session){setError('현재 비밀번호를 확인할 수 없습니다. 입력값을 확인해 주세요.');return;}
   const updated=await supabase.auth.updateUser({password:next});
   if(updated.error){setError('비밀번호 변경에 실패했습니다. 비밀번호 정책을 확인하거나 다시 로그인해 주세요.');return;}
   setCurrent('');setNext('');setConfirm('');setSuccess(true);
   const signedOut=await supabase.auth.signOut({scope:'global'});
   if(signedOut.error)setError('비밀번호는 변경됐지만 자동 로그아웃에 실패했습니다. 직접 로그아웃해 주세요.');
  }catch{setError('요청 결과를 확인하지 못했습니다. 다시 로그인하여 확인해 주세요.');}
  finally{locked.current=false;setBusy(false);}
 }
 return <section className="max-w-md mx-auto p-5 space-y-4">
 <Link href="/kidscloset/inventory" className="text-sm text-emerald-800 underline">재고 관리로 돌아가기</Link>
 <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"><h1 className="text-xl font-bold">비밀번호 변경</h1><p className="text-sm text-slate-600">현재 로그인한 계정의 비밀번호를 변경합니다. 공용 계정이라면 운영진과 먼저 공유해 주세요.</p>
 {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
 {success?<div className="space-y-3"><p role="status" className="text-emerald-800 font-semibold">비밀번호 변경 완료. 새 비밀번호로 다시 로그인해 주세요.</p><Link href="/login" className="inline-block bg-emerald-800 text-white rounded-lg px-4 py-2">다시 로그인</Link></div>:!ready?<p>로그인 확인 중… <Link href="/login" className="underline">로그인</Link></p>:<form onSubmit={submit} className="space-y-4">
 {([{name:'현재 비밀번호',value:current,set:setCurrent,auto:'current-password'},{name:'새 비밀번호',value:next,set:setNext,auto:'new-password'},{name:'새 비밀번호 확인',value:confirm,set:setConfirm,auto:'new-password'}]).map(f=><label key={f.name} className="block text-sm font-medium">{f.name}<input required type="password" autoComplete={f.auto} value={f.value} disabled={busy} onChange={e=>f.set(e.target.value)} className="block w-full border rounded-lg p-2 mt-1"/></label>)}
 <p className="text-xs text-slate-500">변경하면 다른 기기의 로그인 세션도 종료됩니다. 새 비밀번호는 채팅에 공유하지 마세요.</p>
 <button disabled={busy} className="w-full bg-emerald-800 text-white rounded-lg p-3 disabled:opacity-50">{busy?'변경 중…':'비밀번호 변경'}</button>
 </form>}</div></section>;
}
