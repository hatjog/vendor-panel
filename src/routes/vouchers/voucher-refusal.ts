/**
 * Odmowa realizacji vouchera — rozpoznanie powodu i zdanie dla sprzedawczyni
 * (v1.16.0 Story 5.5: FR-19, AD-34; ADR-219 §4 człon 3, DW-15-210;
 * ADR-243 `Proposed`).
 *
 * Wydzielone z `voucher-redeem.tsx`, żeby linie call-site'ów ekranu zostały
 * bez zmian (inwentarz tras Story 5.1 jest kotwiczony liniami i nie jest
 * regenerowany — DW-15-294).
 */

import {
  ENTITLEMENT_REFUSAL_I18N_KEYS,
  REDEEM_REFUSAL_I18N_KEYS,
  type EntitlementRefusalReason,
  type RedeemRefusalReason as RefusalReason,
} from "../../i18n/voucher-state-vocabulary"
import {
  VoucherApiError,
  type VoucherRedemptionFact,
} from "../../lib/client/voucher-client"

export type { VoucherRedemptionFact }

// v1.16.0 Story 5.7: ślad realizacji i korekta — re-eksport, żeby import ekranu
// został w tej samej linii (inwentarz tras kotwiczony liniami, DW-15-294).
export {
  readRedemptionTrail,
  VoucherRedemptionTrail,
  type RedemptionTrailEntry,
} from "./voucher-trail"

/**
 * Odmowa rozpoznana przez panel. Trzy osie:
 *   - `voucher`     — powód stanu vouchera z kontraktu v3 (ADR-209),
 *   - `entitlement` — powód stanu uprawnienia (`REDEMPTION_REFUSED`, AC3),
 *   - `unknown`     — serwer przysłał maszynowy `reason`, którego ten build
 *                     panelu nie zna (backend wyprzedza panel o deploy).
 *                     Ekran pokazuje wtedy BEZPIECZNY wariant domyślny, a nie
 *                     surowy klucz, pusty blok ani „spróbuj ponownie” (AC2).
 */
export type PanelRefusal =
  | { axis: "voucher"; reason: RefusalReason }
  | { axis: "entitlement"; reason: EntitlementRefusalReason }
  | { axis: "unknown"; reason: string }
  | { axis: "seller_context"; reason: SellerContextRefusalCode }

/**
 * v1.17.0 Story 5.3 (FR-42, AD-66, KU-66.4): odmowy KONTEKSTU SPRZEDAWCY.
 * Backend odpowiada nimi bez maszynowego `reason` — niosą sam `code`
 * (`lib/vendor-seller-market-context.ts`, `lib/vendor-seller-context.ts`).
 * Bez tej osi panel zwijał je do ogólnego „spróbuj ponownie”, choć ponowienie
 * nic nie zmieni: salon bez rynku albo bez powiązania nie zrealizuje vouchera.
 */
export const SELLER_CONTEXT_REFUSAL_I18N_KEYS = {
  MARKET_CONTEXT_REQUIRED: "voucher.redeem.refused.market_context_required",
  VENDOR_NOT_MAPPED: "voucher.redeem.refused.vendor_not_mapped",
} as const

export type SellerContextRefusalCode = keyof typeof SELLER_CONTEXT_REFUSAL_I18N_KEYS

const SELLER_CONTEXT_FALLBACK: Record<SellerContextRefusalCode, string> = {
  MARKET_CONTEXT_REQUIRED:
    "Twój salon nie ma przypisanego rynku, więc nie można zrealizować vouchera. Nie wykonuj zabiegu — zgłoś to wsparciu.",
  VENDOR_NOT_MAPPED:
    "To konto sprzedawcy nie jest powiązane z salonem GP, więc nie można zrealizować vouchera. Zgłoś to wsparciu.",
}

/**
 * `null` = to nie jest odmowa z maszynowym powodem (błąd sieci, 5xx, odmowa
 * bez `reason`) — ekran zostaje przy ogólnym komunikacie błędu.
 */
export function refusalFromError(
  error: unknown,
): { refusal: PanelRefusal; redemption: VoucherRedemptionFact | null } | null {
  if (!(error instanceof VoucherApiError)) return null
  const reason = error.reason
  // The /vendor carrier refuses before the route using its own market code.
  const code = error.status === 409 && error.code === "GP_VENDOR_MARKET_CONTEXT_REQUIRED"
    ? "MARKET_CONTEXT_REQUIRED"
    : error.code
  if (
    !reason &&
    code &&
    Object.prototype.hasOwnProperty.call(SELLER_CONTEXT_REFUSAL_I18N_KEYS, code)
  ) {
    return {
      refusal: { axis: "seller_context", reason: code as SellerContextRefusalCode },
      redemption: null,
    }
  }
  if (!reason) return null
  const redemption = error.redemption
  if (Object.prototype.hasOwnProperty.call(REDEEM_REFUSAL_I18N_KEYS, reason)) {
    return {
      refusal: { axis: "voucher", reason: reason as RefusalReason },
      redemption,
    }
  }
  if (Object.prototype.hasOwnProperty.call(ENTITLEMENT_REFUSAL_I18N_KEYS, reason)) {
    return {
      refusal: { axis: "entitlement", reason: reason as EntitlementRefusalReason },
      redemption,
    }
  }
  return { refusal: { axis: "unknown", reason }, redemption }
}

/**
 * Bezpieczne zdania domyślne ZASZYTE W KODZIE (AC2). Używane, gdy klucza
 * brakuje w przestrzeni nazw (albo i18n zwraca sam klucz lub sentynel braku)
 * — odmowa nigdy nie staje się surowym kluczem ani pustym ekranem.
 */
const REFUSAL_FALLBACK: Record<RefusalReason | EntitlementRefusalReason, string> = {
  already_redeemed: "Ten voucher został już zrealizowany wcześniej. Nie realizujemy go drugi raz.",
  withdrawn: "Ten voucher został wycofany i nie można go zrealizować.",
  expired: "Ten voucher wygasł i nie można go zrealizować.",
  refunded: "Ten voucher został zwrócony, więc nie można go zrealizować.",
  not_redeemable:
    "Stan tego vouchera nie pozwala na realizację. Zgłoś to wsparciu, podając kod vouchera.",
  not_yet_active: "Ten voucher nie jest jeszcze aktywny, więc nie można go zrealizować.",
  entitlement_not_redeemable:
    "Tego vouchera nie można zrealizować w jego obecnym stanie. Zgłoś to wsparciu, podając kod vouchera.",
}

export const UNKNOWN_REFUSAL_FALLBACK =
  "Nie można zrealizować tego vouchera. Nie wykonuj zabiegu — sprawdź kod ponownie albo zgłoś to wsparciu, podając kod vouchera."

const REDEEMED_DETAIL_FALLBACK =
  "Ten voucher został już zrealizowany {{when}} przez {{by}}. Nie realizujemy go drugi raz."
const REDEEMED_WHEN_FALLBACK =
  "Ten voucher został już zrealizowany {{when}}. Nie realizujemy go drugi raz."
const REDEEMED_BY_OWN_SELLER_FALLBACK = "Twój salon"
// v1.17.0 Story 5.5 (AD-66, FR-15): osoba-aktor z własnego salonu. Bez
// „stanowiska” (AA-9, §16 D-21) i bez e-maila — sama nazwa wyświetlana.
const REDEEMED_BY_MEMBER_FALLBACK =
  "Ten voucher został już zrealizowany {{when}} przez osobę z Twojego salonu: {{name}}. Nie realizujemy go drugi raz."

type LooseT = (key: string, options?: Record<string, unknown>) => unknown

function interpolate(template: string, values?: Record<string, string>): string {
  if (!values) return template
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, name: string) =>
    name in values ? values[name] : m,
  )
}

/**
 * `t()` z gwarancją niepustego zdania: brak klucza, wartość pusta, zwrócony
 * sam klucz albo sentynel braku ⇒ zdanie domyślne z kodu. Wyjątek i18n też
 * kończy się zdaniem domyślnym (skutek nazwany, nie cichy — NFR-4).
 */
export function safeTranslate(
  t: LooseT,
  key: string,
  fallback: string,
  values?: Record<string, string>,
): string {
  let out: unknown
  try {
    out = t(key, { ...(values ?? {}), defaultValue: interpolate(fallback, values) })
  } catch {
    return interpolate(fallback, values)
  }
  if (
    typeof out !== "string" ||
    !out.trim() ||
    out.includes(key) ||
    out.includes("__MISSING__")
  ) {
    return interpolate(fallback, values)
  }
  return out
}

/** Zdanie odmowy: powód z osi + fakt realizacji („kiedy i przez kogo”, AC1). */
export function buildRefusalSentence(
  t: LooseT,
  formatWhen: (iso: string) => string,
  refusal: PanelRefusal,
  redemption: VoucherRedemptionFact | null,
): string {
  if (refusal.axis === "unknown") {
    return safeTranslate(t, "voucher.redeem.refused.unknown", UNKNOWN_REFUSAL_FALLBACK)
  }
  if (refusal.axis === "seller_context") {
    return safeTranslate(
      t,
      SELLER_CONTEXT_REFUSAL_I18N_KEYS[refusal.reason],
      SELLER_CONTEXT_FALLBACK[refusal.reason],
    )
  }
  if (refusal.axis === "entitlement") {
    return safeTranslate(
      t,
      ENTITLEMENT_REFUSAL_I18N_KEYS[refusal.reason],
      REFUSAL_FALLBACK[refusal.reason],
    )
  }
  if (refusal.reason === "already_redeemed" && redemption?.redeemed_at) {
    const when = formatWhen(redemption.redeemed_at)
    if (redemption.redeemed_by === "own_seller" && redemption.redeemed_by_member) {
      return safeTranslate(
        t,
        "voucher.redeem.refused.already_redeemed_by_member",
        REDEEMED_BY_MEMBER_FALLBACK,
        { when, name: redemption.redeemed_by_member },
      )
    }
    if (redemption.redeemed_by === "own_seller") {
      const by = safeTranslate(
        t,
        "voucher.redeem.refused.redeemed_by_own_seller",
        REDEEMED_BY_OWN_SELLER_FALLBACK,
      )
      return safeTranslate(
        t,
        "voucher.redeem.refused.already_redeemed_detail",
        REDEEMED_DETAIL_FALLBACK,
        { when, by },
      )
    }
    return safeTranslate(
      t,
      "voucher.redeem.refused.already_redeemed_when",
      REDEEMED_WHEN_FALLBACK,
      { when },
    )
  }
  return safeTranslate(
    t,
    REDEEM_REFUSAL_I18N_KEYS[refusal.reason],
    REFUSAL_FALLBACK[refusal.reason],
  )
}
