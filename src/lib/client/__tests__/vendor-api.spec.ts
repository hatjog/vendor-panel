// @vitest-environment jsdom
/**
 * v1.17.0 Story 10.2 fix r2 (ADR-155 decision 4): `vendorFetch` no longer
 * narrows the transport result with a Promise type cast. The payload is
 * validated at runtime; a non-object answer is a `bad_format` error instead of
 * a silently mistyped value.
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

describe("vendorApi transport (validated, not cast)", () => {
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
