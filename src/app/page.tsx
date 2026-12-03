'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Product, SellerProfile } from '@/types/relist';
import {
  Plus,
  ClipboardCheck,
  Clock,
  Target,
  FileEdit,
  Package,
  Settings,
  ArrowRight,
} from 'lucide-react';

export default function DashboardPage() {
  const router = useRouter();
  const supabase = createClient();

  const [profile, setProfile] = useState<SellerProfile | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadDashboard = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push('/login');
        return;
      }

      const [profRes, prodRes] = await Promise.all([
        supabase.from('seller_profiles').select('*').eq('id', user.id).single(),
        supabase.from('products').select('*').order('created_at', { ascending: false }),
      ]);

      if (profRes.data) setProfile(profRes.data as SellerProfile);
      if (prodRes.data) setProducts(prodRes.data as Product[]);
      setLoading(false);
    };

    loadDashboard();
  }, [router, supabase]);

  if (loading) {
    return <div className="p-8 text-slate-500">대시보드 데이터를 불러오는 중...</div>;
  }

  // 상태별 카운트
  const pendingReviewCount = products.filter((p) => p.status === 'pending_review').length;
  const readyCount = products.filter((p) => p.status === 'ready_to_sell').length;
  const sellingCount = products.filter((p) => p.status === 'selling').length;

  // 8. 업무 효율화 검증 지표 계산
  const completedProducts = products.filter(
    (p) => p.metrics?.started_at && (p.metrics?.copy_generated_at || p.metrics?.reviewed_at)
  );

  let avgSecondsPerItem = 0;
  if (completedProducts.length > 0) {
    const totalSec = completedProducts.reduce((acc, p) => {
      const start = Date.parse(p.metrics?.started_at || '');
      const end = Date.parse(p.metrics?.copy_generated_at || p.metrics?.reviewed_at || '');
      return acc + (Number.isFinite(start) && Number.isFinite(end) ? Math.max(0, (end - start) / 1000) : 0);
    }, 0);
    avgSecondsPerItem = Math.round(totalSec / completedProducts.length);
  }

  // AI 추출 정확도 (총 7개 주요 추출 항목 중 수정되지 않은 비율)
  const reviewedWithAI = products.filter((p) => p.ai_raw_analysis && p.metrics?.reviewed_at);
  let aiAccuracyRate = 100;
  if (reviewedWithAI.length > 0) {
    const totalFields = reviewedWithAI.length * 7;
    const totalModified = reviewedWithAI.reduce(
      (acc, p) => acc + (p.metrics?.modified_ai_fields?.length || 0),
      0
    );
    aiAccuracyRate = Math.max(0, Math.round(((totalFields - totalModified) / totalFields) * 100));
  }

  // 콘텐츠 수정률
  const copyGeneratedItems = products.filter((p) => p.generated_post);
  const editedCopyCount = copyGeneratedItems.filter((p) => p.metrics?.copy_was_edited).length;
  const copyEditRate =
    copyGeneratedItems.length > 0
      ? Math.round((editedCopyCount / copyGeneratedItems.length) * 100)
      : 0;

  return (
    <div className="max-w-6xl mx-auto p-4 md:p-8 space-y-8">
      {/* 상단 환영 및 빠른 실행 배너 */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div>
          <span className="text-xs font-bold text-indigo-600 uppercase tracking-wider">
            AI 중고 의류 상품화 워크스페이스
          </span>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">
            {profile?.shop_name ? `${profile.shop_name} 스튜디오` : '판매자 프로필을 먼저 설정해 주세요'}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            사진 그룹 업로드부터 AI 라벨 인식, 검수, 맞춤 판매글 생성까지 한 번에 처리합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!profile?.shop_name && (
            <Link
              href="/settings"
              className="flex items-center gap-1.5 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-sm font-semibold"
            >
              <Settings className="w-4 h-4" />
              상점 양식 설정하기
            </Link>
          )}
          <Link
            href="/products/new"
            className="flex items-center gap-1.5 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-semibold shadow-sm"
          >
            <Plus className="w-4 h-4" />
            상품 사진 등록 시작
          </Link>
        </div>
      </div>

      {/* 재고 및 작업 현황 카드 4개 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>검수 대기 상품</span>
            <ClipboardCheck className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">{pendingReviewCount}건</div>
          {pendingReviewCount > 0 && (
            <Link
              href="/products/review"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 mt-2 hover:underline"
            >
              바로 검수하기 <ArrowRight className="w-3 h-3" />
            </Link>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>판매 준비 완료</span>
            <Package className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">{readyCount}건</div>
          <span className="text-xs text-slate-400 mt-2 block">게시글 복사 가능</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>현재 판매 중</span>
            <Package className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">{sellingCount}건</div>
          <span className="text-xs text-slate-400 mt-2 block">채널 게시 완료</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>누적 등록 상품</span>
            <Package className="w-4 h-4 text-slate-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">{products.length}건</div>
          <Link
            href="/products"
            className="inline-flex items-center gap-1 text-xs text-slate-500 mt-2 hover:underline"
          >
            전체 목록 보기 <ArrowRight className="w-3 h-3" />
          </Link>
        </div>
      </div>

      {/* 8. 업무 효율화 검증 지표 패널 */}
      <div className="bg-slate-900 text-white rounded-2xl p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold">상품화 업무 효율화 측정 지표 (실시간 데이터)</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            상품 등록 시작부터 AI 분석, 검수, 게시글 생성까지의 실제 작업 로그를 기반으로 산출됩니다.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-4">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Clock className="w-4 h-4 text-indigo-400" />
              <span>상품당 평균 등록 소요 시간</span>
            </div>
            <div className="text-2xl font-bold mt-2">
              {avgSecondsPerItem > 0 ? `${avgSecondsPerItem}초` : '데이터 수집 중'}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              완료 상품 {completedProducts.length}건 기준
            </p>
          </div>

          <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-4">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Target className="w-4 h-4 text-emerald-400" />
              <span>AI 자동 추출 정보 정확도</span>
            </div>
            <div className="text-2xl font-bold mt-2">
              {reviewedWithAI.length > 0 ? `${aiAccuracyRate}%` : '검수 후 산출'}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              검수 완료 {reviewedWithAI.length}건의 항목 유지율
            </p>
          </div>

          <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-4">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <FileEdit className="w-4 h-4 text-amber-400" />
              <span>생성 판매글 직접 수정률</span>
            </div>
            <div className="text-2xl font-bold mt-2">
              {copyGeneratedItems.length > 0 ? `${copyEditRate}%` : '생성 후 산출'}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              총 {copyGeneratedItems.length}건 중 {editedCopyCount}건 수정됨
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}