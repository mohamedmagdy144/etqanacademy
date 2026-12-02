// Edge Function: draft-report
// Receives a small FACTS object for one student (first name only, no contact data, no private notes), asks an AI model
// to phrase it for a parent, and returns TEXT ONLY. The website then validates it and saves it as a DRAFT; a teacher
// must approve before any parent can see it. Costs are controlled in the database (ai_reserve_call: on/off switch,
// monthly cap, per-student daily limit) BEFORE any money is spent.
//
// Secrets (set in Supabase → Edge Functions → Secrets, never in the website):
//   ANTHROPIC_API_KEY   the provider key
//   AI_MODEL            optional, default claude-haiku-5-5
//   AI_PROVIDER         optional, default "anthropic". To use another provider add a branch in complete().
import { createClient } from 'jsr:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const RULES = [
  'Use ONLY the facts supplied. Never invent progress, numbers, surahs, dates or praise.',
  'Describe lessons and observations only. No diagnosis, no personality labels, no comparison with other children.',
  'Be warm and constructive. Phrase difficulties as what we are working on.',
  'If the facts are thin, say so briefly instead of filling the gap.',
  'Write for a parent, in at most 140 words, plain text with no headings or lists.',
];

interface Out { text: string; tokensIn: number; tokensOut: number; model: string }

async function complete(system: string, user: string): Promise<Out> {
  const provider = Deno.env.get('AI_PROVIDER') ?? 'anthropic';
  if (provider !== 'anthropic') throw new Error('unsupported_provider');
  const key = Deno.env.get('ANTHROPIC_API_KEY');
  const model = Deno.env.get('AI_MODEL') ?? 'claude-haiku-5-5';
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key!, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model, max_tokens: 700, system, messages: [{ role: 'user', content: user }] }),
  });
  if (!r.ok) throw new Error(`provider_${r.status}`);
  const j = await r.json();
  const text = (j.content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('\n').trim();
  return { text, tokensIn: j.usage?.input_tokens ?? 0, tokensOut: j.usage?.output_tokens ?? 0, model };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const auth = req.headers.get('Authorization') ?? '';
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return json({ error: 'unauthenticated' }, 401);

  let body: { student_id?: string; facts?: unknown; lang?: string };
  try { body = await req.json(); } catch { return json({ error: 'bad_json' }, 400); }
  const raw = JSON.stringify(body.facts ?? null);
  if (!body.student_id || !body.facts || raw.length > 20000) return json({ error: 'bad_input' }, 400);
  const lang = body.lang === 'en' ? 'English' : 'Arabic';

  // No key configured: say so WITHOUT spending an allowance; the website then uses its plain template.
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return json({ error: 'not_configured' }, 503);

  // Permission, switch, monthly cap, daily limit: all enforced by the database.
  const { data: callId, error: re } = await sb.rpc('ai_reserve_call', { p_student: body.student_id });
  if (re) return json({ error: 'refused', message: re.message }, re.code === '42501' ? 403 : 429);

  try {
    const out = await complete(
      `You write short progress updates for parents of children at a Quran memorization academy.\nRules:\n- ${RULES.join('\n- ')}\nWrite in ${lang}.`,
      `Facts (JSON):\n${raw}`,
    );
    await sb.rpc('ai_finish_call', { p_id: callId, p_in: out.tokensIn, p_out: out.tokensOut, p_ok: true, p_model: out.model });
    return json({ text: out.text, model: out.model, tokens_in: out.tokensIn, tokens_out: out.tokensOut });
  } catch (e) {
    await sb.rpc('ai_finish_call', { p_id: callId, p_in: 0, p_out: 0, p_ok: false, p_model: null });
    return json({ error: 'provider_failed', message: String((e as Error).message).slice(0, 80) }, 502);
  }
});
