'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { SellerProfile } from '@/types/relist';
import { Sparkles, Save, Plus, Trash2, CheckCircle2 } from 'lucide-react';

export default function SellerSettingsPage() {
  const router = useRouter();
  const supabase = createClient();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [analyzingStyle, setAnalyzingStyle] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const [profile, setProfile] = useState<Partial<SellerProfile>>({
    shop_name: '',
    main_categories: [],
    sales_channels: [],
    title_style: '브랜드 + 핵심특징 + 품목 + 표기사이즈',
    tone_of_voice: '친절하고 깔끔한 안내형',
    use_emoji: true,
    measurement_format: '총장 {length} / 어깨 {shoulder} / 가슴 {chest} / 소매 {sleeve} (cm)',
    shipping_info: '일반택배 3,500원 / 반값택배 1,800원',
    purchase_method: '댓글 또는 DM으로 문의해 주세요.',
    required_notice: '중고 의류 특성상 미세한 사용감이 있을 수 있으며, 교환 및 환불이 어렵습니다.',
    post_template: '',
    sample_posts: [''],
  });

  const [categoryInput, setCategoryInput] = useState('');
  const [channelInput, setChannelInput] = useState('');

  useEffect(() => {
    const loadProfile = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push('/login');
        return;
      }

      const { data } = await supabase
        .from('seller_profiles')
        .select('*')
        .eq('id', user.id)
        .single();

      if (data) {
        setProfile({
          ...data,
          sample_posts: data.sample_posts?.length > 0 ? data.sample_posts : [''],
        });
        setCategoryInput((data.main_categories || []).join(', '));
        setChannelInput((data.sales_channels || []).join(', '));
      }
      setLoading(false);
    };

    loadProfile();
  }, [router, supabase]);

  const handleAnalyzeSamples = async () => {
    setAnalyzingStyle(true);
    try {
      const res = await fetch('/api/analyze-style', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ samplePosts: profile.sample_posts || [] }),
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error);

      setProfile((prev) => ({
        ...prev,
        title_style: data.rules.title_style,
        tone_of_voice: data.rules.tone_of_voice,
        use_emoji: data.rules.use_emoji,
        measurement_format: data.rules.measurement_format,
        post_template: data.rules.post_template,
      }));
      alert('예시 게시글 분석이 완료되어 아래 작성 규칙에 반영되었습니다. 확인 후 저장해 주세요!');
    } catch (err: any) {
      alert(err.message || '스타일 분석 중 오류가 발생했습니다.');
    } finally {
      setAnalyzingStyle(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const parsedCategories = categoryInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const parsedChannels = channelInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const { error } = await supabase.from('seller_profiles').upsert({
      id: user.id,
      shop_name: profile.shop_name || '내 스토어',
      main_categories: parsedCategories,
      sales_channels: parsedChannels,
      title_style: profile.title_style,
      tone_of_voice: profile.tone_of_voice,
      use_emoji: profile.use_emoji,
      measurement_format: profile.measurement_format,
      shipping_info: profile.shipping_info,
      purchase_method: profile.purchase_method,
      required_notice: profile.required_notice,
      post_template: profile.post_template,
      sample_posts: (profile.sample_posts || []).filter((p) => p.trim() !== ''),
      updated_at: new Date().toISOString(),
    });

    setSaving(false);
    if (error) {
      alert('저장 실패: ' + error.message);
    } else {
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2500);
    }
  };

  if (loading) return <div className="p-8 text-slate-500">설정 불러오는 중...</div>;

  return (
    <form onSubmit={handleSave} className="max-w-4xl mx-auto p-4 md:p-8 space-y-8">
      <div className="flex items-center justify-between border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">판매자 프로필 및 양식 규칙 설정</h1>
          <p className="text-sm text-slate-500 mt-1">
            상점별 판매 채널, 문체, 배송 및 필수 안내 문구를 설정하면 모든 상품 게시글에 자동 반영됩니다.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-semibold shadow-sm"
        >
          <Save className="w-4 h-4" />
          {saving ? '저장 중...' : '설정 저장'}
        </button>
      </div>

      {savedToast && (
        <div className="flex items-center gap-2 p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-lg text-sm font-medium">
          <CheckCircle2 className="w-4 h-4" />
          판매자 프로필 및 작성 규칙이 저장되었습니다.
        </div>
      )}

      {/* 섹션 1: 기본 상점 정보 */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900">1. 상점 및 판매 채널 정보</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">상점 / 조직 이름</label>
            <input
              type="text"
              required
              placeholder="예: 키즈클로젯"
              value={profile.shop_name || ''}
              onChange={(e) => setProfile({ ...profile, shop_name: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              주요 판매 상품 유형 (쉼표 구분)
            </label>
            <input
              type="text"
              placeholder="예: 아동복, 키즈 데일리룩, 유아 외투"
              value={categoryInput}
              onChange={(e) => setCategoryInput(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              주력 판매 채널 (쉼표 구분)
            </label>
            <input
              type="text"
              placeholder="예: 인스타그램, 네이버 블로그, 번개장터"
              value={channelInput}
              onChange={(e) => setChannelInput(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
        </div>
      </section>

      {/* 섹션 2: 기존 게시글 AI 스타일 학습 */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              2. 기존 판매 게시글 예시로 작성 규칙 자동 생성 (선택)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              평소 올리던 판매글을 1~3개 붙여넣고 분석을 누르면 상품명 패턴과 문체를 자동 추출합니다.
            </p>
          </div>

          <button
            type="button"
            disabled={analyzingStyle}
            onClick={handleAnalyzeSamples}
            className="flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            {analyzingStyle ? '예시 분석 중...' : 'AI로 작성 규칙 추출'}
          </button>
        </div>

        <div className="space-y-3">
          {(profile.sample_posts || ['']).map((sample, idx) => (
            <div key={idx} className="relative">
              <textarea
                rows={4}
                placeholder={`기존 판매 게시글 예시 #${idx + 1}을 붙여넣으세요...`}
                value={sample}
                onChange={(e) => {
                  const updated = [...(profile.sample_posts || [])];
                  updated[idx] = e.target.value;
                  setProfile({ ...profile, sample_posts: updated });
                }}
                className="w-full border border-slate-300 rounded-lg p-3 text-xs leading-relaxed"
              />
              {(profile.sample_posts?.length || 0) > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const updated = (profile.sample_posts || []).filter((_, i) => i !== idx);
                    setProfile({ ...profile, sample_posts: updated });
                  }}
                  className="absolute top-2 right-2 text-slate-400 hover:text-red-500"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}

          <button
            type="button"
            onClick={() =>
              setProfile({ ...profile, sample_posts: [...(profile.sample_posts || []), ''] })
            }
            className="flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
          >
            <Plus className="w-3.5 h-3.5" />
            예시 게시글 칸 추가
          </button>
        </div>
      </section>

      {/* 섹션 3: 세부 작성 규칙 및 고정 안내 문구 */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900">3. 세부 작성 규칙 및 고정 안내 문구</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">상품명 작성 스타일</label>
            <input
              type="text"
              value={profile.title_style || ''}
              onChange={(e) => setProfile({ ...profile, title_style: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">소개글 문체</label>
            <input
              type="text"
              value={profile.tone_of_voice || ''}
              onChange={(e) => setProfile({ ...profile, tone_of_voice: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">실측 정보 표기 방식</label>
            <input
              type="text"
              value={profile.measurement_format || ''}
              onChange={(e) => setProfile({ ...profile, measurement_format: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-center pt-5">
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={profile.use_emoji ?? true}
                onChange={(e) => setProfile({ ...profile, use_emoji: e.target.checked })}
                className="rounded text-indigo-600"
              />
              <span>소개글에 이모지 사용 허용</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">배송비 안내</label>
            <input
              type="text"
              value={profile.shipping_info || ''}
              onChange={(e) => setProfile({ ...profile, shipping_info: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">구매 방법 안내</label>
            <input
              type="text"
              value={profile.purchase_method || ''}
              onChange={(e) => setProfile({ ...profile, purchase_method: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            필수 안내 문구 (교환/환불 및 중고 유의사항)
          </label>
          <textarea
            rows={2}
            value={profile.required_notice || ''}
            onChange={(e) => setProfile({ ...profile, required_notice: e.target.value })}
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            판매 게시글 기본 템플릿 메모 (AI 참고용)
          </label>
          <textarea
            rows={4}
            value={profile.post_template || ''}
            onChange={(e) => setProfile({ ...profile, post_template: e.target.value })}
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
          />
        </div>
      </section>
    </form>
  );
}