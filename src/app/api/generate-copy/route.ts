import { buildKidsclosetCopyPrompt } from '@/lib/integration/copy-prompt.mjs';
import { loadAiPhotos } from '@/lib/ai-photos';
import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI, Type, Schema } from '@google/genai';
import { createServerSupabase } from '@/lib/supabase/server';
import { GeneratedCopy } from '@/types/relist';

const copySchema: Schema = {
  type: Type.OBJECT,
  properties: {
    photo_captions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          image_index: { type: Type.INTEGER },
          headline: { type: Type.STRING },
          detail: { type: Type.STRING },
        },
        required: ['image_index', 'headline', 'detail'],
      },
    },
    title_candidates: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '상점의 title_style 규칙을 반영한 추천 상품명 후보 3가지',
    },
    intro_description: {
      type: Type.STRING,
      description: '상점의 tone_style을 반영한 감성적·설득적 상품 소개 문구 (2~4문장)',
    },
    spec_summary: {
      type: Type.STRING,
      description: '브랜드, 표기 사이즈, 실측 사이즈, 색상, 소재, 상태 등급을 보기 좋게 정리한 스펙 블록',
    },
    hashtags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '상점의 hashtag_rule을 반영한 검색용 해시태그 목록 (# 포함)',
    },
    full_post_text: {
      type: Type.STRING,
      description: '추천 상품명 1순위 + 소개 문구 + 실측/스펙 요약 + 상점 필수 안내 문구(배송/구매방법/교환환불) + 해시태그가 모두 결합된 최종 복사용 판매 게시글 전문',
    },
  },
  required: [
    'photo_captions',
    'title_candidates',
    'intro_description',
    'spec_summary',
    'hashtags',
    'full_post_text',
  ],
};

export async function POST(req: NextRequest) {
  try {
    const supabase = await createServerSupabase();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const { productId } = await req.json();
    if (!productId) {
      return NextResponse.json({ error: '상품 ID가 필요합니다.' }, { status: 400 });
    }

    const { data: product, error: prodErr } = await supabase
      .from('products')
      .select('*')
      .eq('id', productId)
      .eq('seller_id', user.id)
      .single();

    if (prodErr || !product) {
      return NextResponse.json({ error: '상품 정보를 찾을 수 없습니다.' }, { status: 404 });
    }

    const { data: profile } = await supabase
      .from('seller_profiles')
      .select('*')
      .eq('id', user.id)
      .single();

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey.startsWith('여기에_')) {
      return NextResponse.json({ error: 'GEMINI_API_KEY가 설정되지 않았습니다.' }, { status: 500 });
    }

    const ai = new GoogleGenAI({ apiKey });

    const prompt = buildKidsclosetCopyPrompt(product, profile);

    const photos = (Array.isArray(product.images) ? product.images : [])
      .map((img: {url: string; type: string}, image_index: number) => ({ ...img, image_index }))
      .filter((img: {type: string}) => img.type === 'full' || img.type === 'detail');
    const imageParts = await loadAiPhotos(photos as {url: string; type: string; image_index: number}[], img => img.image_index);
    const candidateModels = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];
    let response = null;
    let lastError: any = null;

    for (const modelName of candidateModels) {
      try {
        response = await ai.models.generateContent({
          model: modelName,
          contents: [prompt, ...imageParts],
          config: {
            responseMimeType: 'application/json',
            responseSchema: copySchema,
            temperature: 0.4,
            abortSignal: AbortSignal.timeout(25000),
          },
        });
        if (response?.text) break;
      } catch (err: any) {
        lastError = err;
        console.warn(`게시글 생성 모델 ${modelName} 실패:`, err?.message);
      }
    }

    if (!response || !response.text) {
      throw new Error(lastError?.message || 'AI 게시글 생성 응답을 받지 못했습니다.');
    }

    const generated: GeneratedCopy = JSON.parse(response.text);

    const captions = generated.photo_captions;
    if (!Array.isArray(captions) || captions.length !== photos.length || photos.some((img: {image_index: number}) => captions.filter(c => c.image_index === img.image_index && typeof c.headline === 'string' && c.headline.trim() && typeof c.detail === 'string' && c.detail.trim()).length !== 1)) {
      throw new Error('사진별 문구가 누락되었습니다. 다시 생성해 주세요.');
    }

    const updatedMetrics = {
      ...(product.metrics || {}),
      copy_generated_at: new Date().toISOString(),
    };

    const { error: updateErr } = await supabase
      .from('products')
      .update({
        generated_copy: generated,
        final_post_text: generated.full_post_text,
        metrics: updatedMetrics,
        updated_at: new Date().toISOString(),
      })
      .eq('id', productId)
      .eq('seller_id', user.id);

    if (updateErr) throw updateErr;

    return NextResponse.json({ success: true, generated });
  } catch (err: any) {
    console.error('Generate Copy Error:', err);
    return NextResponse.json(
      { error: err.message || '판매 게시글 생성 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}