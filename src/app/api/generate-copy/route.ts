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

    const prompt = `당신은 키즈클로젯의 아동 중고 의류 인스타그램 전담 마케터입니다.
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
- 상태 등급: ${product.condition_grade || '미확인'}
- 하자 및 특이사항: ${product.defects || '미확인'}
- 판매 가격: ${product.price ? `${product.price.toLocaleString()}원` : '가격 미정'}

[판매자 상점 작성 규칙]
- 상점명: ${profile?.shop_name || '키즈클로젯'}
- 상품명 스타일: ${profile?.title_style || '색감이나 디자인을 살린 귀여운 한국어 별칭 + 품목명'}
- 소개글 문체: ${profile?.tone_style || '가볍고 다정한 인스타그램 문체, 해요체, 과하지 않은 이모지'}
- 실측 표기 방식: ${profile?.measurement_format || '단면 cm 기준 표기'}
- 상태/하자 안내 방식: ${profile?.condition_format || '등급과 실물 상태 솔직 안내'}
- 해시태그 규칙: ${profile?.hashtag_rule || '브랜드, 품목, 스타일 중심 5~8개'}
- 고정 배송 안내: ${profile?.shipping_policy || ''}
- 고정 구매 방법: ${profile?.purchase_method || ''}
- 필수 안내 문구: ${profile?.required_notice || ''}

[키즈클로젯 상품명 필수 규칙]
브랜드·색상·특징·숫자 사이즈를 나열하지 말고, 색감 또는 디자인을 귀여운 별칭으로 표현한 뒤 품목명을 붙이세요. 브랜드와 표기 사이즈는 정보 블록에 따로 기재하세요. 실제 키클 상품명 예시: 멍멍 체크 셔츠, 럭키 포니 니트 집업, 포근 밀크티 세트, 몽글 폼폼 가디건, 밤하늘 별빛 패딩, 딸기크림 꽈배기 가디건, 체크 미니캉캉 스커트, 토끼 플레어 원피스, 말랑 코튼 셔츠. 예시의 상품 특징을 현재 상품에 임의 적용하지 마세요. 제목 양쪽에 어울리는 이모지를 사용하되 상품명 자체는 간결하게 유지하세요.

[사진별 문구]
전체(full) 및 디테일(detail) 사진에만 사진별 headline과 detail은 제목-설명 관계가 아닌 각각 독립적인 PR 박스 문구입니다. 각 문구는 공백 포함 약 8~18자, 최대 24자, 한 줄로 생성하세요. 두 문구는 사진 안의 서로 다른 관찰 포인트를 다루고 전체 사진 간 같은 포인트를 반복하지 마세요. 이모지 없이 짧은 명사형 또는 자연스러운 해요체를 사용하세요. 예: 동글동글 귀여운 퀼팅 / 은은한 바닐라빛 컬러. 확인되지 않은 보온성, 편안함, 기능성을 단정하지 마세요. image_index는 아래 0부터 시작하는 실제 사진 번호입니다. 사진에 보이는 색감, 포켓, 단추, 지퍼, 패턴 등을 구체적으로 설명하고 사진마다 소재를 반복하지 마세요. 브랜드/사이즈 라벨과 하자 기록용 사진에는 홍보 문구를 생성하지 마세요. 확인되지 않은 특징은 쓰지 마세요.

[게시글 구성]
상품명과 어울리는 이모지, 2~3문장의 가벼운 소개, 🔍 상품 정보, 상품명 |, 브랜드 |, 사이즈 |, 실측 |, 상태 |, 가격 | 순으로 확인된 정보만 작성합니다. 실측의 단위는 숫자마다 반복하지 마세요. 가격은 입력값만 사용하고 미정이면 가격 미정으로 표시하세요. 배송비나 구매 조건은 설정값 외에는 추정하지 마세요.
기존 게시글 예시(문체만 참고, 상품 사실이나 가격을 복사하지 않음): ${JSON.stringify(profile?.example_posts || [])}

[주의사항]
1. 확정된 상품 정보에 "미확인"으로 적힌 항목은 지어내지 말고 생략하거나 확인 불가로 자연스럽게 처리하세요.
2. full_post_text에는 상점의 고정 배송 안내, 구매 방법, 필수 안내 문구를 빠짐없이 포함하세요.`;

    const photos = (Array.isArray(product.images) ? product.images : [])
      .map((img: {url: string; type: string}, image_index: number) => ({ ...img, image_index }))
      .filter((img: {type: string}) => img.type === 'full' || img.type === 'detail');
    const imageParts = await Promise.all(photos.map(async (img: {url: string; image_index: number; type: string}) => {
      const storageOrigin = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin;
      const url = new URL(img.url);
      if (url.origin !== storageOrigin || !url.pathname.startsWith('/storage/v1/object/')) throw new Error('허용되지 않은 사진 주소입니다.');
      const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error('사진을 불러올 수 없습니다.');
      const mimeType = res.headers.get('content-type')?.split(';')[0] || '';
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) throw new Error('지원하지 않는 사진 형식입니다.');
      const bytes = await res.arrayBuffer();
      if (bytes.byteLength > 10 * 1024 * 1024) throw new Error('사진 용량이 너무 큽니다.');
      return [{ text: '사진 번호: ' + img.image_index + ', 용도: ' + img.type }, { inlineData: { mimeType, data: Buffer.from(bytes).toString('base64') } }];
    }));
    const candidateModels = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];
    let response = null;
    let lastError: any = null;

    for (const modelName of candidateModels) {
      try {
        response = await ai.models.generateContent({
          model: modelName,
          contents: [prompt, ...imageParts.flat()],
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