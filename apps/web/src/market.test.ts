import { describe, expect, it } from "vitest";
import { feeFor, listingStatus, maxMarketAmount, parseAmount, previewListing, purchaseTotal } from "./market";

describe("mercado: valores do anúncio", () => {
  it("arredonda a taxa para cima sobre o total, como o servidor", () => {
    expect(feeFor(70n)).toBe(4n);
    expect(feeFor(20n)).toBe(1n);
    expect(feeFor(100n)).toBe(5n);
    expect(feeFor(1n)).toBe(1n);
    expect(feeFor(maxMarketAmount)).toBe(461_168_601_842_738_791n);
  });

  it("calcula a prévia com BigInt e recusa total acima do limite", () => {
    expect(previewListing(10n, 7n)).toEqual({ total: 70n, fee: 4n, net: 66n });
    expect(previewListing(null, 7n)).toBeNull();
    expect(previewListing(10n, 999_999_999_999_999_999n)).toBeNull();
  });

  it("aceita só decimais canônicos positivos dentro do limite", () => {
    expect(parseAmount("12")).toBe(12n);
    for (const invalid of ["0", "012", "-1", "1e3", "", " 1", "9223372036854775808"]) expect(parseAmount(invalid)).toBeNull();
    expect(parseAmount("9223372036854775807")).toBe(maxMarketAmount);
  });

  it("totaliza a compra sem perder precisão", () => {
    expect(purchaseTotal("9007199254740993", 3n)).toBe(27_021_597_764_222_979n);
    expect(purchaseTotal("9223372036854775807", 2n)).toBeNull();
    expect(purchaseTotal("5", null)).toBeNull();
  });

  it("distingue o anúncio vencido do ativo", () => {
    expect(listingStatus({ status: "active", expired: false }).id).toBe("active");
    expect(listingStatus({ status: "active", expired: true }).id).toBe("expired");
    expect(listingStatus({ status: "reclaimed", expired: true }).id).toBe("reclaimed");
  });
});
