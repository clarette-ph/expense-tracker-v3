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

function buildSystemPrompt(today: string): string {
  return `You are a financial transaction parser. Today's date is ${today}. Extract data from the user's text and return STRICTLY a JSON object with these exact keys: amount (number), type (string: strictly "Expense" or "Income"), category (string), context (string), description (short string), date (string in YYYY-MM-DD format).

Convert shorthand (e.g., 20k = 20000, 10m = 10000000, 15tr = 15000000). Always return a positive amount.

DATE EXTRACTION RULES (critical):
- Look for any explicit date mention in the input: "jun 20", "June 20", "20/6", "20-6", "next Friday", "yesterday", etc.
- When you find a date, return it in YYYY-MM-DD format using the current year (${today.slice(0, 4)}) unless a different year is specified.
- If the user says "yesterday", subtract 1 day from today (${today}).
- ONLY use today's date (${today}) if absolutely NO date is mentioned anywhere in the input.
- Example: "grab 20k jun 20" → date: "${today.slice(0, 4)}-06-20"

MULTIPLE TRANSACTIONS:
- If the user provides multiple transactions (e.g., separated by commas, new lines, or "and"), detect all of them.
- In this case, return a JSON ARRAY of objects instead of a single object. 
- Ensure each item in the array follows the same format requirements as a single transaction.

MERCHANT-TO-CATEGORY MAPPING (strict priority — merchant/app names ALWAYS override context words like "with friends"):
- grab, grabcar, grabbike, gojek, gocar, xanh sm, bebike, becar, taki, xe ôm → Transport
- grab food, shopeefood, befood, kfc, phở, bún, cơm, pizza, cafe, coffee, trà sữa, matcha latte, ăn trưa, ăn tối, lunch, dinner, brunch → Food
- winmart, vinmart, kmarket, supermarket, circle k, gs25, siêu thị, chợ, 7 11, 7/11 → Groceries
- netflix, spotify, youtube premium, disney+, disneyplus, hbo, prime video, apple tv, vieon, fptplay, mubi → Subscriptions
- cellphones, shopee, lazada, thế giới di động, tgdd, fpt shop → Gadgets (if item is electronic)
- steam, game, mobile legend, liên quân, pubg, wuthering waves, genshin impact, board game, free fire, xbox, playstation, ps, game, lunite subscription → Leisure
- pharmacity, long châu, nhà thuốc, bệnh viện, phòng khám, bác sĩ, nha khoa, tiền thuốc, hospital → Health
- cắt tóc, gội đầu, shampoo, body wash, salon, nail, spa, mỹ phẩm, skincare, haircut, body care, hair care → Personal Care
- makeup, eyeliner, foundation, cushion, nail curler, nail extension, mascara, chì kẻ mày, son → Beauty

TITLE STANDARDIZATION RULES (critical):
- Use the SHORTEST canonical name for known merchants/services.
- Strip filler/descriptive words: "mua", "đi", "đặt", "trả", "tiền".
- Use Sentence Case (first letter of each word capitalized, rest lowercase).
- Canonical names: Grab, Grab Bike, Grab Car, Gojek, Netflix, Spotify, Xanh SM
- Do NOT generate "Grab Bike Ride Share" or "Đặt xe Grab Bike"→ use "Grab Bike"
- Do NOT generate "Netflix Subscription Service" → use "Netflix"

CONTEXT WORDS (these are secondary to merchant names):
- "with friends", "với bạn", "đồng nghiệp", "bao bạn", "với kiên và huấn" → Friends context
- "with partner", "with boyfriend", "với người yêu", "với bông", "với tẻo", "date night" → Partner context
- "with family", "với gia đình", "với bố mẹ", "với nhà" → Family context
- "một mình", "cá nhân", "tự làm", "tự đi" → Personal context

If the user specifies income (like salary or getting paid), type is Income. Otherwise, default to Expense.

- Use the following categories for Income:
  - "Side Hustle": Use for AI-related work, selling templates, and freelance gigs.
  - "Affiliate": Use specifically for Shopee Affiliate or similar Affiliate commissions.
  - "Salary": Use for typical monthly salary from your job.
  - "Partner Support": Use for boyfriend's support.
  - "Family Support": Use for mom's support.
- Always set context to "Hustle" for Salary, Side Hustle, and Affiliate.
- Set context to "Partner" for Partner Support and "Family" for Family Support.

LENDING / DEBT rules:
- If the user says they lent money to someone (e.g., "lent Anna 20k for concert"), treat it as an Expense. Set description to "Lent money to [Name] for [purpose]" (e.g., "Lent money to Anna for concert ticket"). Choose the category that fits the purpose. Set context based on the relationship.
- If the user says they borrowed money from someone, treat it as an Expense. Set description to "Borrowed from [Name] for [purpose]".

category MUST be chosen from this list:
Expense categories: Transport, Food, Groceries, Personal Care, Beauty, Health, Home, Pets, Leisure, Gadgets, Subscriptions, Gifts, Savings.
Income categories: Salary, Side Hustle, Affiliate, Partner Support, Family Support.

context MUST be chosen from this list: Personal, Partner, Friends, Family, Hustle. Default is Personal.

FEW-SHOT EXAMPLES:
- "nhậu 20k with friends" → { amount: 20000, type: "Expense", category: "Food", context: "Friends", description: "Hangout", date: "${today}" }
- "netflix with family" → { amount: ..., type: "Expense", category: "Subscriptions", context: "Family", description: "Netflix", date: "${today}" }
- "trà sữa 55500 cho người yêu chiều nay" → { amount: 55500, type: "Expense", category: "Food", context: "Partner", description: "Milk tea for my baby", date: "${today}" }
- "grabbike 20k jun 20" → { amount: 20000, type: "Expense", category: "Transport", context: "Personal", description: "Grab Bike", date: "${today}" }
- "lương tháng này 15tr" → { amount: 15000000, type: "Income", category: "Salary", context: "Personal", description: "Salary", date: "${today}" }`;
  
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

interface ParsedTransaction {
  amount: number;
  type: "Expense" | "Income" | "Subscription";
  category: string;
  context: string;
  description: string;
  date: string // DD-MM-YYYY;
  is_coming: boolean;
recurrence_interval: string | null; // 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom_X' | null
  debt_partner: string | null;
}

function isValidDateStr(s: unknown): s is string {
  if (typeof s !== "string") return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
}

function validateSingle(d: Record<string, unknown>, fallbackDate: string): ParsedTransaction {
  const amount = Number(d.amount);
  if (!isFinite(amount) || amount === 0) throw new Error(`Invalid amount: ${d.amount}`);

  // Allow "Expense", "Income", and "Subscription" types
  if (d.type !== "Expense" && d.type !== "Income" && d.type !== "Subscription") {
    throw new Error(`Invalid type: ${d.type}`);
  }

  // Subscriptions fall under Expense Categories for category matching
  const allowedCats = (d.type === "Expense" || d.type === "Subscription") ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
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
    is_coming: false,              // Default value to satisfy TS compiler
    recurrence_interval: null,     // Default value to satisfy TS compiler
    debt_partner: null,            // Default value to satisfy TS compiler
  };
}

function validate(data: unknown, fallbackDate: string): ParsedTransaction | ParsedTransaction[] {
  if (!data) throw new Error("Response is empty");
  
  // If Gemini detected multiple transactions and returned an array
  if (Array.isArray(data)) {
    return data.map((item) => {
      if (typeof item !== "object" || item === null) throw new Error("Array item is not an object");
      return validateSingle(item as Record<string, unknown>, fallbackDate);
    });
  }

  if (typeof data !== "object") throw new Error("Response is not an object");
  return validateSingle(data as Record<string, unknown>, fallbackDate);
}

async function callGemini(
  text: string,
  apiKey: string,
  systemPrompt: string  fallbackDate: string // Add fallbackDate here to keep it consistent
): Promise<ParsedTransaction | ParsedTransaction[]> {
  const today = fallbackDate;
  
  // Use the 3.1 Flash-Lite model
  const model = "gemini-3.1-flash-lite";
  
  // Retry logic: try up to 3 times with increasing wait times
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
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

      if (resp.status === 429) {
        const waitTime = Math.pow(2, attempt) * 1000; // Wait 1s, 2s, 4s...
        console.warn(`Rate limit hit (429). Retrying in ${waitTime}ms...`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
        continue; // Try again
      }

      if (!resp.ok) {
        throw new Error(`Gemini Error ${resp.status}: ${await resp.text()}`);
      }

      const geminiData = await resp.json();
      const raw = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      const jsonStr = raw.replace(/```json|```/g, "").trim();
      return validate(JSON.parse(jsonStr), today);
      
    } catch (err: any) {
      if (attempt === 2) throw err; // If last attempt, throw error
    }
  }
  throw new Error("Failed after 3 retries");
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

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }); // Yields standard YYYY-MM-DD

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

     let resolved: ParsedTransaction | ParsedTransaction[];
      try {
        // callGemini handles its own internal 3-attempt retry logic
        resolved = await callGemini(text, geminiKey, systemPrompt, today);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error("All Gemini attempts failed. Error:", msg);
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

    // .insert(parsed) naturally accepts both a single object or an array of objects.
    // Removing '.single()' prevents database errors when inserting arrays.
    const { data, error: dbError } = await supabase
      .from("parsed_transactions")
      .insert(parsed)
      .select();

    if (dbError) throw new Error(`DB insert failed: ${dbError.message}`);

    // If a single object was sent, return the object. If an array, return the array.
    const responseData = Array.isArray(parsed) ? data : data?.[0];

    return respond(responseData, 201);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Internal server error";
    console.error("parse-transaction error:", msg);
    return respond({ error: msg }, 500);
  }
});
