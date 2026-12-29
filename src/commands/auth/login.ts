import { signup, type AcceptedCoupon } from "../../lib/ops/account.ts";
import { isDialError } from "../../lib/ops/errors.ts";

/** `dial auth login <email>` — the first step of both signing up and signing in. */
export type AuthLoginOptions = { force?: boolean; json?: boolean; coupon?: string };

/** What an accepted coupon gives, as the sentence after "accepted:". */
export function couponGives(coupon: AcceptedCoupon): string {
  const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
  const d = coupon.numberDiscount;
  if (!d) return `${usd(coupon.amountCents)} will be added when your account is created.`;
  const months = d.months === 1 ? "month" : `${d.months} months`;
  return `one ${d.label} at ${usd(d.priceCents)}/mo for the first ${months}, counted from when you buy it.`;
}

export async function runAuthLogin(email: string, opts: AuthLoginOptions): Promise<number> {
  try {
    const { verificationId, coupon } = await signup({
      email,
      force: opts.force,
      coupon: opts.coupon,
    });
    if (opts.json) {
      console.log(
        JSON.stringify({
          ok: true,
          verificationId,
          email,
          // Present when a coupon was accepted for a new account (credited once it exists).
          ...(coupon ? { coupon } : {}),
          // Every step names the next one, so an agent never has to guess the flow.
          nextCommand: "dial auth verify-otp --code <code>",
        }),
      );
    } else {
      console.log(`OTP sent to ${email}.`);
      if (coupon) {
        console.log(`Coupon ${coupon.code} accepted: ${couponGives(coupon)}`);
      }
      console.log(
        `Run \`dial auth verify-otp --code <code>\` once you have it (verificationId is stored locally).`,
      );
    }
    return 0;
  } catch (e) {
    if (!isDialError(e)) throw e;
    if (e.code === "pending_exists") {
      const d = e.data ?? {};
      if (opts.json) {
        console.log(
          JSON.stringify({
            ok: false,
            code: "pending_exists",
            verificationId: d.verificationId,
            email: d.email,
            ageSeconds: d.ageSeconds,
          }),
        );
      } else {
        console.error(e.message);
      }
      return 3;
    }
    if (opts.json)
      console.log(JSON.stringify({ ok: false, code: e.code, status: e.status, error: e.message }));
    else console.error(`login failed: ${e.message}`);
    return 2;
  }
}
