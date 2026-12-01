'use client';

import React, { useEffect, useState, useCallback, Suspense } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Product } from '@/types/relist';
import { Sparkles, Copy, Check, Save, ArrowLeft, CheckCircle2 } from 'lucide-react';

function ProductDetailContent() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const supabase = createClient();

  const [product, setProduct] = useState<Product | null>(null);
  const [postText, setPostText] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [selectedImage, setSelectedImage] = useState(0);

  const fetchProduct = useCallback(async () => {
    if (!id) return;
    const { data } = await supabase.from('products').select('*').eq('id', id).single();
    if (data) {
      const prod = data as Product;
      setProduct(prod);
      if (prod.final_post_text) {
        setPostText(prod.final_post_text);
      }
    }
  }, [id, supabase]);

  useEffect(() => {
    fetchProduct();
  }, [fetchProduct]);

  const handleGenerateCopy = async () => {
    if (!product) return;
    if (postText && !window.confirm('기존 판매 게시글과 사진 문구를 새로 생성할까요?')) return;
    setIsGenerating(true);
    try {
      const res = await fetch('/api/generate-copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: product.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '게시글 생성 실패');
      await fetchProduct();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveText = async (markPublished = false) => {
    if (!product) return;
    setIsSaving(true);

    const isEdited =
      product.generated_copy?.full_post_text &&
      product.generated_copy.full_post_text !== postText;

    const updatedMetrics = {
      ...product.metrics,
      copy_was_edited: Boolean(isEdited),
      ...(markPublished ? { published_at: new Date().toISOString() } : {}),
    };

    const { error } = await supabase
      .from('products')
      .update({
        final_post_text: postText,
        status: markPublished ? 'published' : product.status,
        metrics: updatedMetrics,
        updated_at: new Date().toISOString(),
      })
      .eq('id', product.id);

    if (error) {
      alert('저장 실패: ' + error.message);
      setIsSaving(false);
      return;
    }
    await fetchProduct();
    setIsSaving(false);
    if (markPublished) {
      alert('게시 완료 상태로 변경되었습니다.');
    }
  };

  const handleCopyToClipboard = async () => {
    if (!postText) return;
    await navigator.clipboard.writeText(postText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!product) {
    return <div className="p-8 text-center text-slate-500">상품 정보를 불러오는 중...</div>;
  }

  return (
    <div className="max-w-6xl mx-auto p-4 md:p-8 space-y-6">
      <div className="flex items-center justify-between">
        <button
          onClick={() => router.push('/products')}
          className="flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          상품 목록으로
        </button>

        <span className="text-xs font-bold px-3 py-1 rounded-full bg-indigo-50 text-indigo-700">
          현재 상태: {product.status}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="aspect-square bg-slate-100 rounded-lg overflow-hidden">
              {product.images[selectedImage] && (
                <img
                  src={product.images[selectedImage].url}
                  alt="대표 사진"
                  className="w-full h-full object-contain"
                />
              )}
            </div>
            <div className="grid grid-cols-4 gap-2">
              {product.images.map((img, i) => (
                <button key={i} type="button" onClick={() => setSelectedImage(i)} aria-label={`사진 ${i + 1} 보기`} aria-pressed={selectedImage === i} className="rounded border border-slate-200 overflow-hidden">
                  <img src={img.url} alt={`사진 ${i + 1}`} className="aspect-square object-cover w-full" />
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 text-sm">
            <h2 className="font-bold text-slate-900 border-b pb-2">검수 확정 데이터</h2>
            <div className="flex justify-between py-1">
              <span className="text-slate-500">브랜드</span>
              <span className="font-semibold">{product.brand || '미확인'}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-500">표기 사이즈</span>
              <span className="font-semibold">{product.labeled_size || '미확인'}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-500">분류/색상</span>
              <span className="font-semibold">
                {product.sub_category || product.category} ({product.primary_color})
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-500">판매 가격</span>
              <span className="font-bold text-indigo-600">
                {product.price ? `${product.price.toLocaleString()}원` : '가격 미정'}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4">
            <div>
              <h1 className="text-xl font-bold text-slate-900">판매 게시글 생성 및 편집</h1>
              <p className="text-xs text-slate-500 mt-1">
                양식 설정에 저장된 상점 문체와 필수 안내 문구가 자동 결합됩니다.
              </p>
            </div>

            <button
              type="button"
              disabled={isGenerating || isSaving}
              onClick={handleGenerateCopy}
              className="flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-400 text-white rounded-lg text-sm font-semibold shrink-0"
            >
              <Sparkles className="w-4 h-4" />
              {isGenerating
                ? '생성 중...'
                : product.generated_copy
                ? '게시글 다시 생성'
                : '판매 게시글 생성'}
            </button>
          </div>

          {product.generated_copy?.photo_captions?.length ? (
            <section className="space-y-3">
              <h2 className="font-bold text-slate-900">사진별 소개 문구</h2>
              {product.generated_copy.photo_captions.map(caption => (
                <div key={caption.image_index} className="flex gap-3 rounded-lg border p-3">
                  {product.images[caption.image_index] && <img src={product.images[caption.image_index].url} alt={`사진 ${caption.image_index + 1}`} className="w-20 h-20 object-contain rounded" />}
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-slate-500">사진 {caption.image_index + 1}</p>
                    <p className="font-semibold">{caption.headline}</p>
                    <p className="text-sm">{caption.detail}</p>
                    <button type="button" className="text-xs text-indigo-700 mt-2" onClick={async () => {
                      try { await navigator.clipboard.writeText(caption.headline + '\n' + caption.detail); alert('문구를 복사했습니다.'); }
                      catch { alert('복사하지 못했습니다.'); }
                    }}>문구 복사</button>
                  </div>
                </div>
              ))}
            </section>
          ) : null}

          {product.generated_copy?.title_candidates && (
            <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-200 space-y-2">
              <span className="text-xs font-bold text-slate-700">추천 상품명 후보 (클릭 시 참고)</span>
              <div className="space-y-1">
                {product.generated_copy.title_candidates.map((title, i) => (
                  <div key={i} className="text-xs text-slate-700 bg-white px-2.5 py-1.5 rounded border">
                    {i + 1}. {title}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              최종 판매 게시글 (자유 수정 가능)
            </label>
            <textarea
              rows={15}
              value={postText}
              onChange={(e) => setPostText(e.target.value)}
              placeholder="상단의 '판매 게시글 생성' 버튼을 누르면 판매자 양식에 맞춰 자동 작성됩니다."
              className="w-full border border-slate-300 rounded-lg p-3.5 text-sm leading-relaxed font-sans"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t">
            <button
              type="button"
              disabled={isGenerating || isSaving || !postText}
              onClick={() => handleSaveText(false)}
              className="flex items-center gap-1.5 px-4 py-2.5 border border-slate-300 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Save className="w-4 h-4" />
              수정 내용 저장
            </button>

            <button
              type="button"
              disabled={!postText}
              onClick={handleCopyToClipboard}
              className="flex items-center gap-1.5 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-sm font-semibold"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              {copied ? '복사 완료!' : '게시글 전체 복사'}
            </button>

            <button
              type="button"
              disabled={isGenerating || isSaving || !postText}
              onClick={() => handleSaveText(true)}
              className="flex items-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold"
            >
              <CheckCircle2 className="w-4 h-4" />
              게시 완료 처리
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ProductDetailAndCopyPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500">상품 상세 준비 중...</div>}>
      <ProductDetailContent />
    </Suspense>
  );
}