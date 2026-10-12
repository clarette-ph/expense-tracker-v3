function assertEquals(actual: unknown, expected: unknown, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, received ${String(actual)}`);
  }
}
import { enforceDebtSemantics, hasExplicitDebtLanguage } from "./debt-semantics.ts";

Deno.test("recognizes explicit English debt wording", () => {
  for (const text of [
    "I lent Bông 200k",
    "I borrowed 200k from Tẻo",
    "Bông paid me back 200k",
    "repayment to girlfriend 200k",
    "I owe Bông 200k",
  ]) assertEquals(hasExplicitDebtLanguage(text), true, text);
});

Deno.test("recognizes clear Vietnamese debt wording", () => {
  for (const text of [
    "cho Bông vay 200k",
    "cho Bông mượn 200k",
    "mượn tiền Bông 200k",
    "vay tiền Tẻo 200k",
    "mình nợ Bông 200k",
    "mình nợ tiền Bông",
    "Bông mượn mình 200k",
    "trả nợ Tẻo 200k",
    "hoàn trả khoản vay 200k",
  ]) assertEquals(hasExplicitDebtLanguage(text), true, text);
});

Deno.test("does not classify ordinary gifts, purchases, or ambiguous words as debt", () => {
  for (const text of [
    "send money to Bông 200k",
    "give boyfriend 200k",
    "cho Bông 200k",
    "mua trà sữa cho Huấn 50k",
    "muốn mua trà sữa 50k",
    "nó mua đồ ăn 50k",
    "đi ăn với Bông 200k",
  ]) assertEquals(hasExplicitDebtLanguage(text), false, text);
});

Deno.test("clears AI-inferred debt partner unless the original message is explicit", () => {
  const ordinary = { debt_partner: "Bông", debt_reference_id: "ref-1" };
  enforceDebtSemantics(ordinary, "send money to Bông 200k");
  assertEquals(ordinary.debt_partner, null);
  assertEquals(ordinary.debt_reference_id, null);

  const debt = { debt_partner: null as string | null, debt_reference_id: null as string | null };
  enforceDebtSemantics(debt, "mình nợ Bông 200k");
  assertEquals(debt.debt_partner, "Bông");
});
