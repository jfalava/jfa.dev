import { describe, expect, test } from "bun:test";

import { negotiateLocale } from "./locale.ts";

describe("negotiateLocale", () => {
  test("prefers the saved language over the browser's", () => {
    expect(negotiateLocale("jfa-theme=dark; jfa-language=ca-ES", "es-ES,es;q=0.9")).toBe("ca-ES");
    expect(negotiateLocale("jfa-language=es", "ca,en;q=0.5")).toBe("es-ES");
  });

  test("ignores a saved language Keweke does not have", () => {
    expect(negotiateLocale("jfa-language=fr-FR", "es-MX,en;q=0.5")).toBe("es-ES");
  });

  test("takes the best supported language of the browser, not the first", () => {
    expect(negotiateLocale("", "fr-FR;q=0.9, en;q=0.4, ca;q=0.8")).toBe("ca-ES");
    expect(negotiateLocale("", "es;q=0, ca-ES;q=0.2")).toBe("ca-ES");
  });

  test("falls back to English", () => {
    expect(negotiateLocale("", "de-DE,fr;q=0.8")).toBe("en-US");
    expect(negotiateLocale("", "")).toBe("en-US");
  });
});
