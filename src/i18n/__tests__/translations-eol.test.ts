/**
 * v1.17.0 Story 5.5 — runda fix 2 (R-3). Pliki tłumaczeń są w repo w CRLF
 * (brak `.gitattributes`). Zapis w LF przepisuje cały plik i daje konflikt
 * na całym pliku w każdej równoległej story. Test pęka, gdy którykolwiek
 * z plików dotykanych przez 5.5 straci CRLF albo zmiesza zakończenia linii.
 */
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

const DIR = resolve(__dirname, "../translations")
const FILES = ["pl.json", "en.json", "uk.json", "de.json", "$schema.json"]

describe("Story 5.5 R-3 — tłumaczenia zachowują CRLF", () => {
  for (const name of FILES) {
    it(`${name}: każda linia kończy się CRLF`, () => {
      const text = readFileSync(resolve(DIR, name), "utf8")
      const lf = (text.match(/\n/g) ?? []).length
      const crlf = (text.match(/\r\n/g) ?? []).length
      expect(lf).toBeGreaterThan(0)
      expect(crlf).toBe(lf)
    })
  }
})
