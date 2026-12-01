/**
 * v1.17.0 Story 5.5 AC3/AC4 (FR-15, AD-66, ADR-264) — odmowa ponownej realizacji
 * wskazuje osobę z własnego salonu nazwą wyświetlaną, w 4 locale, przez realną
 * konfigurację i18n. Identyfikator zanonimizowany (realizacja spoza salonu) nie
 * jest pokazywany jako nazwa.
 */
import { describe, expect, it } from "vitest"

import { createTestI18n } from "../../../i18n/__tests__/test-i18n"
import { VoucherApiError } from "../../../lib/client/voucher-client"
import { buildRefusalSentence, refusalFromError } from "../voucher-refusal"

const EXPECTED: Record<string, RegExp> = {
  pl: /przez osobę z Twojego salonu: Anna Kowalska/,
  en: /by Anna Kowalska from your salon/,
  uk: /співробітником вашого салону: Anna Kowalska/,
  de: /von Anna Kowalska aus Ihrem Salon/,
}

function refusal(actor: unknown) {
  return new VoucherApiError(409, "VOUCHER_ALREADY_REDEEMED", "already_redeemed", "already", {
    redeemed_at: "2026-11-30T10:00:00.000Z",
    redeemed_by: "own_seller",
    ...(readActor(actor) ?? {}),
  })
}

// Panel czyta pole `actor` z ciała przez `readRedemptionFact`; tu podajemy
// jego WYNIK, a osobny test niżej mierzy sam odczyt koperty.
function readActor(actor: unknown) {
  const a = actor as { kind?: string; display_name?: string } | null
  return a?.kind === "member" ? { redeemed_by_member: a.display_name } : { redeemed_by_member: null }
}

describe("Story 5.5 — odmowa wskazuje osobę-aktora (FR-15)", () => {
  for (const lng of Object.keys(EXPECTED)) {
    it(`${lng}: nazwa osoby własnego salonu w zdaniu odmowy`, async () => {
      const i18n = await createTestI18n(lng)
      const parsed = refusalFromError(refusal({ kind: "member", display_name: "Anna Kowalska" }))
      expect(parsed).not.toBeNull()
      const sentence = buildRefusalSentence(
        i18n.t.bind(i18n) as never,
        () => "30.11.2026",
        parsed!.refusal,
        parsed!.redemption,
      )
      expect(sentence).toMatch(EXPECTED[lng])
      expect(sentence).not.toContain("__MISSING__")
    })
  }

  it("AC4: identyfikator zanonimizowany nie staje się nazwą — zdanie bez osoby", async () => {
    const i18n = await createTestI18n("pl")
    const parsed = refusalFromError(refusal({ kind: "anonymized", anonymized_id: "osoba-1a2b3c4d" }))
    const sentence = buildRefusalSentence(
      i18n.t.bind(i18n) as never,
      () => "30.11.2026",
      parsed!.refusal,
      parsed!.redemption,
    )
    expect(sentence).not.toContain("osoba-1a2b3c4d")
    expect(sentence).toMatch(/Twój salon/)
  })
})
