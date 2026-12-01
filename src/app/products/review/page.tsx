'use client';

import React, { useEffect, useState, useCallback, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { recommendSize } from '@/lib/kidscloset-size';
import { Product, ProductCategory } from '@/types/relist';
import {
  CheckCircle2,
  Loader2,
  AlertTriangle,
  RotateCcw,
  ArrowRight,
  Save,
  FileText,
} from 'lucide-react';

const CATEGORY_MEASUREMENTS: Record<ProductCategory, { key: string; label: string }[]> = {
  상의: [
    { key: 'length', label: '총장 (cm)' },
    { key: 'shoulder', label: '어깨너비 (cm)' },
    { key: 'chest', label: '가슴단면 (cm)' },
    { key: 'sleeve', label: '팔길이 (cm)' },
  ],
  외투: [
    { key: 'length', label: '총장 (cm)' },
    { key: 'shoulder', label: '어깨너비 (cm)' },
    { key: 'chest', label: '가슴단면 (cm)' },
    { key: 'sleeve', label: '팔길이 (cm)' },
  ],
  하의: [
    { key: 'length', label: '총장 (cm)' },
    { key: 'waist', label: '허리단면 (cm)' },
    { key: 'rise', label: '밑위 (cm)' },
    { key: 'thigh', label: '허벅지단면 (cm)' },
    { key: 'hem', label: '밑단단면 (cm)' },
  ],
  원피스: [
    { key: 'length', label: '총장 (cm)' },
    { key: 'shoulder', label: '어깨너비 (cm)' },
    { key: 'chest', label: '가슴단면 (cm)' },
    { key: 'waist', label: '허리단면 (cm)' },
  ],
  기타: [
    { key: 'length', label: '가로/총장 (cm)' },
    { key: 'chest', label: '세로/폭 (cm)' },
  ],
};

function ReviewWorkspaceContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const batchId = searchParams.get('batchId');
  const supabase = createClient();

  const [products, setProducts] = useState<Product[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [formState, setFormState] = useState<Partial<Product>>({});
  const [isSaving, setIsSaving] = useState(false);

  const fetchBatchProducts = useCallback(async () => {
    let query = supabase.from('products').select('*').order('batch_order', { ascending: true });
    if (batchId) {
      query = query.eq('batch_id', batchId);
    } else {
      query = query.in('status', ['analyzing', 'analysis_failed', 'pending_review']);
    }

    const { data } = await query;
    if (data) {
      setProducts(data as Product[]);
    }
  }, [batchId, supabase]);

  useEffect(() => {
    fetchBatchProducts();
    const interval = setInterval(() => {
      const hasAnalyzing = products.some((p) => p.status === 'analyzing');
      if (hasAnalyzing || products.length === 0) {
        fetchBatchProducts();
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [fetchBatchProducts, products]);

  const currentProduct = products[selectedIndex];

  useEffect(() => {
    if (currentProduct) {
      setFormState({ ...currentProduct });
      setSelectedImageIdx(0);
    }
  }, [currentProduct?.id, currentProduct?.status]);

  const handleAutoSaveDraft = async () => {
    if (!currentProduct || !formState.id) return;
    await supabase
      .from('products')
      .update({
        brand: formState.brand,
        category: formState.category,
        sub_category: formState.sub_category,
        primary_color: formState.primary_color,
        labeled_size: formState.labeled_size,
        measurements: formState.measurements,
        price: formState.price,
        condition_grade: formState.condition_grade,
        material: formState.material,
        defects: formState.defects,
        is_sellable: formState.is_sellable,
        updated_at: new Date().toISOString(),
      })
      .eq('id', currentProduct.id);
  };

  const handleRetryAnalysis = async (product: Product) => {
    const updatedMetrics = {
      ...product.metrics,
      ai_retry_count: (product.metrics?.ai_retry_count || 0) + 1,
    };

    // 화면 상태를 즉시 analyzing으로 변경
    setProducts((prev) =>
      prev.map((p) => (p.id === product.id ? { ...p, status: 'analyzing', ai_error: null } : p))
    );

    await supabase
      .from('products')
      .update({ status: 'analyzing', ai_error: null, metrics: updatedMetrics })
      .eq('id', product.id);

    try {
      const res = await fetch('/api/analyze-product', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: product.id,
          images: product.images,
          demoMode: product.is_demo_mode,
        }),
      });
      // API 응답이 끝나는 즉시 최신 DB 상태를 불러와 화면 전환
      await fetchBatchProducts();
      if (!res.ok) {
        await fetchBatchProducts();
      }
    } catch {
      await fetchBatchProducts();
    }
  };

  const handleCompleteReview = async (moveToNext: boolean) => {
    if (!currentProduct) return;
    setIsSaving(true);

    const raw = currentProduct.ai_raw_analysis;
    const modifiedFields: string[] = [];
    if (raw) {
      if (raw.brand !== formState.brand) modifiedFields.push('brand');
      if (raw.labeled_size !== formState.labeled_size) modifiedFields.push('labeled_size');
      if (raw.category !== formState.category) modifiedFields.push('category');
      if (raw.sub_category !== formState.sub_category) modifiedFields.push('sub_category');
      if (raw.primary_color !== formState.primary_color) modifiedFields.push('primary_color');
      if (raw.material !== formState.material) modifiedFields.push('material');
      if (raw.observed_wear_or_defects !== formState.defects) modifiedFields.push('defects');
    }

    const updatedMetrics = {
      ...currentProduct.metrics,
      reviewed_at: new Date().toISOString(),
      modified_ai_fields: modifiedFields,
    };

    await supabase
      .from('products')
      .update({
        brand: formState.brand,
        category: formState.category,
        sub_category: formState.sub_category,
        primary_color: formState.primary_color,
        secondary_color: formState.secondary_color,
        labeled_size: formState.labeled_size,
        measurements: formState.measurements,
        price: Number(formState.price) || 0,
        condition_grade: formState.condition_grade,
        material: formState.material,
        defects: formState.defects,
        is_sellable: formState.is_sellable,
        status: 'ready_to_sell',
        metrics: updatedMetrics,
        updated_at: new Date().toISOString(),
      })
      .eq('id', currentProduct.id);

    await fetchBatchProducts();
    setIsSaving(false);

    if (moveToNext && selectedIndex < products.length - 1) {
      setSelectedIndex((prev) => prev + 1);
    } else if (!moveToNext) {
      router.push(`/products/${currentProduct.id}`);
    }
  };

  if (products.length === 0) {
    return (
      <div className="p-8 text-center text-slate-500">
        검수 대기 중인 상품이 없거나 데이터를 불러오는 중입니다...
      </div>
    );
  }

  const activeCategory = (formState.category as ProductCategory) || '상의';
  const recommendation = recommendSize(activeCategory, formState.measurements);
  const measurementFields = CATEGORY_MEASUREMENTS[activeCategory] || CATEGORY_MEASUREMENTS['상의'];

  return (
    <div className="max-w-7xl mx-auto p-4 md:p-6 space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h1 className="text-lg font-bold text-slate-900">
            연속 검수 워크스페이스 ({products.filter((p) => p.status === 'ready_to_sell').length}/
            {products.length} 완료)
          </h1>
          <button
            onClick={() => router.push('/products')}
            className="text-xs text-slate-500 hover:text-slate-800 underline"
          >
            상품 관리 목록으로 이동
          </button>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {products.map((prod, idx) => {
            const isSelected = idx === selectedIndex;
            return (
              <button
                key={prod.id}
                onClick={() => {
                  handleAutoSaveDraft();
                  setSelectedIndex(idx);
                }}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border shrink-0 transition ${
                  isSelected
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span>상품 #{idx + 1}</span>
                {prod.status === 'analyzing' && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />
                )}
                {prod.status === 'analysis_failed' && (
                  <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
                )}
                {prod.status === 'pending_review' && (
                  <span className="w-2 h-2 rounded-full bg-blue-500" />
                )}
                {prod.status === 'ready_to_sell' && (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {currentProduct && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-3 h-fit">
            <div className="aspect-square bg-slate-100 rounded-lg overflow-hidden border border-slate-200">
              {currentProduct.images[selectedImageIdx] && (
                <img
                  src={currentProduct.images[selectedImageIdx].url}
                  alt="상품 확대"
                  className="w-full h-full object-contain"
                />
              )}
            </div>
            <div className="grid grid-cols-5 gap-2">
              {currentProduct.images.map((img, i) => (
                <button
                  key={i}
                  onClick={() => setSelectedImageIdx(i)}
                  className={`aspect-square rounded border-2 overflow-hidden ${
                    selectedImageIdx === i ? 'border-indigo-600' : 'border-transparent'
                  }`}
                >
                  <img src={img.url} alt={img.type} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
            {currentProduct.ai_raw_analysis?.confidence_notes && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                <strong>AI 검수 참고 메모:</strong> {currentProduct.ai_raw_analysis.confidence_notes}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            {currentProduct.status === 'analyzing' ? (
              <div className="py-20 flex flex-col items-center justify-center text-center space-y-3">
                <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
                <p className="font-semibold text-slate-800">AI가 의류 사진과 라벨을 분석하고 있습니다...</p>
                <p className="text-xs text-slate-500">완료되면 자동으로 검수 입력창이 열립니다.</p>
              </div>
            ) : currentProduct.status === 'analysis_failed' ? (
              <div className="py-16 flex flex-col items-center justify-center text-center space-y-4">
                <AlertTriangle className="w-10 h-10 text-red-500" />
                <div>
                  <p className="font-bold text-red-700">AI 분석에 실패했습니다</p>
                  <p className="text-sm text-slate-600 mt-1">{currentProduct.ai_error}</p>
                </div>
                <button
                  onClick={() => handleRetryAnalysis(currentProduct)}
                  className="flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-lg text-sm font-semibold"
                >
                  <RotateCcw className="w-4 h-4" />이 상품만 다시 분석 시도
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      브랜드명 (AI 추출)
                    </label>
                    <input
                      type="text"
                      value={formState.brand || ''}
                      onChange={(e) => setFormState({ ...formState, brand: e.target.value })}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      표기 사이즈 (AI 추출)
                    </label>
                    <input
                      type="text"
                      value={formState.labeled_size || ''}
                      onChange={(e) => setFormState({ ...formState, labeled_size: e.target.value })}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      상품 카테고리 (실측 항목 자동 변경)
                    </label>
                    <select
                      value={activeCategory}
                      onChange={(e) =>
                        setFormState({ ...formState, category: e.target.value as ProductCategory })
                      }
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
                    >
                      {(['상의', '하의', '외투', '원피스', '기타'] as ProductCategory[]).map(
                        (cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      세부 품목
                    </label>
                    <input
                      type="text"
                      value={formState.sub_category || ''}
                      onChange={(e) => setFormState({ ...formState, sub_category: e.target.value })}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      주요 색상
                    </label>
                    <input
                      type="text"
                      value={formState.primary_color || ''}
                      onChange={(e) => setFormState({ ...formState, primary_color: e.target.value })}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      소재 (케어라벨 기준)
                    </label>
                    <input
                      type="text"
                      value={formState.material || ''}
                      onChange={(e) => setFormState({ ...formState, material: e.target.value })}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 space-y-3">
                  <h3 className="text-xs font-bold text-slate-700 uppercase">
                    실측 사이즈 직접 입력 ({activeCategory} 기준)
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {measurementFields.map((field) => (
                      <div key={field.key}>
                        <label className="block text-xs text-slate-500 mb-1">{field.label}</label>
                        <input
                          type="number"
                          placeholder="0"
                          value={formState.measurements?.[field.key] || ''}
                          onChange={(e) =>
                            setFormState({
                              ...formState,
                              measurements: {
                                ...(formState.measurements || {}),
                                [field.key]: e.target.value,
                              },
                            })
                          }
                          className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm bg-white"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm space-y-1">
                  <p className="font-semibold text-emerald-900">키즈클로젯 실측 기준 추천</p>
                  <p>{recommendation ? (recommendation.sizes.length ? recommendation.sizes.join(' / ') + ' 사이즈' : '모든 입력 실측에 일치하는 사이즈 없음 — 실물 검수 필요') : (activeCategory === '상의' || activeCategory === '하의' ? '실측을 두 항목 이상 입력해 주세요.' : '해당 품목의 별도 실측 기준표가 없어 자동 추천하지 않습니다.')}</p>
                  <p className="text-xs text-slate-600">라벨 표기는 그대로 유지됩니다. 추천은 참고용이며 최종 판매 사이즈는 운영자가 판단해 주세요.</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      판매 가격 (원)
                    </label>
                    <input
                      type="number"
                      step={1000}
                      value={formState.price || ''}
                      onChange={(e) => setFormState({ ...formState, price: Number(e.target.value) })}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      상품 상태 등급
                    </label>
                    <select
                      value={formState.condition_grade || 'A (사용감 적음)'}
                      onChange={(e) =>
                        setFormState({ ...formState, condition_grade: e.target.value })
                      }
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
                    >
                      <option value="S (새상품급/택포함)">S (새상품급/택포함)</option>
                      <option value="A (사용감 적음)">A (사용감 적음)</option>
                      <option value="B (자연스러운 중고감)">B (자연스러운 중고감)</option>
                      <option value="C (하자 있음/할인가)">C (하자 있음/할인가)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    하자 및 특이사항 (AI 관찰 후보 확인 후 수정)
                  </label>
                  <textarea
                    rows={2}
                    value={formState.defects || ''}
                    onChange={(e) => setFormState({ ...formState, defects: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>

                <div className="flex items-center justify-between pt-2 border-t">
                  <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={formState.is_sellable ?? true}
                      onChange={(e) =>
                        setFormState({ ...formState, is_sellable: e.target.checked })
                      }
                      className="rounded text-indigo-600"
                    />
                    <span>검수 통과 (판매 가능 상품)</span>
                  </label>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleCompleteReview(false)}
                      className="flex items-center gap-1.5 px-4 py-2.5 border border-slate-300 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <FileText className="w-4 h-4" />
                      검수 완료 후 게시글 생성
                    </button>

                    {selectedIndex < products.length - 1 && (
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleCompleteReview(true)}
                        className="flex items-center gap-1.5 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-semibold"
                      >
                        <Save className="w-4 h-4" />
                        저장 후 다음 상품 검수
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ContinuousReviewPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500">워크스페이스 준비 중...</div>}>
      <ReviewWorkspaceContent />
    </Suspense>
  );
}