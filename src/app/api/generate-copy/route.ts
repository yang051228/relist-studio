import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI, Type, Schema } from '@google/genai';
import { createServerSupabase } from '@/lib/supabase/server';
import { GeneratedCopy } from '@/types/relist';

const copySchema: Schema = {
  type: Type.OBJECT,
  properties: {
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

    const prompt = `당신은 중고·빈티지 의류 상점의 전담 마케터입니다.
아래 [확정된 상품 정보]와 [판매자 상점 작성 규칙]을 엄격히 결합하여 바로 업로드 가능한 판매 게시글을 작성하세요.

[확정된 상품 정보]
- 브랜드: ${product.brand || '미확인'}
- 카테고리: ${product.category} / ${product.sub_category || ''}
- 표기 사이즈: ${product.labeled_size || '미확인'}
- 실측 사이즈(cm): ${JSON.stringify(product.measurements || {})}
- 색상: 주색상 ${product.primary_color || '미확인'} / 보조색상 ${product.secondary_color || '없음'}
- 디자인 특징: ${(product.design_features || []).join(', ')}
- 패턴/스타일: ${product.pattern || ''} / ${(product.style_tags || []).join(', ')}
- 소재: ${product.material || '미확인'}
- 상태 등급: ${product.condition_grade || 'A'}
- 하자 및 특이사항: ${product.defects || '특이사항 없음'}
- 판매 가격: ${product.price ? `${product.price.toLocaleString()}원` : '가격 미정'}

[판매자 상점 작성 규칙]
- 상점명: ${profile?.shop_name || 'Re:List 스토어'}
- 상품명 스타일: ${profile?.title_style || '[브랜드] 핵심특징 품목명'}
- 소개글 문체: ${profile?.tone_style || '친절하고 깔끔한 안내 문체'}
- 실측 표기 방식: ${profile?.measurement_format || '단면 cm 기준 표기'}
- 상태/하자 안내 방식: ${profile?.condition_format || '등급과 실물 상태 솔직 안내'}
- 해시태그 규칙: ${profile?.hashtag_rule || '브랜드, 품목, 스타일 중심 5~8개'}
- 고정 배송 안내: ${profile?.shipping_policy || ''}
- 고정 구매 방법: ${profile?.purchase_method || ''}
- 필수 안내 문구: ${profile?.required_notice || ''}

[주의사항]
1. 확정된 상품 정보에 "미확인"으로 적힌 항목은 지어내지 말고 생략하거나 확인 불가로 자연스럽게 처리하세요.
2. full_post_text에는 상점의 고정 배송 안내, 구매 방법, 필수 안내 문구를 빠짐없이 포함하세요.`;

    const candidateModels = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];
    let response = null;
    let lastError: any = null;

    for (const modelName of candidateModels) {
      try {
        response = await ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: copySchema,
            temperature: 0.4,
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