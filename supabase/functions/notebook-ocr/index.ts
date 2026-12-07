import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const auth = req.headers.get('Authorization') ?? '';
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data: { user } } = await supabase.auth.getUser(auth.replace('Bearer ', ''));
    if (!user) return json({ error: 'unauthorized' }, 401);

    const body = await req.json().catch(() => null);
    const image = body?.image;
    if (typeof image !== 'string' || !image.startsWith('data:image/') || image.length > 8_000_000) return json({ error: 'invalid image' }, 400);

    const key = Deno.env.get('LOVABLE_API_KEY');
    if (!key) return json({ error: 'AI not configured' }, 500);

    let res: Response | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      res = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'google/gemini-3.8-flash',
          messages: [
            { role: 'system', content: 'You transcribe handwritten notes. Return ONLY the transcribed text, preserving line breaks and list bullets. Keep the original language (Romanian or English). If nothing is written, return an empty string.' },
            { role: 'user', content: [{ type: 'text', text: 'Transcribe this handwriting.' }, { type: 'image_url', image_url: { url: image } }] },
          ],
        }),
      });
      if (res.ok || res.status === 402 || res.status === 429 || res.status < 500) break;
      await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    }
    if (!res!.ok) return json({ error: res!.status === 402 ? 'credits' : res!.status === 429 ? 'rate_limit' : 'ai_error' }, res!.status);
    const data = await res!.json();
    return json({ text: (data.choices?.[0]?.message?.content ?? '').trim() });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
