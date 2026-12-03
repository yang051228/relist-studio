import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase/server';
import { createInventoryEndpoint } from '@/lib/integration/inventory-endpoint.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
  try {
    const read = createInventoryEndpoint({
      authenticate: async () => {
        const supabase = await createServerSupabase();
        const { data, error } = await supabase.auth.getUser();
        return error ? null : data.user;
      },
    });
    const result = await read({
      getOidcToken: async () => {
        // Vercel supplies this header at runtime; Google STS validates the signed token.
        const token = req.headers.get('x-vercel-oidc-token');
        if (!token) throw new Error('Missing runtime identity');
        return token;
      },
    });
    return NextResponse.json(result.body, { status: result.status, headers });
  } catch {
    return NextResponse.json({ error: 'Inventory unavailable' }, { status: 503, headers });
  }
}
