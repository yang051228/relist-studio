import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI, Type, Schema } from '@google/genai';
import { createServerSupabase } from '@/lib/supabase/server';
import { ProductImage, AIAnalysisResult } from '@/types/relist';

const analysisSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    brand: {
      type: Type.STRING,
      description: '라벨이나 로고에서 명확히 읽히는 브랜드명. 확인 불가 시 반드시 "미확인" 반환.',
    },
    labeled_size: {
      type: Type.STRING,
      description: '케어라벨이나 목라벨에 표기된 사이즈(예: 100, M, 110호). 확인 불가 시 "미확인" 반환.',
    },
    category: {
      type: Type.STRING,
      enum: ['상의', '하의', '외투', '원피스', '기타'],
      description: '의류 대분류 카테고리',
    },
    sub_category: {
      type: Type.STRING,
      description: '세부 품목명 (예: 맨투맨, 데님 팬츠, 경량 패딩, 니트 가디건)',
    },
    primary_color: {
      type: Type.STRING,
      description: '의류의 주된 색상 (한국어)',
    },
    secondary_color: {
      type: Type.STRING,
      description: '배색, 프린팅, 포인트 색상. 없으면 "없음"',
    },
    design_features: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '넥라인, 핏, 단추/지퍼 형태, 로고 위치, 시보리 등 시각적 디자인 특징 리스트',
    },
    pattern: {
      type: Type.STRING,
      description: '무지, 스트라이프, 체크, 플로럴, 그래픽 프린팅 등 패턴',
    },
    style_tags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '캐주얼, 아메카지, 키즈데일리, 스포티, 빈티지 등 스타일 키워드 3~5개',
    },
    material: {
      type: Type.STRING,
      description: '케어라벨 사진에서 확인되는 혼용률/소재 정보. 라벨이 없거나 흐리면 "미확인"',
    },
    observed_wear_or_defects: {
      type: Type.STRING,
      description: '사진상 육안으로 관찰되는 보풀, 오염, 변색, 늘어남 후보. 특이사항 없으면 "사진상 특이 하자 미관찰 (실물 검수 필요)"',
    },
    confidence_notes: {
      type: Type.STRING,
      description: '조명 왜곡이나 라벨 부재로 인해 판매자가 직접 확인해야 할 항목 안내',
    },
  },
  required: [
    'brand',
    'labeled_size',
    'category',
    'sub_category',
    'primary_color',
    'secondary_color',
    'design_features',
    'pattern',
    'style_tags',
    'material',
    'observed_wear_or_defects',
    'confidence_notes',
  ],
};

// 60초 타임아웃으로 이미지 다중 분석 대기
async function callGeminiWithTimeout(
  ai: GoogleGenAI,
  modelName: string,
  contents: any[],
  timeoutMs = 60000
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await ai.models.generateContent({
      model: modelName,
      contents,
      config: {
        responseMimeType: 'application/json',
        responseSchema: analysisSchema,
        temperature: 0.1,
        abortSignal: controller.signal,
      },
    });
    return response;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: NextRequest) {
  let targetProductId: string | null = null;

  try {
    const supabase = await createServerSupabase();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const body = await req.json();
    const { productId, images, demoMode } = body as {
      productId: string;
      images: ProductImage[];
      demoMode?: boolean;
    };
    targetProductId = productId;

    if (!productId || !images || images.length === 0) {
      return NextResponse.json({ error: '분석할 상품 ID와 이미지가 필요합니다.' }, { status: 400 });
    }

    const { data: ownedProduct, error: ownerError } = await supabase.from('products').select('images').eq('id', productId).eq('seller_id', user.id).single();
    if (ownerError || !ownedProduct) {
      targetProductId = null;
      return NextResponse.json({ error: '상품 정보를 찾을 수 없습니다.' }, { status: 404 });
    }
    const storedImages = ownedProduct.images as ProductImage[];
    if (!Array.isArray(storedImages) || !storedImages.length || images.some(img => !storedImages.some(stored => stored.url === img.url && stored.type === img.type))) {
      targetProductId = null;
      return NextResponse.json({ error: '등록된 상품 사진을 확인해 주세요.' }, { status: 400 });
    }

    if (demoMode) {
      const demoResult: AIAnalysisResult = {
        brand: '미확인 (데모 모드)',
        labeled_size: '미확인 (데모 모드)',
        category: '외투',
        sub_category: '데모 샘플 패딩',
        primary_color: '네이비',
        secondary_color: '화이트',
        design_features: ['후드 퍼 트리밍', '떡볶이 단추(토글)'],
        pattern: '별 패턴',
        style_tags: ['키즈데일리', '캐주얼'],
        material: '미확인 (데모 모드)',
        observed_wear_or_defects: '데모 모드 결과입니다.',
        confidence_notes: '데모 모드에서 생성된 예시 데이터입니다.',
      };

      await supabase
        .from('products')
        .update({
          ai_raw_analysis: demoResult,
          brand: demoResult.brand,
          labeled_size: demoResult.labeled_size,
          category: demoResult.category,
          sub_category: demoResult.sub_category,
          primary_color: demoResult.primary_color,
          secondary_color: demoResult.secondary_color,
          design_features: demoResult.design_features,
          pattern: demoResult.pattern,
          style_tags: demoResult.style_tags,
          material: demoResult.material,
          defects: demoResult.observed_wear_or_defects,
          is_demo_mode: true,
          ai_error: null,
          status: 'pending_review',
        })
        .eq('id', productId)
        .eq('seller_id', user.id);

      return NextResponse.json({ success: true, analysis: demoResult, isDemo: true });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey.startsWith('여기에_')) {
      throw new Error('GEMINI_API_KEY가 서버 환경변수에 설정되지 않았습니다.');
    }

    await supabase
      .from('products')
      .update({ status: 'analyzing', ai_error: null, is_demo_mode: false })
      .eq('id', productId)
      .eq('seller_id', user.id);

    const imageParts = await Promise.all(
      images.map(async (img) => {
        const url = new URL(img.url);
        if (url.origin !== new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin || !url.pathname.startsWith('/storage/v1/object/')) throw new Error('허용되지 않은 사진 주소입니다.');
        const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
        if (!res.ok) {
          throw new Error(`이미지 다운로드 실패 (상태코드 ${res.status})`);
        }
        const arrayBuffer = await res.arrayBuffer();
        const base64 = Buffer.from(arrayBuffer).toString('base64');
        const mimeType = res.headers.get('content-type')?.split(';')[0] || '';
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType) || arrayBuffer.byteLength > 10 * 1024 * 1024) throw new Error('지원하지 않는 사진 형식 또는 용량입니다.');
        return [
          { text: `[이미지 용도: ${img.type}]` },
          { inlineData: { data: base64, mimeType } },
        ];
      })
    );

    const ai = new GoogleGenAI({ apiKey });

    const prompt = `당신은 키즈클로젯 아동 중고 의류 상품화 전문 검수 AI입니다.
제공된 사진들은 **단 하나의 의류 상품**을 다양한 각도(전체, 브랜드 라벨, 사이즈 라벨, 디테일, 하자)에서 촬영한 것입니다.

[엄격한 분석 원칙]
1. 사진에서 시각적으로 확인되지 않는 정보(흐릿한 라벨의 브랜드, 보이지 않는 혼용률, 표기 없는 사이즈)는 절대 추측하거나 지어내지 말고 반드시 "미확인"으로 반환하십시오.
2. 사진만으로 정확한 cm 실측 수치, 정품 여부, 최종 판매 가능 여부를 단정 짓지 마십시오.
3. 하자나 사용감은 사진에서 육안으로 관찰되는 객관적 현상만 기술하십시오.
4. 브랜드는 브랜드 라벨의 읽히는 글자, 사이즈는 사이즈 라벨의 실제 표기를 우선합니다. 로고 모양만으로 브랜드를 추정하지 말고, 연령과 신장 및 사이즈를 서로 변환하지 마십시오.
5. 소재와 혼용률은 케어라벨에서만 확인하고, 전체 사진의 색감과 디테일 사진의 구조를 교차 확인하십시오. 라벨의 색은 의류 색상으로 사용하지 마십시오.
6. 상하의 세트는 기존 분류 기타와 세부 품목 상하의 세트로 기록하십시오. 상충하거나 흐릿한 정보는 미확인으로 두고 confidence_notes에 확인할 사진과 항목을 적으십시오.`;

    const contents = [prompt, ...imageParts.flat()];

    // 가장 빠르고 안정적인 모델 순차 시도 (각 60초 대기)
    const candidateModels = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];
    let response = null;
    const errorLogs: string[] = [];

    for (const modelName of candidateModels) {
      try {
        response = await callGeminiWithTimeout(ai, modelName, contents, 60000);
        if (response?.text) break;
      } catch (err: any) {
        const msg = err?.name === 'AbortError' ? '60초 응답 초과' : (err?.message || '알 수 없는 오류');
        errorLogs.push(`${modelName}: ${msg}`);
        console.warn(`모델 ${modelName} 실패:`, msg);
      }
    }

    if (!response || !response.text) {
      throw new Error(`AI 분석 실패 내역 -> ${errorLogs.join(' / ')}`);
    }

    const analysis: AIAnalysisResult = JSON.parse(response.text);
    for (const key of ['brand', 'labeled_size', 'category', 'sub_category', 'primary_color', 'secondary_color', 'pattern', 'material', 'observed_wear_or_defects', 'confidence_notes'] as const) {
      if (typeof analysis[key] !== 'string' || !analysis[key].trim()) throw new Error('AI 분석 결과의 필수 정보가 누락되었습니다.');
    }
    if (!['상의', '하의', '외투', '원피스', '기타'].includes(analysis.category) || ![analysis.design_features, analysis.style_tags].every(v => Array.isArray(v) && v.every(s => typeof s === 'string'))) throw new Error('AI 분석 결과 형식이 올바르지 않습니다.');

    const { data: currentProduct } = await supabase
      .from('products')
      .select('metrics')
      .eq('seller_id', user.id)
      .eq('id', productId)
      .single();

    const updatedMetrics = {
      ...(currentProduct?.metrics || {}),
      ai_completed_at: new Date().toISOString(),
    };

    const { error: updateError } = await supabase
      .from('products')
      .update({
        ai_raw_analysis: analysis,
        brand: analysis.brand,
        labeled_size: analysis.labeled_size,
        category: analysis.category,
        sub_category: analysis.sub_category,
        primary_color: analysis.primary_color,
        secondary_color: analysis.secondary_color,
        design_features: analysis.design_features,
        pattern: analysis.pattern,
        style_tags: analysis.style_tags,
        material: analysis.material,
        defects: analysis.observed_wear_or_defects,
        status: 'pending_review',
        ai_error: null,
        metrics: updatedMetrics,
        updated_at: new Date().toISOString(),
      })
      .eq('id', productId)
      .eq('seller_id', user.id);

    if (updateError) throw updateError;

    return NextResponse.json({ success: true, analysis });
  } catch (err: any) {
    console.error('AI Analysis Error:', err);
    if (targetProductId) {
      try {
        const supabase = await createServerSupabase();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('로그인이 필요합니다.');
        await supabase
          .from('products')
          .update({
            status: 'analysis_failed',
            ai_error: err.message || 'AI 이미지 분석 중 오류가 발생했습니다.',
          })
          .eq('id', targetProductId)
          .eq('seller_id', user.id);
      } catch {}
    }
    return NextResponse.json(
      { error: err.message || 'AI 이미지 분석 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}