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
    const validPosts = samplePosts.filter((p) => p.trim().length > 10);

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

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: styleRuleSchema,
        temperature: 0.2,
      },
    });

    const rules = JSON.parse(response.text!);
    return NextResponse.json({ success: true, rules });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || '스타일 분석 실패' }, { status: 500 });
  }
}