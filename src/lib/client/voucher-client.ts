/**
 * voucher-client — wywołania tras realizacji vouchera z panelu salonu
 * (v1.15.0 Story 5.8, AC2/AC6/AC7).
 *
 * == Dlaczego nie `fetchQuery` ==
 * Trasy `/vendor/vouchers/:code/{lookup,redeem}` są ZWOLNIONE z bramki HMAC
 * i uwierzytelnia je łańcuch Mercura (`authenticate("member", …)` +
 * `ensureSellerMiddleware`). `ensureSellerMiddleware` czyta `seller_id`
 * z nagłówka `x-seller-id` **albo z SESJI**, a `fetchQuery` nie wysyła ani
 * jednego, ani drugiego (`credentials` domyślnie `same-origin`, a backend bywa
 * na innym originie). Ten klient wysyła `x-seller-id` JAWNIE (patrz
 * {@link SELLER_ID_HEADER} — sesyjnego `seller_id` nie zapisuje w panelu nic,
 * bo `POST /vendor/sellers/select` nie jest nigdzie wołane) i dokłada
 * `credentials: "include"` jako nośnik zapasowy.
 *
 * Poza tym `fetchQuery` gubi z odpowiedzi błędu pola `code` i `reason`, a od
 * 5.8 to WŁAŚNIE ONE niosą rozróżnialny powód odmowy (UX-DR9). Zamiana samego
 * `fetchQuery` dotknęłaby każdego wywołania w panelu; osobny klient dotyka
 * jednego ekranu.
 */
/**
 * `__BACKEND_URL__` / `__PUBLISHABLE_API_KEY__` czytane LENIWIE i wprost,
 * a nie przez `import { backendUrl } from "./client"`.
 *
 * Powód zmierzony: `./client` konstruuje w module scope klienta `@medusajs/js-sdk`,
 * więc sam import wciąga cały SDK do każdego środowiska, które ten plik ładuje —
 * łącznie z jsdom-em testów, gdzie konstruktor pada. Ta zależność nie jest tu
 * potrzebna do niczego: potrzebne są DWIE wartości, nie klient SDK.
 */
declare const __BACKEND_URL__: string | undefined
declare const __PUBLISHABLE_API_KEY__: string | undefined

function resolveBackendUrl(): string {
  return typeof __BACKEND_URL__ === "string" ? __BACKEND_URL__ : "/"
}

function resolvePublishableApiKey(): string {
  return typeof __PUBLISHABLE_API_KEY__ === "string" ? __PUBLISHABLE_API_KEY__ : ""
}

/**
 * Fakt realizacji z odmowy `already_redeemed` (v1.16.0 Story 5.5, AC1):
 * KIEDY (`redeemed_at`, ISO albo `null`, gdy serwer nie zna czasu) i PRZEZ
 * KOGO (`redeemed_by`: `own_seller`, gdy realizację wykonał salon zalogowanej
 * sprzedawczyni ścieżką vendor; `null`, gdy serwer nie przypisuje realizacji
 * salonowi — np. claim publiczny odbiorczyni; wartość nieznana panelowi daje
 * zdanie bez członu „przez kogo”).
 */
export type VoucherRedemptionFact = {
  redeemed_at: string | null
  redeemed_by: string | null
  /**
   * v1.17.0 Story 5.5 (AD-66): osoba-aktor realizacji. Nazwa wyświetlana
   * przychodzi WYŁĄCZNIE dla realizacji własnego salonu (backend rozwiązuje
   * ją w obrębie sprzedawcy wiersza); w pozostałych przypadkach `null`.
   */
  redeemed_by_member?: string | null
}

function readRedemptionFact(value: unknown): VoucherRedemptionFact | null {
  if (!value || typeof value !== "object") return null
  const v = value as Record<string, unknown>
  const actor = v.actor as Record<string, unknown> | undefined
  return {
    redeemed_at: typeof v.redeemed_at === "string" ? v.redeemed_at : null,
    redeemed_by: typeof v.redeemed_by === "string" ? v.redeemed_by : null,
    redeemed_by_member:
      actor && actor.kind === "member" && typeof actor.display_name === "string" &&
      actor.display_name.trim()
        ? actor.display_name.trim()
        : null,
  }
}

/**
 * Błąd HTTP niosący MASZYNOWY powód odmowy, nie tylko tekst.
 *
 * v1.16.0 Story 5.2 (AC2): dziedziczy po {@link PanelResponseError}, więc niesie
 * tę samą taksonomię klas co `fetchQuery` (`route_missing` | `forbidden` |
 * `backend_failure` | `bad_format` | `request_rejected`). Klasa wynika ze
 * statusu; jedynym wyjątkiem jest `bad_format` (2xx z ciałem nie-JSON), które
 * wywołujący podaje jawnie. Kontrakt backendu (`code`, `reason`) bez zmian.
 */
export class VoucherApiError extends PanelResponseError {
  /** `already_redeemed` | `withdrawn` | `expired` | `not_redeemable` | `not_yet_active` | null */
  readonly reason: string | null
  readonly redemption: VoucherRedemptionFact | null

  constructor(
    status: number,
    code: string | null,
    reason: string | null,
    message: string,
    redemption: VoucherRedemptionFact | null = null,
    responseClass: ResponseClass = classifyHttpStatus(status)
  ) {
    super({ status, responseClass, message, code })
    this.name = "VoucherApiError"
    this.reason = reason
    this.redemption = redemption
  }
}

function readAuthToken(): string {
  try {
    return window.localStorage.getItem("medusa_auth_token") ?? ""
  } catch {
    return ""
  }
}

/**
 * Nagłówek tożsamości salonu wymagany przez `ensureSellerMiddleware`
 * (`@mercurjs/core`, `api/utils/ensure-seller-middleware.ts`).
 *
 * == Dlaczego JEST WYSYŁANY JAWNIE (review-fix cyklu 1, finding HIGH) ==
 * Middleware bierze `seller_id` z `x-seller-id` **albo** z `req.session.seller_id`,
 * a sesyjny nośnik zapisuje WYŁĄCZNIE trasa `POST /vendor/sellers/select`,
 * której panel nigdy nie woła (zmierzone `grep`-em po ZAINICJALIZOWANYM
 * submodule, nie po pustym katalogu). Poleganie na samym `credentials: "include"`
 * oznaczało więc, że każde żądanie tego ekranu odbija się o `NOT_ALLOWED`
 * („x-seller-id header is required for vendor routes”) — czyli `401` sprzed 5.8
 * zamieniało się na odmowę z innego miejsca, a kontrola dodatnia AC3 przechodziła
 * tylko dlatego, że skrypt `curl` podstawiał ten nagłówek ręcznie.
 *
 * To NIE JEST zaufanie nagłówkowi: `ensureSellerMiddleware` weryfikuje po
 * stronie serwera członkostwo `(seller_id, member_id)` w `seller_member`
 * i odrzuca nie-członka. Nagłówek WSKAZUJE salon, nie nadaje uprawnienia.
 */
// Stala mieszka w `seller-context.ts` — jest wspolna dla CALEGO panelu, a nie
// tylko dla ekranu vouchera (DW-15-170). Re-eksport zachowuje istniejacych
// importerow (m.in. testy) bez tworzenia drugiej definicji.
// Import DAJE LOKALNE WIAZANIE (uzywane nizej w `voucherFetch`), re-eksport
// zachowuje publiczna nazwe dla istniejacych importerow. Samo `export ... from`
// NIE wprowadza identyfikatora do zasiegu modulu — a `voucherFetch` go uzywa,
// wiec konczylo sie to `ReferenceError` PRZED wyjsciem w siec: zadanie nie
// wychodzilo wcale, a ekran pokazywal generyczne "Could not look up the voucher".
import {
  NETWORK_FAILURE_STATUS,
  PanelResponseError,
  classifyHttpStatus,
  type ResponseClass,
} from "./response-class"
import { SELLER_ID_HEADER } from "./seller-context"

export { SELLER_ID_HEADER }

export async function voucherFetch(
  path: string,
  init: {
    method: "GET" | "POST"
    /** Salon, w którego zakresie działa ekran — z `useMe()`. */
    sellerId: string
    headers?: Record<string, string>
  }
): Promise<Record<string, unknown>> {
  let response: Response
  try {
    response = await fetch(`${resolveBackendUrl()}${path}`, {
      method: init.method,
      // Sesja sprzedawcy Mercura zostaje jako DRUGI, zapasowy nośnik (gdyby
      // panel kiedyś zaczął wołać `/vendor/sellers/select`), ale nie jest już
      // jedynym — patrz komentarz przy `SELLER_ID_HEADER`.
      credentials: "include",
      headers: {
        authorization: `Bearer ${readAuthToken()}`,
        "Content-Type": "application/json",
        "x-publishable-api-key": resolvePublishableApiKey(),
        [SELLER_ID_HEADER]: init.sellerId,
        ...(init.headers ?? {}),
      },
    })
  } catch (cause) {
    // Brak odpowiedzi (DNS, odmowa połączenia, CORS) to awaria backendu,
    // nie „nieznany błąd” — status 0 mówi wprost, że odpowiedzi nie było.
    throw new VoucherApiError(
      NETWORK_FAILURE_STATUS,
      null,
      null,
      `backend nieosiagalny: ${cause instanceof Error ? cause.message : String(cause)}`
    )
  }

  if (!response.ok) {
    // Ciało odmowy bywa puste (np. 502 z proxy) — brak JSON-a nie może
    // zamienić odmowy w wyjątek parsera bez statusu.
    let body: Record<string, unknown> = {}
    try {
      body = (await response.json()) as Record<string, unknown>
    } catch {
      body = {}
    }
    throw new VoucherApiError(
      response.status,
      typeof body.code === "string" ? body.code : null,
      typeof body.reason === "string" ? body.reason : null,
      typeof body.message === "string" ? body.message : `HTTP ${response.status}`,
      readRedemptionFact(body.redemption)
    )
  }

  // v1.16.0 Story 5.2 (AC2): 2xx z ciałem nie-JSON (np. `index.html` panelu
  // przy złym `__BACKEND_URL__`) to `bad_format`, nie `SyntaxError` parsera.
  const contentType = readContentType(response)
  if (contentType && !/json/i.test(contentType)) {
    throw badFormat(response.status, contentType)
  }
  try {
    return (await response.json()) as Record<string, unknown>
  } catch {
    throw badFormat(response.status, contentType)
  }
}

function readContentType(response: Response): string | null {
  try {
    return response.headers?.get("content-type") ?? null
  } catch {
    return null
  }
}

function badFormat(status: number, contentType: string | null): VoucherApiError {
  return new VoucherApiError(
    status,
    null,
    null,
    `${status}: odpowiedz backendu nie jest JSON-em${contentType ? ` (${contentType})` : ""}`,
    null,
    "bad_format"
  )
}

/**
 * Klucz idempotencji GENEROWANY PO STRONIE KLIENTA (UX-DR8, ADR-178 §2.2 M4).
 *
 * Musi powstać RAZ, przed pierwszą próbą, i NIE ZMIENIĆ SIĘ przy ponowieniu —
 * inaczej powtórka po utracie sieci wygląda dla serwera jak nowe żądanie:
 * `ON CONFLICT DO NOTHING` nie konfliktuje, powstaje drugi wiersz kanoniczny
 * i saldo schodzi drugi raz. Dlatego generator NIE MOŻE być wołany w renderze
 * ani w obsłudze kliknięcia.
 *
 * `crypto.randomUUID` jest dostępny w każdej przeglądarce wspieranej przez
 * panel; fallback istnieje dla kontekstów bez `crypto` (starsze jsdom
 * w testach), a nie „na wszelki wypadek".
 */
export function newIdempotencyKey(): string {
  const c = globalThis.crypto as Crypto | undefined
  if (c && typeof c.randomUUID === "function") {
    return c.randomUUID()
  }
  if (c && typeof c.getRandomValues === "function") {
    const bytes = c.getRandomValues(new Uint8Array(16))
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
  }
  throw new Error(
    "brak generatora losowości — klucz idempotencji musi być losowy, " +
      "a przewidywalny klucz jest gorszy niż jego brak"
  )
}
