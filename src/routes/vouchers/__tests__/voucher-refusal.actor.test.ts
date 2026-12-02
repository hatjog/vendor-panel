// @vitest-environment jsdom
/**
 * v1.17.0 Story 5.5 AC3/AC4 (FR-15, AD-66, ADR-264) — odmowa ponownej realizacji
 * wskazuje osobę z własnego salonu nazwą wyświetlaną, w 4 locale, przez realną
 * konfigurację i18n. Identyfikator zanonimizowany (realizacja spoza salonu) nie
 * jest pokazywany jako nazwa.
 *
 * Runda fix 2 (R-1): błąd NIE jest budowany ręcznie. Każdy przypadek przechodzi
 * przez produkcyjne `voucherFetch` z odpowiedzią HTTP 409 w kształcie koperty
 * backendu (`redemption.actor`), więc mierzony jest realny parser
 * `readRedemptionFact`, a nie atrapa.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

import { createTestI18n } from "../../../i18n/__tests__/test-i18n"
import { voucherFetch } from "../../../lib/client/voucher-client"
import { buildRefusalSentence, refusalFromError } from "../voucher-refusal"

const EXPECTED: Record<string, RegExp> = {
  pl: /przez osobę z Twojego salonu: Anna Kowalska/,
  en: /by Anna Kowalska from your salon/,
  uk: /співробітником вашого салону: Anna Kowalska/,
  de: /von Anna Kowalska aus Ihrem Salon/,
}

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal("fetch", fetchMock)
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => (key === "medusa_auth_token" ? "tok_1" : null),
    setItem: () => undefined,
    removeItem: () => undefined,
  })
})

/** Ciało 409 dokładnie w kształcie `respondToRedemptionError` backendu. */
function backend409(actor: unknown | undefined) {
  const redemption: Record<string, unknown> = {
    redeemed_at: "2026-11-30T10:00:00.000Z",
    redeemed_by: "own_seller",
  }
  if (actor !== undefined) redemption.actor = actor
  return {
    ok: false,
    status: 409,
    json: async () => ({
      code: "VOUCHER_ALREADY_REDEEMED",
      reason: "already_redeemed",
      message: "already",
      redemption,
    }),
  }
}

async function refusalFor(actor: unknown | undefined) {
  fetchMock.mockResolvedValueOnce(backend409(actor))
  const error = await voucherFetch("/vendor/vouchers/GP-1/redeem", {
    method: "POST",
    sellerId: "sel_A",
  }).then(
    () => {
      throw new Error("voucherFetch nie odrzucił odpowiedzi 409")
    },
    (e: unknown) => e,
  )
  const parsed = refusalFromError(error)
  expect(parsed).not.toBeNull()
  return parsed!
}

async function sentence(lng: string, actor: unknown | undefined) {
  const i18n = await createTestI18n(lng)
  const parsed = await refusalFor(actor)
  return {
    parsed,
    text: buildRefusalSentence(
      i18n.t.bind(i18n) as never,
      () => "30.11.2026",
      parsed.refusal,
      parsed.redemption,
    ),
  }
}

describe("Story 5.5 — odmowa wskazuje osobę-aktora (FR-15) przez voucherFetch", () => {
  for (const lng of Object.keys(EXPECTED)) {
    it(`${lng}: nazwa osoby własnego salonu w zdaniu odmowy`, async () => {
      const { parsed, text } = await sentence(lng, { kind: "member", display_name: "Anna Kowalska" })
      expect(parsed.redemption?.redeemed_by_member).toBe("Anna Kowalska")
      expect(text).toMatch(EXPECTED[lng])
      expect(text).not.toContain("__MISSING__")
    })
  }

  it("AC4: identyfikator zanonimizowany nie staje się nazwą — redeemed_by_member null, zdanie bez osoby", async () => {
    const { parsed, text } = await sentence("pl", { kind: "anonymized", anonymized_id: "osoba-1a2b3c4d" })
    expect(parsed.redemption?.redeemed_by_member).toBeNull()
    expect(text).not.toContain("osoba-1a2b3c4d")
    expect(text).toMatch(/Twój salon/)
  })

  it("brak pola `actor` w kopercie (realizacja sprzed 5.5) ⇒ redeemed_by_member null", async () => {
    const { parsed, text } = await sentence("pl", undefined)
    expect(parsed.redemption?.redeemed_by_member).toBeNull()
    expect(parsed.redemption?.redeemed_by).toBe("own_seller")
    expect(text).toMatch(/Twój salon/)
  })
})
