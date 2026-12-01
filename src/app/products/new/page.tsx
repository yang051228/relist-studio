'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { optimizePhoto } from '@/lib/optimize-photo';
import { ImageRole } from '@/types/relist';
import { Plus, Trash2, Sparkles, AlertCircle, Camera } from 'lucide-react';

interface LocalImageItem {
  file: File;
  preview: string;
  type: ImageRole;
}

interface ProductGroupDraft {
  tempId: string;
  images: LocalImageItem[];
}

const IMAGE_ROLE_LABELS: Record<ImageRole, string> = {
  full: '전체 샷',
  brand_label: '브랜드 라벨',
  size_label: '사이즈 라벨',
  detail: '디자인 디테일',
  defect: '하자/사용감',
};

export default function NewProductBatchPage() {
  const router = useRouter();
  const supabase = createClient();

  const [groups, setGroups] = useState<ProductGroupDraft[]>([
    { tempId: 'group_1', images: [] },
  ]);
  const [demoMode, setDemoMode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const addProductGroup = () => {
    setGroups((prev) => [
      ...prev,
      { tempId: `group_${Date.now()}_${prev.length + 1}`, images: [] },
    ]);
  };

  const removeProductGroup = (tempId: string) => {
    if (groups.length === 1) return;
    setGroups((prev) => prev.filter((g) => g.tempId !== tempId));
  };

  const handleFilesAdded = (tempId: string, files: FileList | null) => {
    if (!files || files.length === 0) return;

    const newItems: LocalImageItem[] = Array.from(files).map((file, index) => ({
      file,
      preview: URL.createObjectURL(file),
      type: index === 0 ? 'full' : 'detail',
    }));

    setGroups((prev) =>
      prev.map((g) =>
        g.tempId === tempId ? { ...g, images: [...g.images, ...newItems] } : g
      )
    );
  };

  const updateImageRole = (tempId: string, imgIndex: number, role: ImageRole) => {
    setGroups((prev) =>
      prev.map((g) => {
        if (g.tempId !== tempId) return g;
        const updated = [...g.images];
        updated[imgIndex] = { ...updated[imgIndex], type: role };
        return { ...g, images: updated };
      })
    );
  };

  const removeImage = (tempId: string, imgIndex: number) => {
    setGroups((prev) =>
      prev.map((g) => {
        if (g.tempId !== tempId) return g;
        return { ...g, images: g.images.filter((_, i) => i !== imgIndex) };
      })
    );
  };

  const handleStartBatchAnalysis = async () => {
    setErrorMsg(null);
    const validGroups = groups.filter((g) => g.images.length > 0);

    if (validGroups.length === 0) {
      setErrorMsg('최소 1개 이상의 상품에 사진을 업로드해 주세요.');
      return;
    }

    if (validGroups.some(g => g.images.length > 12)) {
      setErrorMsg('상품 하나당 사진은 최대 12장까지 등록해 주세요.');
      return;
    }
    setIsSubmitting(true);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push('/login');
        return;
      }

      const batchId = `batch_${Date.now()}`;
      const startedAt = new Date().toISOString();

      for (let idx = 0; idx < validGroups.length; idx++) {
        const group = validGroups[idx];
        const uploadedImages = [];

        for (let imgIdx = 0; imgIdx < group.images.length; imgIdx++) {
          const item = group.images[imgIdx];
          let optimized: File;
          try { optimized = await optimizePhoto(item.file); }
          catch { throw new Error(`상품 ${idx + 1}의 사진 ${imgIdx + 1}을 변환하지 못했습니다. 브라우저에서 열 수 있는 JPG, PNG, WebP 사진을 사용해 주세요.`); }
          const fileExt = 'jpg';
          const filePath = `${user.id}/${batchId}/${group.tempId}_${Date.now()}_${imgIdx}.${fileExt}`;

          const { error: uploadErr } = await supabase.storage
            .from('product-images')
            .upload(filePath, optimized, { contentType: 'image/jpeg' });

          if (uploadErr) throw new Error(`이미지 업로드 실패: ${uploadErr.message}`);

          const { data: publicUrlData } = supabase.storage
            .from('product-images')
            .getPublicUrl(filePath);

          uploadedImages.push({
            url: publicUrlData.publicUrl,
            type: item.type,
          });
        }

        const { data: insertedProduct, error: insertErr } = await supabase
          .from('products')
          .insert({
            seller_id: user.id,
            batch_id: batchId,
            batch_order: idx + 1,
            images: uploadedImages,
            status: 'analyzing',
            is_demo_mode: demoMode,
            metrics: {
              started_at: startedAt,
              ai_completed_at: null,
              reviewed_at: null,
              copy_generated_at: null,
              published_at: null,
              modified_ai_fields: [],
              copy_was_edited: false,
              ai_retry_count: 0,
            },
          })
          .select()
          .single();

        if (insertErr) throw insertErr;

        try {
        const response = await fetch('/api/analyze-product', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            productId: insertedProduct.id,
            images: uploadedImages,
            demoMode,
          }),
        });
        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          await supabase.from('products').update({ status: 'analysis_failed', ai_error: result.error || 'AI 분석 실패. 다시 시도해 주세요.' }).eq('id', insertedProduct.id).eq('seller_id', user.id).eq('status', 'analyzing');
        }
        } catch {
          await supabase.from('products').update({ status: 'analysis_failed', ai_error: '분석 연결이 끊겼습니다. 다시 시도해 주세요.' }).eq('id', insertedProduct.id).eq('seller_id', user.id).eq('status', 'analyzing');
        }
      }

      router.push(`/products/review?batchId=${batchId}`);
    } catch (err: any) {
      setErrorMsg(err.message || '상품 등록 중 오류가 발생했습니다.');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">상품 사진 그룹 등록</h1>
          <p className="text-sm text-slate-500 mt-1">
            상품별로 사진 그룹을 나누어 올리면 각 상품이 섞이지 않고 개별 분석됩니다.
          </p>
        </div>

        <label className="flex items-center gap-2 text-sm bg-slate-100 px-3 py-2 rounded-lg cursor-pointer">
          <input
            type="checkbox"
            checked={demoMode}
            onChange={(e) => setDemoMode(e.target.checked)}
            className="rounded text-indigo-600"
          />
          <span className="font-medium text-slate-700">데모 모드로 테스트 (API 미호출)</span>
        </label>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="space-y-6">
        {groups.map((group, groupIndex) => (
          <div
            key={group.tempId}
            className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="bg-slate-900 text-white text-xs font-bold px-2.5 py-1 rounded">
                  상품 #{groupIndex + 1}
                </span>
                <span className="text-sm text-slate-500">
                  업로드된 사진 {group.images.length}장
                </span>
              </div>

              {groups.length > 1 && (
                <button
                  onClick={() => removeProductGroup(group.tempId)}
                  className="text-slate-400 hover:text-red-600 p-1"
                  title="상품 그룹 삭제"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-indigo-500 rounded-lg p-6 cursor-pointer bg-slate-50 transition">
              <div className="flex items-center gap-2 text-slate-600 font-medium">
                <Camera className="w-5 h-5 text-indigo-600" />
                <span>사진 촬영 또는 다중 선택 업로드</span>
              </div>
              <span className="text-xs text-slate-400 mt-1">
                전체 샷, 브랜드 라벨, 케어/사이즈 라벨, 하자 부위 사진을 함께 선택하세요
              </span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => handleFilesAdded(group.tempId, e.target.files)}
              />
            </label>

            {group.images.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
                {group.images.map((img, imgIdx) => (
                  <div
                    key={imgIdx}
                    className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50 flex flex-col"
                  >
                    <div className="relative aspect-square">
                      <img
                        src={img.preview}
                        alt="미리보기"
                        className="w-full h-full object-cover"
                      />
                      <button
                        onClick={() => removeImage(group.tempId, imgIdx)}
                        className="absolute top-1.5 right-1.5 bg-black/60 text-white rounded-full p-1 hover:bg-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <select
                      value={img.type}
                      onChange={(e) =>
                        updateImageRole(group.tempId, imgIdx, e.target.value as ImageRole)
                      }
                      className="text-xs p-1.5 bg-white border-t border-slate-200 font-medium text-slate-700 focus:outline-none"
                    >
                      {Object.entries(IMAGE_ROLE_LABELS).map(([val, label]) => (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4">
        <button
          type="button"
          onClick={addProductGroup}
          className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2.5 border border-slate-300 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Plus className="w-4 h-4" />
          다음 상품 그룹 추가
        </button>

        <button
          type="button"
          disabled={isSubmitting}
          onClick={handleStartBatchAnalysis}
          className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-3 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-400 text-white rounded-lg text-sm font-semibold shadow-sm"
        >
          <Sparkles className="w-4 h-4" />
          {isSubmitting
            ? '사진 최적화 및 상품별 순차 분석 중...'
            : `총 ${groups.filter((g) => g.images.length > 0).length}개 상품 AI 분석 시작`}
        </button>
      </div>
    </div>
  );
}