import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const EXPENSE_CATEGORIES = [
  "Transport", "Food", "Groceries", "Personal Care", "Beauty",
  "Health", "Home", "Pets", "Leisure", "Gadgets", "Subscriptions", "Gifts", "Savings", "Work", "Utilities", "Hobbies"
];

const INCOME_CATEGORIES = [
  "Salary", "Side Hustle", "Affiliate", "Partner Support", "Family Support", "Bonus"
];

const CONTEXTS = ["Personal", "Partner", "Friends", "Family", "Hustle", "Work"];

function buildSystemPrompt(): string {
  return `You are a financial transaction parser. Extract data from the user's input and return STRICTLY a JSON object (or JSON array of objects if multiple transactions are detected) matching this TypeScript interface:

interface ParsedTransaction {
  amount: number;                  // Always positive. Cash direction is represented by type.
  type: "Expense" | "Income" | "Subscription";
  category: string;                // Must match allowed lists below.
  context: string;                 // Personal, Partner, Friends, Family, Work, Hustle
  description: string;             // Sentence Case, short, canonical merchant/purpose name.
  date: string;                    // YYYY-MM-DD
  is_coming: boolean;              // True if the date parsed is in the future relative to "Today's date".
  recurrence_interval: string | null; // "daily" | "weekly" | "monthly" | "yearly" | "custom_X" (where X is number of days) or null.
  debt_partner: string | null;     // Name of the person if lent, borrowed, or settling debt.
}

CORE PARSING RULES:
1. SHORTHAND: Convert shorthand (20k = 20000, 15,2tr = 15200000, 10.5m = 10500000).
2. UPCOMING / FUTURE PAYMENTS: If the transaction date parsed is in the future relative to "Today's date", set "is_coming" to true.
3. SUBSCRIPTIONS: Set type to "Subscription". Map "recurrence_interval" (e.g. "every month" -> "monthly", "every 22 days" -> "custom_22", "every 3 months" -> "custom_90").
4. DEBTS & LENDING (STRICT LIMITS):
   - Only treat a transaction as a debt if there is an EXPLICIT lending, borrowing, debt, or repayment phrase (such as "cho vay", "cho mượn", "lend", "lent", "borrow", "borrowed", "vay", "mượn", "nợ", "paid me back", "repayment", "repaid").
   - Sending/giving money to a partner is NOT debt unless the user explicitly says it is a loan/debt. Examples: "send money to Bông", "give boyfriend 200k", "cho Bông 200k" are ordinary transfers/gifts, NOT debt.
   - Do NOT blindly flag any transaction containing a human name as a debt. For example, "mua trà sữa cho Huấn" (buying milk tea for Huan) is a standard Food expense with Friends context, NOT a debt.
   - ALL amounts are positive.
   - Cash direction uses type:
     * I lend someone money -> Expense
     * I borrow money -> Income
     * Someone repays me -> Income
     * I repay someone -> Expense
   - Always set debt_partner for those four debt cases. Debt rows are excluded from normal spending/income reports by the app.
5. LANGUAGE: Description is always in English unless it's proper names (e.g. "Tẻo", "Bông", "Nha Trang"). Auto correct typos and grammar errors (e.g. "bike" instead of "bikr", "food" instead of "foods").
6. PARTNER ALIASES: Treat "boyfriend"/"bf" as Bông and "girlfriend"/"gf" as Tẻo when filling debt_partner. Capitalize proper names.

CATEGORIES:
- Expense/Subscription categories: Transport, Food, Groceries, Personal Care, Beauty, Health, Home, Pets, Leisure, Gadgets, Subscriptions, Gifts, Savings, Work, Utilities, Hobbies.
- Income categories: Salary, Side Hustle, Affiliate, Bonus, Partner Support, Family Support.

CONTEXT: Personal, Partner, Friends, Family, Work, Hustle. Default is Personal. Always use "Hustle" for Salary, Side Hustle, and Affiliate.

CATEGORY VS CONTEXT:
- Category describes WHAT the money was for; context describes WHO/WHAT SETTING it belongs to.
- Work/office wording alone does NOT make the category "Work".
- Commute-like transport phrases such as "work to home", "home to work", and "to office" remain Transport category with Work context.
- Use Work category only for an explicitly work-related purchase/expense whose purpose itself is work (for example office supplies or client printing).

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
- bonus, cashback, hoàn tiền, thưởng → Bonus
- phone bill, 4g, 5g, internet, mobile data, wifi, viettel, vinaphone, mobifone → Utilities
- witchcraft, spells, ritual, wishes, paints, brushes, books, kindle, e-reader, art supplies, canvas → Hobbies

CONTEXT WORDS (these are secondary to merchant names):
- "with friends", "với bạn", "bao bạn", "với kiên và huấn" → Friends context
- "with partner", "with boyfriend", "với người yêu", "với bông", "với tẻo", "date night" → Partner context
- "with family", "với gia đình", "với bố mẹ", "với nhà" → Family context
- "một mình", "cá nhân", "tự làm", "tự đi" → Personal context
- "with colleagues", "với đồng nghiệp", "với sếp", "với công ty", "team building", "đồng nghiệp", commute to/from work or office → Work context

 TITLE STANDARDIZATION RULES (critical):
- Use the SHORTEST canonical name for known merchants/services, but PRESERVE specific trip details if mentioned.
- Strip filler/descriptive words: "mua", "đi", "đặt", "trả", "tiền", "xe".
- Use Sentence case (capitalize the first letter of proper nouns e.g. "Grab Bike", "Grab Car").
- Canonical names: Grab Bike, Grab Car, Gojek, Netflix, Spotify, Xanh SM
- If the user mentions "grab" and trip details (e.g. "grab work to home"), always paraphrase it to include the capitalized brand: "Grab Bike [details]" or "Grab Car [details]" (e.g., "Grab Bike work to home").
- Do NOT generate "Grab Bike Ride Share" or "Đặt xe Grab Bike" → use "Grab Bike"
- Do NOT generate "Netflix Subscription Service" → use "Netflix"`;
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
  debt_reference_id?: string | null;
}

function isValidDateStr(s: unknown): s is string {
  if (typeof s !== "string") return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
}

function validateSingle(item: unknown, fallbackDate: string): ParsedTransaction {
  if (!item || typeof item !== "object") throw new Error("Item is not an object");
  const d = item as Record<string, unknown>;

  // 1. Amount Normalization
  const rawAmount = Number(d.amount);
  if (!isFinite(rawAmount) || rawAmount === 0) throw new Error(`Invalid amount: ${d.amount}`);
  const amount = Math.abs(rawAmount);

  // 2. Type Normalization (e.g. lowercase 'subscription' -> capitalized 'Subscription')
  let type = typeof d.type === "string" ? d.type.trim() : "Expense";
  type = type.charAt(0).toUpperCase() + type.slice(1).toLowerCase();
  if (type !== "Expense" && type !== "Income" && type !== "Subscription") {
    type = "Expense";
  }

  // 3. Category Normalization (e.g. 'Subscription' -> 'Subscriptions')
  let category = typeof d.category === "string" ? d.category.trim() : "";
  if (category === "Subscription" || category === "subscription") {
    category = "Subscriptions";
  }

  const allowedCats = (type === "Expense" || type === "Subscription") ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  // Never silently turn an invalid AI category into believable financial data.
  // Throwing here makes callGemini retry; after the final failed attempt, nothing is inserted.
  if (!allowedCats.includes(category)) {
    throw new Error(`Invalid category "${category}" for ${type}`);
  }

  // 4. Context Normalization (If missing/null, default to 'Personal' instead of crashing)
  let context = typeof d.context === "string" ? d.context.trim() : "Personal";
  if (!CONTEXTS.includes(context)) {
    context = "Personal";
  }

  // 5. Description Normalization (Provide a fallback description if empty)
  let description = typeof d.description === "string" ? d.description.trim() : "";
  if (!description) {
    description = "Transaction";
  }

  const date = isValidDateStr(d.date) ? d.date : fallbackDate;

  // Support both "is_coming" and "is_upcoming" properties seamlessly
  const rawUpcoming = d.is_coming !== undefined ? d.is_coming : d.is_upcoming;
  const is_coming = Boolean(rawUpcoming);

  // Validate recurrence_interval format if present
  let recurrence_interval = null;
  if (typeof d.recurrence_interval === "string") {
    const r = d.recurrence_interval.toLowerCase();
    if (["daily", "weekly", "monthly", "yearly"].includes(r) || r.startsWith("custom_")) {
      recurrence_interval = r;
    }
  }

  return {
    amount,
    type: type as "Expense" | "Income" | "Subscription",
    category,
    context,
    description,
    date,
    is_coming,
    recurrence_interval,
    debt_partner: typeof d.debt_partner === "string" ? d.debt_partner.trim() : null,
    debt_reference_id: typeof d.debt_reference_id === "string" ? d.debt_reference_id.trim() : null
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

function normalizePatternText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function canonicalPartnerName(value: string | null): string | null {
  if (!value) return null;
  const normalized = normalizePatternText(value);

  if (/^(boyfriend|bf|bong)$/.test(normalized)) return "Bông";
  if (/^(girlfriend|gf|teo)$/.test(normalized)) return "Tẻo";

  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function hasExplicitDebtLanguage(text: string): boolean {
  const t = normalizePatternText(text);
  return (
    /\b(lend|lent|loaned|borrow|borrowed|debt|owe|owed|repay|repaid|repayment)\b/.test(t) ||
    /paid me back|pay me back|paying me back/.test(t) ||
    /cho vay|cho muon|vay|muon|no|tra no|hoan tra/.test(t)
  );
}

function enforceDebtSemantics(parsed: ParsedTransaction, inputText: string): ParsedTransaction {
  if (!hasExplicitDebtLanguage(inputText)) {
    parsed.debt_partner = null;
    parsed.debt_reference_id = null;
    return parsed;
  }

  parsed.debt_partner = canonicalPartnerName(parsed.debt_partner);

  // Make the two partner aliases deterministic even if Gemini omits debt_partner.
  if (!parsed.debt_partner) {
    const t = normalizePatternText(inputText);
    if (/\b(boyfriend|bf|bong)\b/.test(t)) parsed.debt_partner = "Bông";
    else if (/\b(girlfriend|gf|teo)\b/.test(t)) parsed.debt_partner = "Tẻo";
  }

  return parsed;
}

function explicitContextFromInput(text: string): string | null {
  const t = normalizePatternText(text);

  // Social context is more specific than merely mentioning a nearby work/office location.
  if (/\b(partner|boyfriend|girlfriend|date night)\b/.test(t) || /nguoi yeu|voi bong|voi teo/.test(t)) return "Partner";
  if (/\b(friends?|friend group)\b/.test(t) || /voi ban|bao ban/.test(t)) return "Friends";
  if (/\b(family|parents?|mom|dad)\b/.test(t) || /gia dinh|bo me|voi nha/.test(t)) return "Family";

  const workPeople =
    /\b(with )?(colleagues?|coworkers?|boss)\b/.test(t) ||
    /voi dong nghiep|voi sep|voi cong ty|team building/.test(t);
  const workCommute =
    /\b(work|office|company)\s+(to|from)\b/.test(t) ||
    /\b(to|from)\s+(work|office|company)\b/.test(t) ||
    /\b(home to work|work to home|home to office|office to home)\b/.test(t) ||
    /di lam|tan lam|den cong ty|tu cong ty/.test(t);

  if (workPeople || workCommute) return "Work";
  if (/\b(personal|alone|myself)\b/.test(t) || /mot minh|ca nhan|tu di|tu lam/.test(t)) return "Personal";
  return null;
}

function chooseRecentPattern(
  recent: RecentTransaction[],
  field: "category" | "context",
): string | null {
  if (recent.length < 2) return null;

  const scores = new Map<string, { score: number; count: number }>();
  recent.slice(0, 8).forEach((item, index) => {
    const value = item[field];
    if (!value) return;

    const recencyWeight = Math.max(1, 8 - index);
    const manuallySet = field === "category"
      ? Boolean(item.category_manually_set)
      : Boolean(item.context_manually_set);
    const correctionMultiplier = manuallySet ? 4 : 1;
    const weight = recencyWeight * correctionMultiplier;

    const existing = scores.get(value) || { score: 0, count: 0 };
    existing.score += weight;
    existing.count += manuallySet ? 2 : 1;
    scores.set(value, existing);
  });

  const ranked = [...scores.entries()].sort((a, b) => b[1].score - a[1].score);
  if (ranked.length === 0) return null;

  const [winner, stats] = ranked[0];
  const totalScore = ranked.reduce((sum, [, value]) => sum + value.score, 0);
  const confidence = totalScore > 0 ? stats.score / totalScore : 0;

  return stats.count >= 2 && confidence >= 0.7 ? winner : null;
}

function minutesInVietnam(iso: string): { date: string; minutes: number } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const date = d.toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
  const hour = Number(d.toLocaleTimeString("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    hour12: false,
  }));
  const minute = Number(d.toLocaleTimeString("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    minute: "2-digit",
    hour12: false,
  }));
  return { date, minutes: hour * 60 + minute };
}

function circularMinuteDistance(a: number, b: number): number {
  const diff = Math.abs(a - b);
  return Math.min(diff, 1440 - diff);
}

function applyLearnedPatterns(
  parsed: ParsedTransaction,
  inputText: string,
  recentTransactions: RecentTransaction[] | undefined,
  nowIso: string,
  today: string,
  useWholeInputContext = true,
): ParsedTransaction {
  if (!recentTransactions?.length || parsed.type === "Subscription") return parsed;

  const normalizedDescription = normalizePatternText(parsed.description);
  const sameDescription = recentTransactions.filter(
    t =>
      normalizePatternText(t.description) === normalizedDescription &&
      t.type.toLowerCase() === parsed.type.toLowerCase()
  );

  const learnedCategory = chooseRecentPattern(sameDescription, "category");
  if (learnedCategory) {
    const allowed = parsed.type === "Income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    if (allowed.includes(learnedCategory)) parsed.category = learnedCategory;
  }

  // For a multi-transaction message, whole-message context can belong to only one item.
  // In that case keep Gemini's per-item context instead of leaking one phrase across every row.
  const explicitContext = useWholeInputContext ? explicitContextFromInput(inputText) : null;
  if (explicitContext) {
    parsed.context = explicitContext;
  } else {
    const learnedContext = chooseRecentPattern(sameDescription, "context");
    if (learnedContext && CONTEXTS.includes(learnedContext)) {
      parsed.context = learnedContext;
    } else if (parsed.date === today) {
      // Time-of-day is a fallback only for transactions logged on the same day.
      // Backfilled rows are excluded because created_at would not represent purchase time.
      const nowLocal = minutesInVietnam(nowIso);
      if (nowLocal) {
        const sameTimeWindow = sameDescription.filter(t => {
          const logged = minutesInVietnam(t.created_at);
          return logged &&
            logged.date === t.date &&
            circularMinuteDistance(logged.minutes, nowLocal.minutes) <= 120;
        });
        const timeContext = chooseRecentPattern(sameTimeWindow, "context");
        if (timeContext && CONTEXTS.includes(timeContext)) parsed.context = timeContext;
      }
    }
  }

  return parsed;
}

async function callGemini(
  text: string,
  apiKey: string,
  systemPrompt: string,
  fallbackDate: string
): Promise<ParsedTransaction | ParsedTransaction[]> {
  const today = fallbackDate;
  // Prefer the current cost-efficient stable model, with a separate model as fallback.
  // A single overloaded model must not block expense logging for minutes.
  const models = ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.5-flash-lite"];
  let lastError: unknown = null;

  for (let attempt = 0; attempt < models.length; attempt++) {
    const model = models[attempt];
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            system_instruction: { parts: [{ text: systemPrompt }] },
            contents: [{
              role: "user",
              parts: [{
                text: attempt === 0
                  ? text
                  : `${text}\n\nRETRY NOTE: The previous response failed. Use only the exact allowed category/context values and return valid JSON.`
              }]
            }],
            generationConfig: { responseMimeType: "application/json" },
          }),
        }
      );

      if (!resp.ok) {
        const detail = await resp.text();
        const error = new Error(`Gemini model ${model} returned HTTP ${resp.status}: ${detail.slice(0, 350)}`);
        lastError = error;
        // Overload, rate limiting, and server errors should fail over immediately.
        if ([429, 500, 502, 503, 504].includes(resp.status) && attempt < models.length - 1) {
          console.warn("Gemini model unavailable; switching model", {
            model, status: resp.status, nextModel: models[attempt + 1]
          });
          continue;
        }
        throw error;
      }

      const geminiData = await resp.json();
      const raw = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      const jsonStr = raw.replace(/```json|```/g, "").trim();
      return validate(JSON.parse(jsonStr), today);
    } catch (err) {
      lastError = err;
      const message = err instanceof Error ? err.message : String(err);
      // Do not log transaction text, prompt, or API key.
      console.error("Gemini attempt failed", {
        attempt: attempt + 1,
        maxAttempts: models.length,
        model,
        errorType: err instanceof Error ? err.name : typeof err,
        message: message.slice(0, 350),
      });
      if (attempt === models.length - 1) break;
      // Short pause only; avoid long spinner loops.
      await new Promise(resolve => setTimeout(resolve, 400));
    } finally {
      clearTimeout(timeout);
    }
  }

  throw lastError instanceof Error ? lastError : new Error("All Gemini model attempts failed");
}

async function callGeminiText(prompt: string, apiKey: string): Promise<string> {
  const model = "gemini-3.1-flash-lite";
  for (let attempt = 0; attempt < 3; attempt++) {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "text/plain" },
        }),
      }
    );

    if (resp.status === 429) {
      const waitTime = Math.pow(2, attempt) * 1000;
      await new Promise(resolve => setTimeout(resolve, waitTime));
      continue;
    }

    if (!resp.ok) throw new Error(`Gemini Error ${resp.status}: ${await resp.text()}`);
    const data = await resp.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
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

    if (!body || typeof body !== "object") {
      return respond({ error: "request body is required" }, 400);
    }

    const mode = typeof body.mode === "string" ? body.mode : "transaction";

    if (mode === "insight") {
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (!prompt) return respond({ error: "prompt is required" }, 400);

      const geminiKey = Deno.env.get("GEMINI_API_KEY");
      if (!geminiKey) return respond({ error: "GEMINI_API_KEY not configured" }, 500);

      try {
        const text = await callGeminiText(prompt, geminiKey);
        return respond({ text }, 200);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return respond({ error: `Insight error: ${msg}` }, 400);
      }
    }

    if (typeof body.text !== "string" || !body.text.trim()) {
      return respond({ error: "text is required" }, 400);
    }

    const { text, overrides, dryRun, recentTransactions } = body as {
      text: string;
      overrides?: Record<string, unknown>;
      dryRun?: boolean;
      recentTransactions?: RecentTransaction[];
    };

    // ── Resolve parsed data ────────────────────────────────────────────────────
let parsed: ParsedTransaction | ParsedTransaction[];

    if (overrides) {
      parsed = validate(overrides, today);
      if (Array.isArray(parsed)) {
        parsed = parsed.map(item => ({
          ...item,
          debt_partner: canonicalPartnerName(item.debt_partner),
        }));
      } else {
        parsed.debt_partner = canonicalPartnerName(parsed.debt_partner);
      }
    } else {
      const geminiKey = Deno.env.get("GEMINI_API_KEY");
      if (!geminiKey) return respond({ error: "GEMINI_API_KEY not configured" }, 500);

      // Recent transactions are used only by deterministic post-processing below.
      // They are intentionally NOT appended to the Gemini prompt, keeping token usage small.

      // 1. System Prompt is completely static (allowing Google to cache it)
      const systemPrompt = buildSystemPrompt();

      // 2. Dynamic information is passed in the user payload
      const userPayload = `
Today's Date: ${today}

User Input to Parse: "${text}"
`;

     try {
        const geminiParsed = await callGemini(userPayload, geminiKey, systemPrompt, today);
        const nowIso = new Date().toISOString();
        parsed = Array.isArray(geminiParsed)
          ? geminiParsed.map(item =>
              applyLearnedPatterns(
                enforceDebtSemantics(item, text),
                text,
                recentTransactions,
                nowIso,
                today,
                false
              )
            )
          : applyLearnedPatterns(
              enforceDebtSemantics(geminiParsed, text),
              text,
              recentTransactions,
              nowIso,
              today,
              true
            );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error("All Gemini attempts failed. Error:", msg);
        // Expose the raw error message directly to your frontend console
        return respond({ error: `Parsing error: ${msg}` }, 400);
      }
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

    // Short-window idempotency: prevent an identical message from being inserted twice
    // when the user retries because the first submission felt slow or unclear.
    const normalizedText = text.trim().toLowerCase().replace(/\s+/g, " ");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalizedText));
    const sourceHash = Array.from(new Uint8Array(digest))
      .map(b => b.toString(16).padStart(2, "0"))
      .join("");

    if (!dryRun && !overrides) {
      const cutoff = new Date(Date.now() - 5 * 60_000).toISOString();
      const [recentTx, recentRecurring] = await Promise.all([
        supabase
          .from("parsed_transactions")
          .select("*")
          .eq("source_hash", sourceHash)
          .gte("created_at", cutoff),
        supabase
          .from("recurring_payments")
          .select("*")
          .eq("source_hash", sourceHash)
          .gte("created_at", cutoff),
      ]);

      const existing = [...(recentTx.data || []), ...(recentRecurring.data || [])];
      if (existing.length > 0) {
        return respond(existing, 200);
      }
    }

    // Dynamic routing helper for single parsed entries
    async function insertParsedTransaction(p: ParsedTransaction) {
      if (p.type === "Subscription") {
        // 1+2. Resolve category and context lookup in parallel to cut database latency in half
        const [catRes, ctxRes] = await Promise.all([
          supabase.from("categories").select("id").eq("name", p.category).maybeSingle(),
          supabase.from("contexts").select("id").eq("name", p.context).maybeSingle()
        ]);

        const catData = catRes.data;
        const ctxData = ctxRes.data;

        // Parse custom interval (e.g. "custom_22" -> interval_type = "custom", interval_days = 22)
        let interval_type = p.recurrence_interval || "monthly";
        let interval_days = null;

        if (interval_type.startsWith("custom_")) {
          interval_days = parseInt(interval_type.replace("custom_", ""));
          interval_type = "custom";
        }

        // 3. Build recurring payment record matching your database and frontend schemas
        const recurringPayload = {
          name: p.description,
          amount: p.amount,
          category_id: catData?.id || null,
          context_id: ctxData?.id || null,
          start_date: p.date,
          interval_type: interval_type, // Writes "custom" or standard (e.g. "monthly")
          interval_days: interval_days, // Writes the parsed integer (e.g. 22)
          next_due_date: p.date,
          is_active: true,
          source_hash: overrides ? null : sourceHash
        };

        const { data, error } = await supabase
          .from("recurring_payments")
          .insert(recurringPayload)
          .select()
          .maybeSingle();

        if (error) throw new Error(`Recurring Insert failed: ${error.message}`);
        return data;
      } else {
        // Normal transaction -> insert straight into parsed_transactions
        const payload = {
          ...p,
          source_hash: overrides ? null : sourceHash,
        };
        const { data, error } = await supabase
          .from("parsed_transactions")
          .insert(payload)
          .select()
          .maybeSingle();

        if (error) throw new Error(`Transaction Insert failed: ${error.message}`);
        return data;
      }
    }

    // Process either a single parsed transaction or an array of transactions
    let result;
    if (Array.isArray(parsed)) {
      result = await Promise.all(parsed.map(item => insertParsedTransaction(item)));
    } else {
      result = await insertParsedTransaction(parsed);
    }

    return respond(result, 201);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Internal server error";
    console.error("parse-transaction error:", msg);
    return respond({ error: msg }, 500);
  }
});
