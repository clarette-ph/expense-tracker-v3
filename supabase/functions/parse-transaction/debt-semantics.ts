export function normalizePatternText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function canonicalPartnerName(value: string | null): string | null {
  if (!value) return null;
  const normalized = normalizePatternText(value);

  if (/^(boyfriend|bf|bong)$/.test(normalized)) return "Bông";
  if (/^(girlfriend|gf|teo)$/.test(normalized)) return "Tẻo";

  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * Only mark debts when the message contains a clear debt/repayment phrase.
 * This is intentionally deterministic and does not call an AI model.
 */
export function hasExplicitDebtLanguage(text: string): boolean {
  const t = normalizePatternText(text);

  if (
    /\b(lend|lent|loaned|borrow|borrowed|debt|owe|owed|repay|repaid|repayment)\b/.test(t) ||
    /\b(paid me back|pay me back|paying me back)\b/.test(t)
  ) return true;

  // Vietnamese phrases that are unambiguous after diacritics are normalized.
  if (
    /\bcho vay\b/.test(t) ||
    /\bcho\s+[a-z]+\s+(vay|muon)\b/.test(t) ||
    /\bcho muon\b/.test(t) ||
    /\bmuon tien\b/.test(t) ||
    /\bvay tien\b/.test(t) ||
    /\bno tien\b/.test(t) ||
    /\btra no\b/.test(t) ||
    /\bhoan tra\b/.test(t)
  ) return true;

  // Natural, explicit partner-debt wording that does not necessarily say "tiền".
  // Require the debt verb to be next to a known partner alias to avoid treating
  // unrelated uses of "muốn"/"nó" as debt.
  if (/\b(no|no tien)\s+(bong|teo|boyfriend|girlfriend|bf|gf)\b/.test(t)) return true;
  if (/\bmuon\s+(bong|teo|boyfriend|girlfriend|bf|gf)\s+\d/.test(t)) return true;
  if (/\b(bong|teo|boyfriend|girlfriend|bf|gf)\s+muon minh\s+\d/.test(t)) return true;

  return false;
}

export interface DebtParsedLike {
  debt_partner: string | null;
  debt_reference_id?: string | null;
}

export function enforceDebtSemantics<T extends DebtParsedLike>(parsed: T, inputText: string): T {
  if (!hasExplicitDebtLanguage(inputText)) {
    parsed.debt_partner = null;
    parsed.debt_reference_id = null;
    return parsed;
  }

  parsed.debt_partner = canonicalPartnerName(parsed.debt_partner);

  if (!parsed.debt_partner) {
    const t = normalizePatternText(inputText);
    if (/\b(boyfriend|bf|bong)\b/.test(t)) parsed.debt_partner = "Bông";
    else if (/\b(girlfriend|gf|teo)\b/.test(t)) parsed.debt_partner = "Tẻo";
  }

  return parsed;
}
