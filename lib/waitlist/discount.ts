// The first 100's launch discount at checkout. Server only.
//
// Each of the first 100 waitlist rows has a personal code (supabase/
// waitlist-launch.sql). Nothing in Stripe exists for it until that person
// checks out, after launch, signed in with the same email address: then a
// Stripe promotion code with that exact code is made for their Stripe customer
// only, usable once, and applied to the checkout for them. So the code can't
// be shared (Stripe refuses it for any other customer), can't be used twice,
// and can't be used before launch.
//
// The discount itself is a Stripe coupon Noah makes in the Stripe Dashboard:
// 25% off, with whatever duration he chooses there (once, several months, or
// forever). Its id goes in WAITLIST_COUPON_ID. Without it, or if that coupon
// isn't a valid 25% coupon, nobody gets a discount and checkout carries on at
// full price (logged), so a misconfiguration never blocks a sale or gives the
// wrong discount.

import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SIGNUPS_OPEN } from "@/lib/signups";
import { SUPPORTER_PERCENT_OFF, isSupporter } from "./launch";

export const couponId = (): string | null => process.env.WAITLIST_COUPON_ID?.trim() || null;

/**
 * Whether the first 100's discount will really be given at checkout: the coupon is set and Stripe says it
 * is a valid 25% coupon. The launch email, which promises the discount, is refused until this is true.
 */
export async function discountReady(stripe: Stripe | null): Promise<boolean> {
  const id = couponId();
  if (!stripe || !id) return false;
  return couponOk(await stripe.coupons.retrieve(id).catch(() => null));
}

type Row = { id: string; position: number; promo_code: string | null; stripe_promotion_code_id: string | null };

/** The coupon is usable and is the approved discount. Pure. */
export const couponOk = (c: Pick<Stripe.Coupon, "valid" | "percent_off" | "amount_off"> | null): boolean =>
  Boolean(c && c.valid && c.percent_off === SUPPORTER_PERCENT_OFF && !c.amount_off);

/**
 * The Stripe promotion code to apply to this person's checkout, or null (no discount). Never throws:
 * any failure means full price, logged.
 */
export async function supporterPromotionCode(
  stripe: Stripe,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  svc: SupabaseClient<any, any, any>,
  user: { id: string; email?: string | null },
  customer: string,
): Promise<string | null> {
  const coupon = couponId();
  const email = user.email?.trim().toLowerCase();
  if (!SIGNUPS_OPEN || !coupon || !email) return null;
  try {
    const { data, error } = await svc.from("waitlist_signups").select("id, position, promo_code, stripe_promotion_code_id").eq("email", email).maybeSingle();
    if (error || !data) return null;
    const row = data as Row;
    if (!isSupporter(row.position) || !row.promo_code) return null;

    // Already made for this person: use it while it's theirs and unused.
    if (row.stripe_promotion_code_id) {
      const pc = await stripe.promotionCodes.retrieve(row.stripe_promotion_code_id);
      return usable(pc, customer) ? pc.id : null;
    }

    if (!couponOk(await stripe.coupons.retrieve(coupon).catch(() => null))) {
      console.error("[waitlist] WAITLIST_COUPON_ID is not a valid", `${SUPPORTER_PERCENT_OFF}%`, "coupon; no supporter discount applied");
      return null;
    }
    let pc: Stripe.PromotionCode;
    try {
      pc = await stripe.promotionCodes.create({
        promotion: { type: "coupon", coupon },
        code: row.promo_code,
        customer,
        max_redemptions: 1,
        metadata: { waitlist_position: String(row.position), user_id: user.id },
      });
    } catch {
      // Two checkouts at once: the other one made it. Use it only if it is this customer's.
      const found = await stripe.promotionCodes.list({ code: row.promo_code, limit: 1 });
      const other = found.data[0];
      if (!other || !usable(other, customer)) return null;
      pc = other;
    }
    await svc.from("waitlist_signups").update({ stripe_promotion_code_id: pc.id }).eq("id", row.id).is("stripe_promotion_code_id", null);
    return pc.id;
  } catch (e) {
    console.error("[waitlist] supporter discount skipped:", (e as Error)?.message ?? e);
    return null;
  }
}

/** Active, unused, and restricted to this customer. Pure. */
export function usable(pc: Pick<Stripe.PromotionCode, "active" | "customer" | "times_redeemed" | "max_redemptions">, customer: string): boolean {
  const owner = typeof pc.customer === "string" ? pc.customer : pc.customer?.id ?? null;
  return pc.active && owner === customer && pc.times_redeemed < (pc.max_redemptions ?? 1);
}
