/**
 * v1.17.0 Story 5.3 AC4 (FR-42, AD-66, KU-66.4) — usunięty kontekst sprzedawcy
 * kończy się NAZWANĄ odmową z kodem (`409 MARKET_CONTEXT_REQUIRED`,
 * `403 VENDOR_NOT_MAPPED`), a panel pokazuje zdanie w 4 locale zamiast
 * ogólnego „spróbuj ponownie”. Renderowane przez realną konfigurację i18n.
 */
import { describe, expect, it } from "vitest"

import { createTestI18n } from "../../../i18n/__tests__/test-i18n"
import { VoucherApiError } from "../../../lib/client/voucher-client"
import {
  buildRefusalSentence,
  refusalFromError,
  SELLER_CONTEXT_REFUSAL_I18N_KEYS,
} from "../voucher-refusal"

const EXPECTED: Record<string, Record<string, RegExp>> = {
  pl: { MARKET_CONTEXT_REQUIRED: /nie ma przypisanego rynku/, VENDOR_NOT_MAPPED: /nie jest powiązane z salonem GP/ },
  en: { MARKET_CONTEXT_REQUIRED: /no market assigned/, VENDOR_NOT_MAPPED: /not linked to a GP salon/ },
  uk: { MARKET_CONTEXT_REQUIRED: /не призначено ринок/, VENDOR_NOT_MAPPED: /не пов'язаний із салоном GP/ },
  de: { MARKET_CONTEXT_REQUIRED: /kein Markt zugewiesen/, VENDOR_NOT_MAPPED: /mit keinem GP-Salon verknüpft/ },
}

describe("Story 5.3 — odmowa kontekstu sprzedawcy w panelu (KU-66.4)", () => {
  it("409 MARKET_CONTEXT_REQUIRED bez `reason` jest odmową osi seller_context, nie błędem ogólnym", () => {
    const err = new VoucherApiError(409, "MARKET_CONTEXT_REQUIRED", null, "seller without market")
    expect(refusalFromError(err)).toEqual({
      refusal: { axis: "seller_context", reason: "MARKET_CONTEXT_REQUIRED" },
      redemption: null,
    })
  })

  it("403 VENDOR_NOT_MAPPED jest odmową osi seller_context", () => {
    const err = new VoucherApiError(403, "VENDOR_NOT_MAPPED", null, "not mapped")
    expect(refusalFromError(err)?.refusal).toEqual({ axis: "seller_context", reason: "VENDOR_NOT_MAPPED" })
  })

  it("500 bez kodu NIE jest nazwaną odmową (zostaje błędem ogólnym)", () => {
    expect(refusalFromError(new VoucherApiError(500, null, null, "boom"))).toBeNull()
  })

  it("`reason` maszynowy ma pierwszeństwo przed kodem kontekstu", () => {
    const err = new VoucherApiError(409, "MARKET_CONTEXT_REQUIRED", "expired", "x")
    expect(refusalFromError(err)?.refusal.axis).toBe("voucher")
  })

  for (const lng of Object.keys(EXPECTED)) {
    for (const code of Object.keys(SELLER_CONTEXT_REFUSAL_I18N_KEYS) as Array<keyof typeof SELLER_CONTEXT_REFUSAL_I18N_KEYS>) {
      it(`zdanie odmowy ${code} w locale ${lng} pochodzi z tłumaczenia`, async () => {
        const i18n = await createTestI18n(lng)
        const sentence = buildRefusalSentence(
          (k, o) => i18n.t(k, o as never) as unknown,
          (iso) => iso,
          { axis: "seller_context", reason: code },
          null,
        )
        expect(sentence).toMatch(EXPECTED[lng][code])
        expect(sentence).not.toContain("__MISSING__")
      })
    }
  }
})

describe("Odmowa nośnika rynku /vendor", () => {
  it.each([403, 500])("status %s nie jest odmową 409 nośnika rynku", (status) => {
    expect(refusalFromError(new VoucherApiError(status, "GP_VENDOR_MARKET_CONTEXT_REQUIRED", null, "error"))).toBeNull()
  })
  for (const lng of Object.keys(EXPECTED)) {
    it("GP_VENDOR_MARKET_CONTEXT_REQUIRED używa tłumaczenia rynku w " + lng, async () => {
      const result = refusalFromError(new VoucherApiError(409, "GP_VENDOR_MARKET_CONTEXT_REQUIRED", null, "no market"))
      expect(result?.refusal).toEqual({ axis: "seller_context", reason: "MARKET_CONTEXT_REQUIRED" })
      const i18n = await createTestI18n(lng)
      const key = "voucher.redeem.refused.market_context_required"
      // A distinct resource proves even Polish uses i18n rather than the fallback.
      const original = i18n.getResource(lng, "translation", key)
      try {
        i18n.addResource(lng, "translation", key, "translated-" + lng)
        expect(buildRefusalSentence((k, o) => i18n.t(k, o as never), (iso) => iso, result!.refusal, null))
          .toBe("translated-" + lng)
      } finally {
        i18n.addResource(lng, "translation", key, original)
      }
    })
  }
})
