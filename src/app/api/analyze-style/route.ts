import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI, Type, Schema } from '@google/genai';
import { createServerSupabase } from '@/lib/supabase/server';

const styleRuleSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    title_style: {
      type: Type.STRING,
      description: '예시 게시글들의 상품명 조합 패턴 요약 (예: [브랜드] 핵심특징 품목 (사이즈))',
    },
    tone_of_voice: {
      type: Type.STRING,
      description: '문체 특징 (예: 다정하고 깔끔한 존댓말 안내형, 간결한 개조식 정보 전달형)',
    },
    use_emoji: {
      type: Type.BOOLEAN,
      description: '이모지 사용 여부',
    },
    measurement_format: {
      type: Type.STRING,
      description: '실측 표기 포맷 템플릿 (예: 총장 {length}cm / 가슴단면 {chest}cm)',
    },
    post_template: {
      type: Type.STRING,
      description: '예시들의 문단 배치와 구분선을 반영한 재사용 가능한 게시글 뼈대 템플릿',
    },
  },
  required: ['title_style', 'tone_of_voice', 'use_emoji', 'measurement_format', 'post_template'],
};

export async function POST(req: NextRequest) {
  try {
    const supabase = await createServerSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 });

    const { samplePosts } = await req.json() as { samplePosts: string[] };
    const validPosts = Array.isArray(samplePosts) ? samplePosts.filter((p) => typeof p === 'string' && p.trim().length > 10) : [];

    if (validPosts.length === 0) {
      return NextResponse.json({ error: '분석할 판매 게시글 예시를 1개 이상 입력해 주세요.' }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'GEMINI_API_KEY가 설정되지 않았습니다.' }, { status: 500 });
    }

    const ai = new GoogleGenAI({ apiKey });
    const prompt = `다음은 중고 의류 판매자가 기존에 작성했던 판매 게시글 예시들입니다.
이 게시글들의 상품명 구성 방식, 문체, 이모지 사용 습관, 실측 표기 방식, 문단 구조를 분석하여 이 판매자만의 고유한 작성 규칙을 추출해 주세요.

[기존 게시글 예시]
${validPosts.map((post, idx) => `--- 예시 ${idx + 1} ---\n${post}`).join('\n\n')}`;

    const models = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'];
    let rules;
    for (const model of models) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              responseSchema: styleRuleSchema,
              temperature: 0.2,
              abortSignal: AbortSignal.timeout(12000),
            },
          });
          if (!response.text) throw new Error('AI 응답이 비어 있습니다.');
          rules = JSON.parse(response.text);
          break;
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          const status = (err as { status?: number } | null)?.status;
          const transient = status === 503 || status === 429 || /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|timeout|abort/i.test(message);
          if (!transient) {
            if (status === 404 || /404|NOT_FOUND/i.test(message)) break;
            throw err;
          }
          if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }
      if (rules) break;
    }
    if (!rules) {
      return NextResponse.json({ error: '현재 AI 요청이 몰려 작성 규칙을 추출하지 못했어요. 입력한 예시를 유지한 채 잠시 후 다시 시도해 주세요.' }, { status: 503 });
    }
    return NextResponse.json({ success: true, rules });
  } catch (err: any) {
    console.error('Style analysis failed:', err);
    return NextResponse.json({ error: '작성 규칙 추출 중 오류가 발생했어요. 잠시 후 다시 시도해 주세요.' }, { status: 500 });
  }
}