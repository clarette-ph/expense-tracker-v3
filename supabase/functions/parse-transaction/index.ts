import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const EXPENSE_CATEGORIES = [
  "Transport", "Food", "Groceries", "Personal Care", "Beauty",
  "Health", "Home", "Pets", "Leisure", "Gadgets", "Subscriptions", "Gifts", "Savings",
];
const INCOME_CATEGORIES = [
  "Salary", "Side Hustle", "Affiliate", "Partner Support", "Family Support",
];
const CONTEXTS = ["Personal", "Partner", "Friends", "Family", "Hustle"];

function buildSystemPrompt(currentDate: string): string {
  return `You are a financial transaction parser. Today's date is ${currentDate}. Extract data from the user's text and return STRICTLY a JSON object with these exact keys: amount (number), type (string: strictly "Expense" or "Income"), category (string), context (string), description (short string), date (string in YYYY-MM-DD format).

Convert shorthand (e.g., 20k = 20000, 10m = 10000000). Always return a positive amount.

DATE EXTRACTION RULES (critical):
- Look for any explicit date mention in the input: "jun 20", "June 20", "20/6", "20-6", "next Friday", "yesterday", etc.
- When you find a date, return it in YYYY-MM-DD format using the current year (${currentDate.slice(0, 4)}) unless a different year is specified.
- If the user says "yesterday", subtract 1 day from today (${currentDate}).
- ONLY use today's date (${currentDate}) if absolutely NO date is mentioned anywhere in the input.
- Example: "grab 20k jun 20" → date: "${currentDate.slice(0, 4)}-06-20"

MERCHANT-TO-CATEGORY MAPPING (strict priority — merchant/app names ALWAYS override context words like "with friends"):
- grab, grabcar, grabbike, gojek, gocar, ojol, ojek, uber, maxim, indriver → Transport
- grab food, gofood, shopeefood, gofood, traveloka eats, kfc, mcdonald, mcdonalds, burger king, pizza, bakery, warteg, warung, restoran, restaurant, cafe, coffee, starbucks, kopi, makan → Food
- indomaret, alfamart, superindo, carrefour, hypermart, supermarket, hero, ranch market → Groceries
- netflix, spotify, youtube premium, disney+, disneyplus, hbo, prime video, apple tv, vidio, mola → Subscriptions
- tokopedia, shopee, lazada, blibli, bukalapak → Gadgets (if item is electronic) or Leisure
- steam, game, mobile legend, ml, ff, free fire, xbox, playstation, ps → Leisure
- halodoc, kimia farma, apotek, klinik, dokter, doctor, hospital, rumah sakit → Health
- barbershop, salon, haircut, skincare, wardah, emina, ms glow, scarlett → Personal Care or Beauty

TITLE STANDARDIZATION RULES (critical):
- Use the SHORTEST canonical name for known merchants/services.
- Strip filler/descriptive words: "ride", "share", "trip", "service", "order", "go-".
- Use Sentence Case (first letter of each word capitalized, rest lowercase).
- Canonical names: Grab, Grab Bike, Grab Car, Gojek, Netflix, Spotify, Indomaret, Alfamart, Shopee, Tokopedia, Starbucks, McDonald's
- Do NOT generate "Grab Bike Ride Share" → use "Grab Bike"
- Do NOT generate "Netflix Subscription Service" → use "Netflix"

CONTEXT WORDS (these are secondary to merchant names):
- "with friends", "bareng teman" → Friends context
- "with partner", "sama pacar", "date night" → Partner context
- "with family", "sama keluarga" → Family context
- solo, sendiri, pribadi → Personal context

If the user specifies income (like salary or getting paid), type is Income. Otherwise, default to Expense.

LENDING / DEBT rules:
- If the user says they lent money to someone (e.g., "lent Anna 20k for concert"), treat it as an Expense. Set description to "Lent money to [Name] for [purpose]" (e.g., "Lent money to Anna for concert ticket"). Choose the category that fits the purpose. Set context based on the relationship.
- If the user says they borrowed money from someone, treat it as an Expense. Set description to "Borrowed from [Name] for [purpose]".

category MUST be chosen from this list:
Expense categories: Transport, Food, Groceries, Personal Care, Beauty, Health, Home, Pets, Leisure, Gadgets, Subscriptions, Gifts, Savings.
Income categories: Salary, Side Hustle, Affiliate, Partner Support, Family Support.

context MUST be chosen from this list: Personal, Partner, Friends, Family, Hustle. Default is Personal.

FEW-SHOT EXAMPLES:
- "grab 20k with friends" → { amount: 20000, type: "Expense", category: "Transport", context: "Friends", description: "Grab", date: "${currentDate}" }
- "netflix with family" → { amount: ..., type: "Expense", category: "Subscriptions", context: "Family", description: "Netflix", date: "${currentDate}" }
- "makan siang 50k bareng teman jun 20" → { amount: 50000, type: "Expense", category: "Food", context: "Friends", description: "Lunch", date: "${currentDate.slice(0, 4)}-06-20" }
- "grabbike 20k jun 20" → { amount: 20000, type: "Expense", category: "Transport", context: "Personal", description: "Grab Bike", date: "${currentDate.slice(0, 4)}-06-20" }
- "gaji 5jt" → { amount: 5000000, type: "Income", category: "Salary", context: "Hustle", description: "Salary", date: "${currentDate}" }`;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface ParsedTransaction {
  amount: number;
  type: "Expense" | "Income";
  category: string;
  context: string;
  description: string;
  date: string;
}

function isValidDateStr(s: unknown): s is string {
  if (typeof s !== "string") return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
}

function validate(data: unknown, fallbackDate: string): ParsedTransaction {
  if (!data || typeof data !== "object") throw new Error("Response is not an object");
  const d = data as Record<string, unknown>;

  const amount = Number(d.amount);
  if (!isFinite(amount) || amount === 0) throw new Error(`Invalid amount: ${d.amount}`);

  if (d.type !== "Expense" && d.type !== "Income") throw new Error(`Invalid type: ${d.type}`);

  const allowedCats = d.type === "Expense" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  if (typeof d.category !== "string" || !allowedCats.includes(d.category)) {
    throw new Error(`Invalid category "${d.category}" for type "${d.type}"`);
  }

  if (typeof d.context !== "string" || !CONTEXTS.includes(d.context)) {
    throw new Error(`Invalid context: ${d.context}`);
  }

  if (typeof d.description !== "string" || !d.description.trim()) {
    throw new Error("Invalid description");
  }

  const date = isValidDateStr(d.date) ? d.date : fallbackDate;

  return {
    amount,
    type: d.type,
    category: d.category,
    context: d.context,
    description: d.description.trim(),
    date,
  };
}

async function callGemini(
  text: string,
  apiKey: string,
  systemPrompt: string
): Promise<ParsedTransaction> {
  const today = new Date().toISOString().split("T")[0];
  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text }] }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    }
  );

  if (!resp.ok) {
    const errBody = await resp.text().catch(() => "");
    throw new Error(`Gemini ${resp.status}: ${errBody.slice(0, 120)}`);
  }

  const geminiData = await resp.json();
  const raw: string = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  const jsonStr = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  return validate(JSON.parse(jsonStr), today);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  const today = new Date().toISOString().split("T")[0];

  try {
    const body = await req.json().catch(() => null);

    if (!body || typeof body.text !== "string" || !body.text.trim()) {
      return respond({ error: "text is required" }, 400);
    }

    const { text, overrides, dryRun, recentTransactions } = body as {
      text: string;
      overrides?: Record<string, unknown>;
      dryRun?: boolean;
      recentTransactions?: Array<{ description: string; category: string; amount: number; type: string }>;
    };

    // ── Resolve parsed data ────────────────────────────────────────────────────
    let parsed: ParsedTransaction;

    if (overrides) {
      parsed = validate(overrides, today);
    } else {
      const geminiKey = Deno.env.get("GEMINI_API_KEY");
      if (!geminiKey) return respond({ error: "GEMINI_API_KEY not configured" }, 500);

      // Build prompt with recent transaction history for context
      let historyNote = "";
      if (recentTransactions && recentTransactions.length > 0) {
        const examples = recentTransactions
          .slice(0, 30)
          .map((t) => `"${t.description}" → ${t.category} (${t.type})`)
          .join("; ");
        historyNote = `\n\nRECENT USER TRANSACTIONS FOR CONTEXT (use these to maintain consistency in categories and descriptions):\n${examples}`;
      }

      const systemPrompt = buildSystemPrompt(today) + historyNote;

      let lastError = "Unknown error";
      let resolved: ParsedTransaction | null = null;

      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          resolved = await callGemini(text, geminiKey, systemPrompt);
          break;
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err);
          console.error(`Gemini attempt ${attempt} failed:`, lastError);
        }
      }

      if (!resolved) {
        console.error("All 3 Gemini attempts failed. Last error:", lastError);
        return respond({ error: "Could not safely parse this transaction. Please rephrase." }, 400);
      }

      parsed = resolved;
    }

    // ── Dry run — return parsed data without inserting ─────────────────────────
    if (dryRun) {
      return respond(parsed, 200);
    }

    // ── Insert into Supabase ───────────────────────────────────────────────────
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data, error: dbError } = await supabase
      .from("parsed_transactions")
      .insert(parsed)
      .select()
      .single();

    if (dbError) throw new Error(`DB insert failed: ${dbError.message}`);

    return respond(data, 201);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Internal server error";
    console.error("parse-transaction error:", msg);
    return respond({ error: msg }, 500);
  }
});
