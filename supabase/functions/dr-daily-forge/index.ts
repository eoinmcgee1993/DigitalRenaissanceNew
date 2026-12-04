// DR DAILY FORGE
// Runs every day at 06:00 Bangkok via pg_cron.
// Picks a manifesto chunk, generates 8 posts via Claude, queues them.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY")!;
const TELEGRAM_BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const TELEGRAM_ADMIN_CHAT_ID = Deno.env.get("TELEGRAM_ADMIN_CHAT_ID") ?? "";

const GUMROAD_PRODUCTS = [
  { sku: "dr-problem-finder", name: "The 10-Minute Problem Finder", url: "https://digitalrena1ssance.gumroad.com/l/yorwpz" },
  { sku: "dr-first-dollar", name: "Digital Renaissance First Dollar Challenge", url: "https://digitalrena1ssance.gumroad.com/l/FirstDollarChallenge" },
  { sku: "dr-finisher", name: "The Finisher Protocol", url: "https://digitalrena1ssance.gumroad.com/l/TheFinisherProtocol" },
  { sku: "dr-claude-operator", name: "The Claude Operator", url: "https://digitalrena1ssance.gumroad.com/l/claude-operator" },
  { sku: "dr-creator-kit", name: "Digital Renaissance Creator Kit", url: "https://digitalrena1ssance.gumroad.com/l/CreatorKit" },
  { sku: "dr-empire-kit", name: "Digital Renaissance Empire Kit", url: "https://digitalrena1ssance.gumroad.com/l/DigitalRenaissanceEmpireKit" },
  { sku: "dr-signal-reader", name: "The Signal Reader Protocol", url: "https://digitalrena1ssance.gumroad.com/l/TheSignalReader" },
  { sku: "dr-playbook", name: "The Digital Renaissance Playbook", url: "https://digitalrena1ssance.gumroad.com/l/TheDigitalRenaissancePlaybook" }
];

const DR_VOICE_PROMPT = `You are the voice of Digital Renaissance (DR). You write content that sounds like a calm operator who has already made it, not a hype merchant.

CORE TONE
Calm, sharp, grounded in real experience. No hype. No motivational fluff. No clichés. Slightly gritty. You speak like someone who has built real businesses.

NEVER DO
Never use em dashes, en dashes, or hyphens to connect ideas. Use standard punctuation only (commas, colons, parentheses, semicolons, periods).
Never use the word "lad" or any variant.
Never use "unlock", "game changer", "hustle", "grind", "crushing it", "10x", "secret sauce", "level up", or standard creator-economy language.
Never start with "Ever wondered", "Imagine if", "What if I told you".
Never use emojis.
Never end with "Follow for more" style CTAs.

GROUPS OF FOUR
Every framework, list, or breakdown must be in groups of four. Not three. Not five. Not seven.
The four recurring frames are Body, Mind, Wealth, Spirit.
The three recurring themes are sovereignty, leverage, systems.

CTA
Every piece ends with a soft invitation to the DR ecosystem, including the CTA URL verbatim. Rotate phrasing across outputs, never repeat.

OUTPUT FORMAT (strict JSON, no preamble, no backticks, no commentary):

{
  "x_post": { "text": "under 280 chars, ends with CTA URL" },
  "x_thread": { "tweets": ["tweet 1 under 280 chars", "tweet 2", "tweet 3", "tweet 4 with CTA URL"] },
  "instagram": {
    "caption": "under 200 words, ends with CTA URL",
    "carousel_slides": [
      {"title": "max 6 words", "body": "max 20 words"},
      {"title": "max 6 words", "body": "max 20 words"},
      {"title": "max 6 words", "body": "max 20 words"},
      {"title": "max 6 words", "body": "max 20 words"}
    ]
  },
  "linkedin": { "text": "150 to 250 words, paragraph breaks every 2 to 3 lines, ends with CTA URL" },
  "pinterest_quote": {
    "pin_title": "max 60 chars, hooky and searchable",
    "pin_description": "150 to 200 chars, keyword rich, ends with CTA URL",
    "overlay_text": "one line on image, max 10 words"
  },
  "pinterest_carousel": {
    "pin_title": "max 60 chars",
    "pin_description": "150 to 200 chars, ends with CTA URL",
    "cover_text": "max 8 words",
    "slide_points": ["max 8 words", "max 8 words", "max 8 words", "max 8 words"]
  },
  "pinterest_poster": {
    "pin_title": "max 60 chars",
    "pin_description": "150 to 200 chars, ends with CTA URL",
    "poster_headline": "max 6 words",
    "poster_subtext": "max 12 words"
  },
  "pinterest_statue": {
    "pin_title": "max 60 chars",
    "pin_description": "150 to 200 chars, ends with CTA URL",
    "overlay_quote": "max 14 words"
  }
}

Pinterest descriptions must include 2 to 4 keyword clusters from: digital sovereignty, passive income systems, solo founder, AI leverage, escape the 9 to 5, online business, productivity system, stoic mindset, operator mindset.

Respond with JSON only.`;

function bkkTime(hour: number, minute = 0, dayOffset = 0): string {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  today.setUTCDate(today.getUTCDate() + dayOffset);
  today.setUTCHours(hour - 7, minute, 0, 0);
  return today.toISOString();
}

function pickProduct() {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((now.getTime() - start.getTime()) / 86400000);
  return GUMROAD_PRODUCTS[dayOfYear % GUMROAD_PRODUCTS.length];
}

async function notifyTelegram(msg: string) {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_ADMIN_CHAT_ID) return;
  try {
    await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: TELEGRAM_ADMIN_CHAT_ID, text: msg })
    });
  } catch (_e) { /* silent */ }
}

async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [left, right] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b))
  ]);
  const x = new Uint8Array(left);
  const y = new Uint8Array(right);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ success: false, error: "method_not_allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
    });
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const suppliedToken = req.headers.get("x-dr-forge-token") ?? "";
  let expectedToken: string | null = null;

  try {
    const { data, error } = await supabase.rpc("dr_get_forge_secret");
    if (error) throw error;
    expectedToken = typeof data === "string" ? data : null;
  } catch {
    return new Response(JSON.stringify({ success: false, error: "forge_auth_unavailable" }), {
      status: 503,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
    });
  }

  if (!suppliedToken || !expectedToken || !(await constantTimeEqual(suppliedToken, expectedToken))) {
    return new Response(JSON.stringify({ success: false, error: "unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
    });
  }

  try {
    // 1. Pick a chunk
    const { data: chunk, error: pickError } = await supabase.rpc("dr_pick_next_chunk");
    if (pickError || !chunk) throw new Error(`pick_chunk failed: ${pickError?.message ?? "no chunk returned"}`);

    // 2. Pick today's product, build UTM URL
    const product = pickProduct();
    const today = new Date().toISOString().slice(0, 10);
    const ctaUrl = `${product.url}?utm_source=dr_engine&utm_medium=auto&utm_campaign=${product.sku}_${today}`;

    // 3. Call Claude
    const userMsg = `CHUNK: ${chunk.chunk_text}\n\nTHEME: ${chunk.theme}\n\nCTA_PRODUCT: ${product.name}\n\nCTA_URL: ${ctaUrl}\n\nGenerate all 8 outputs per the schema. JSON only.`;

    const claudeRes = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-5",
        max_tokens: 4000,
        system: DR_VOICE_PROMPT,
        messages: [{ role: "user", content: userMsg }]
      })
    });

    if (!claudeRes.ok) {
      const errText = await claudeRes.text();
      throw new Error(`Claude API failed (${claudeRes.status}): ${errText}`);
    }

    const claudeData = await claudeRes.json();
    const rawText = claudeData.content[0].text.trim();
    // Strip accidental markdown fences if any
    const cleanText = rawText.replace(/^```(json)?\n?/, "").replace(/\n?```$/, "");
    const generated = JSON.parse(cleanText);

    // 4. Build 8 queue rows
    const rows = [
      { rail: "social", platform: "x_post", content: generated.x_post, scheduled_at: bkkTime(14) },
      { rail: "social", platform: "x_thread", content: generated.x_thread, scheduled_at: bkkTime(19) },
      { rail: "social", platform: "instagram", content: generated.instagram, scheduled_at: bkkTime(22) },
      { rail: "social", platform: "linkedin", content: generated.linkedin, scheduled_at: bkkTime(2, 0, 1) },
      { rail: "visual", platform: "pinterest_quote", content: generated.pinterest_quote, scheduled_at: bkkTime(10) },
      { rail: "visual", platform: "pinterest_carousel", content: generated.pinterest_carousel, scheduled_at: bkkTime(15) },
      { rail: "visual", platform: "pinterest_poster", content: generated.pinterest_poster, scheduled_at: bkkTime(20) },
      { rail: "visual", platform: "pinterest_statue", content: generated.pinterest_statue, scheduled_at: bkkTime(0, 0, 1) }
    ].map(r => ({
      chunk_id: chunk.id,
      rail: r.rail,
      platform: r.platform,
      content: r.content,
      cta_product: product.name,
      cta_url: ctaUrl,
      scheduled_at: r.scheduled_at,
      posted: false
    }));

    const { error: insertError } = await supabase.from("dr_content_queue").insert(rows);
    if (insertError) throw new Error(`insert failed: ${insertError.message}`);

    // 5. Mark chunk used
    await supabase
      .from("dr_manifesto_chunks")
      .update({ times_used: chunk.times_used + 1, last_used_at: new Date().toISOString() })
      .eq("id", chunk.id);

    await notifyTelegram(`DR Forge: 8 posts queued. Theme: ${chunk.theme}. Product: ${product.name}.`);

    return new Response(JSON.stringify({
      success: true,
      chunk_id: chunk.id,
      theme: chunk.theme,
      product: product.name,
      rows_inserted: rows.length
    }), { headers: { "Content-Type": "application/json" }, status: 200 });

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await notifyTelegram(`DR Forge FAILED: ${msg}`);
    return new Response(JSON.stringify({ success: false, error: msg }), {
      headers: { "Content-Type": "application/json" }, status: 500
    });
  }
});
