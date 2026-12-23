import { describe, expect, it } from "vitest";
import { SIX_CITIES } from "@twiggy-genie/shared";

describe("web shell configuration", () => {
  it("exposes all six delivery cities", () => {
    expect(SIX_CITIES).toHaveLength(6);
  });
});
