// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { I18nextProvider } from "react-i18next"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"

import { createTestI18n } from "../../../i18n/__tests__/test-i18n"

vi.mock("../../../hooks/api/users", () => ({
  useMe: () => ({ seller: { id: "sel_story53" } }),
}))

import { VoucherRedeem } from "../voucher-redeem"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe("Story 5.3 R-4 — odmowa kontekstu w pierwszym kroku ekranu", () => {
  it.each([
    [409, "GP_VENDOR_MARKET_CONTEXT_REQUIRED", /Twój salon nie ma przypisanego rynku/],
    [409, "MARKET_CONTEXT_REQUIRED", /Twój salon nie ma przypisanego rynku/],
    [403, "VENDOR_NOT_MAPPED", /To konto sprzedawcy nie jest powiązane z salonem GP/],
  ] as const)("lookup %s %s pokazuje nazwaną odmowę", async (status, code, sentence) => {
    // Realny klient czyta odpowiedź HTTP backendu bez pola reason.
    const fetch = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ code, message: "technical backend message" }),
      { status, headers: { "Content-Type": "application/json" } },
    ))
    vi.stubGlobal("fetch", fetch)
    const i18n = await createTestI18n("pl")
    render(
      <QueryClientProvider client={new QueryClient()}>
        <I18nextProvider i18n={i18n}>
          <MemoryRouter><VoucherRedeem /></MemoryRouter>
        </I18nextProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    await user.type(screen.getByLabelText("Kod vouchera"), "GP-0053-ABCD")
    await user.click(screen.getByRole("button", { name: "Sprawdź kod" }))
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toMatch(sentence)
    expect(alert.textContent).not.toContain("Spróbuj ponownie")
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(String(fetch.mock.calls[0][0])).toContain("/vendor/vouchers/GP-0053-ABCD/lookup")
    expect(screen.queryByRole("button", { name: "Oznacz jako zrealizowany" })).toBeNull()
  })
})
