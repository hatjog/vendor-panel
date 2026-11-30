// @vitest-environment jsdom
/**
 * Guard obiektu to nadal niekontrolowane zawężenie TResponse.
 * Tylko orders.commission ma w tej rundzie typ wyprowadzony ze schematu.
 */

import { beforeEach, describe, expect, it, vi } from "vitest"

const fetchQueryMock = vi.fn()

vi.mock("../client", () => ({
  fetchQuery: (...args: unknown[]) => fetchQueryMock(...args),
}))

import { PanelResponseError } from "../response-class"
import { isVendorPayload, vendorApi } from "../vendor-api"

beforeEach(() => {
  fetchQueryMock.mockReset()
})

describe("isVendorPayload", () => {
  it("accepts a JSON object and rejects everything else", () => {
    expect(isVendorPayload({ order: {} })).toBe(true)
    expect(isVendorPayload(null)).toBe(false)
    expect(isVendorPayload(undefined)).toBe(false)
    expect(isVendorPayload("x")).toBe(false)
    expect(isVendorPayload([])).toBe(false)
  })
})

describe("vendorApi transport (object guard only; full route schemas pending)", () => {
  it("returns the validated object and calls the literal route", async () => {
    fetchQueryMock.mockResolvedValue({ order: { id: "o_1" } })

    const result = await vendorApi.orders.retrieve("o_1")

    expect(result).toEqual({ order: { id: "o_1" } })
    expect(fetchQueryMock).toHaveBeenCalledWith(
      "/vendor/orders/o_1",
      expect.objectContaining({ method: "GET" })
    )
  })

  it.each([[undefined], [null], ["<html>"], [[1, 2]]])(
    "rejects a non-object payload %j with bad_format",
    async (payload) => {
      fetchQueryMock.mockResolvedValue(payload)

      const error = await vendorApi.orders.retrieve("o_1").catch((e: unknown) => e)

      expect(error).toBeInstanceOf(PanelResponseError)
      expect((error as PanelResponseError).responseClass).toBe("bad_format")
    }
  )
})

describe("whole order commission route (schema-inferred response)", () => {
  it("returns the response required by useOrderCommission", async () => {
    const response = { commission: { commission_value: { amount: "12.50", currency_code: "pln" } } }
    fetchQueryMock.mockResolvedValue(response)
    expect(await vendorApi.orders.commission("o_1")).toEqual(response)
    expect(fetchQueryMock).toHaveBeenCalledWith(
      "/vendor/orders/o_1/commission", expect.objectContaining({ method: "GET" })
    )
  })

  it.each([{}, { commission: 17 }, { commission: {} },
    { commission: { commission_value: { amount: 12, currency_code: "pln" } } },
    { commission: { commission_value: { amount: "NaN", currency_code: "pln" } } },
    { commission: { commission_value: { amount: "12" } } },
  ])("rejects malformed commission %j through the public client", async payload => {
    fetchQueryMock.mockResolvedValue(payload)
    await expect(vendorApi.orders.commission("o_1")).rejects.toMatchObject({ responseClass: "bad_format" })
  })
})
