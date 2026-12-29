import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { couponGives } from "./login.ts";

describe("couponGives", () => {
  it("says the credit a coupon adds", () => {
    assert.equal(
      couponGives({ code: "EVENT_CODE", amountCents: 10000 }),
      "$100.00 will be added when your account is created.",
    );
  });

  it("says the number discount a coupon gives, not $0 of credit", () => {
    const numberDiscount = {
      item: "phone_number.imessage.ownership.month",
      label: "iMessage number",
      priceCents: 15000,
      months: 3,
    };
    assert.equal(
      couponGives({ code: "PARTNER", amountCents: 0, numberDiscount }),
      "one iMessage number at $150.00/mo for the first 3 months, counted from when you buy it.",
    );
  });
});
