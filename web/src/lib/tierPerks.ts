// Tier perk data for the plan screens (display only).
//
// The billing code still only sells Supporter and Pro (see lib/plans.ts,
// internal plan ids "supporter" and "pro"); these seven tiers exist in
// Stripe test mode, and this file is what the plan screens will read once
// the multi-tier billing rework lands. Do not use these ids anywhere that
// charges money. Uploads and server counts for Board Plus are deliberately
// unset: the top-of-ladder numbers are the owner's pick, still open, and
// this file must not invent them.

export type TierId =
  | "supporter"
  | "starter"
  | "pro"
  | "premium"
  | "platinum"
  | "beast"
  | "boardplus";

/** One perk line on a plan screen: an i18n label plus its display value. */
export interface TierPerkEntry {
  /** i18n key under tiers.perks, e.g. "tiers.perks.cookiesMonthly". */
  labelKey: string;
  /** Value shown beside the label, or null when the label says it all. */
  value: string | null;
}

export interface TierInfo {
  id: TierId;
  /** i18n key for the tier name, e.g. "tiers.names.pro". */
  nameKey: string;
  priceMonthlyUsd: number;
  stripeProductId: string;
  /** Monthly price id, or null when the tier has no price yet. */
  stripePriceId: string | null;
  /** Monthly uploads in GB as Stripe lists them; null when not stated. */
  uploadsGb: number | null;
  /** Servers the tier may create; null when not stated. */
  serversCreatable: number | null;
  perks: TierPerkEntry[];
}

/** The seven tiers, cheapest first. Each includes everything below it. */
export const TIERS: TierInfo[] = [
  {
    id: "supporter",
    nameKey: "tiers.names.supporter",
    priceMonthlyUsd: 3,
    stripeProductId: "prod_Vg0KpJuM83XjKo",
    stripePriceId: "price_1UeeK33utvIcS7m1DkDlSRTR",
    uploadsGb: null,
    serversCreatable: 2,
    perks: [
      { labelKey: "tiers.perks.badge", value: "Supporter" },
      { labelKey: "tiers.perks.hqRole", value: null },
      { labelKey: "tiers.perks.supportersWall", value: null },
      { labelKey: "tiers.perks.cookiesMonthly", value: "50" },
      { labelKey: "tiers.perks.shopDiscount", value: "5%" },
      { labelKey: "tiers.perks.dailyBonus", value: "1.5x" },
      { labelKey: "tiers.perks.xpBoost", value: "1.25x" },
      { labelKey: "tiers.perks.levelUpBonus", value: "+10" },
      { labelKey: "tiers.perks.birthdayBonus", value: "100" },
      { labelKey: "tiers.perks.emojiSlots", value: "5" },
      { labelKey: "tiers.perks.stickerSlots", value: "2" },
      { labelKey: "tiers.perks.avatarItems", value: "1" },
      { labelKey: "tiers.perks.lounge", value: "Supporters" },
      { labelKey: "tiers.perks.giveDailyLimit", value: "100" },
      { labelKey: "tiers.perks.serversCreatable", value: "2" },
    ],
  },
  {
    id: "starter",
    nameKey: "tiers.names.starter",
    priceMonthlyUsd: 5,
    stripeProductId: "prod_Vg0IRXMQpe7T2o",
    stripePriceId: "price_1UeeIT3utvIcS7m1IS6yMpYT",
    uploadsGb: 10,
    serversCreatable: 3,
    perks: [
      { labelKey: "tiers.perks.badge", value: "Starter" },
      { labelKey: "tiers.perks.uploads", value: "10 GB" },
      { labelKey: "tiers.perks.theme", value: "Board Purple" },
      { labelKey: "tiers.perks.profileBanner", value: null },
      { labelKey: "tiers.perks.cookiesMonthly", value: "200" },
      { labelKey: "tiers.perks.shopDiscount", value: "10%" },
      { labelKey: "tiers.perks.dailyBonus", value: "2x" },
      { labelKey: "tiers.perks.xpBoost", value: "1.5x" },
      { labelKey: "tiers.perks.levelUpBonus", value: "+25" },
      { labelKey: "tiers.perks.birthdayBonus", value: "250" },
      { labelKey: "tiers.perks.emojiSlots", value: "10" },
      { labelKey: "tiers.perks.stickerSlots", value: "5" },
      { labelKey: "tiers.perks.soundSlots", value: "1" },
      { labelKey: "tiers.perks.avatarItems", value: "3" },
      { labelKey: "tiers.perks.lounge", value: "Starter" },
      { labelKey: "tiers.perks.giveDailyLimit", value: "250" },
      { labelKey: "tiers.perks.serversCreatable", value: "3" },
    ],
  },
  {
    id: "pro",
    nameKey: "tiers.names.pro",
    priceMonthlyUsd: 10,
    stripeProductId: "prod_Vg0J6s5vyDLQeo",
    stripePriceId: "price_1UeeIX3utvIcS7m14RFCqYqL",
    uploadsGb: 25,
    serversCreatable: 5,
    perks: [
      { labelKey: "tiers.perks.badge", value: "Pro" },
      { labelKey: "tiers.perks.uploads", value: "25 GB" },
      { labelKey: "tiers.perks.earlyAccess", value: null },
      { labelKey: "tiers.perks.profileBanner", value: null },
      { labelKey: "tiers.perks.nameColour", value: "Custom" },
      { labelKey: "tiers.perks.cookiesMonthly", value: "600" },
      { labelKey: "tiers.perks.shopDiscount", value: "15%" },
      { labelKey: "tiers.perks.dailyBonus", value: "2.5x" },
      { labelKey: "tiers.perks.xpBoost", value: "2x" },
      { labelKey: "tiers.perks.levelUpBonus", value: "+50" },
      { labelKey: "tiers.perks.birthdayBonus", value: "500" },
      { labelKey: "tiers.perks.emojiSlots", value: "20" },
      { labelKey: "tiers.perks.stickerSlots", value: "10" },
      { labelKey: "tiers.perks.soundSlots", value: "3" },
      { labelKey: "tiers.perks.avatarItems", value: "5" },
      { labelKey: "tiers.perks.lounge", value: "Pro" },
      { labelKey: "tiers.perks.boardAi", value: "Priority answers" },
      { labelKey: "tiers.perks.vanityLinks", value: "1" },
      { labelKey: "tiers.perks.giveDailyLimit", value: "500" },
      { labelKey: "tiers.perks.serversCreatable", value: "5" },
    ],
  },
  {
    id: "premium",
    nameKey: "tiers.names.premium",
    priceMonthlyUsd: 20,
    stripeProductId: "prod_Vg0JinuymHeGKJ",
    stripePriceId: "price_1UeeIb3utvIcS7m1pIDKSfCD",
    uploadsGb: 50,
    serversCreatable: 8,
    perks: [
      { labelKey: "tiers.perks.badge", value: "Premium" },
      { labelKey: "tiers.perks.uploads", value: "50 GB" },
      { labelKey: "tiers.perks.prioritySupport", value: null },
      { labelKey: "tiers.perks.profileBanner", value: null },
      { labelKey: "tiers.perks.nameColour", value: "Custom with glow" },
      { labelKey: "tiers.perks.profileEffect", value: "Static" },
      { labelKey: "tiers.perks.theme", value: "Premium" },
      { labelKey: "tiers.perks.screenShare", value: "HD" },
      { labelKey: "tiers.perks.cookiesMonthly", value: "1,500" },
      { labelKey: "tiers.perks.shopDiscount", value: "20%" },
      { labelKey: "tiers.perks.dailyBonus", value: "3x" },
      { labelKey: "tiers.perks.xpBoost", value: "2.5x" },
      { labelKey: "tiers.perks.levelUpBonus", value: "+100" },
      { labelKey: "tiers.perks.birthdayBonus", value: "1,000" },
      { labelKey: "tiers.perks.emojiSlots", value: "30" },
      { labelKey: "tiers.perks.stickerSlots", value: "15" },
      { labelKey: "tiers.perks.soundSlots", value: "5" },
      { labelKey: "tiers.perks.avatarItems", value: "10" },
      { labelKey: "tiers.perks.lounge", value: "Premium" },
      { labelKey: "tiers.perks.boardAi", value: "Priority answers" },
      { labelKey: "tiers.perks.vanityLinks", value: "1" },
      { labelKey: "tiers.perks.giveDailyLimit", value: "1,000" },
      { labelKey: "tiers.perks.serversCreatable", value: "8" },
    ],
  },
  {
    id: "platinum",
    nameKey: "tiers.names.platinum",
    priceMonthlyUsd: 30,
    stripeProductId: "prod_Vg0JW1OQnJAijn",
    stripePriceId: "price_1UeeIe3utvIcS7m1C9UePhbL",
    uploadsGb: 100,
    serversCreatable: 12,
    perks: [
      { labelKey: "tiers.perks.badge", value: "Platinum" },
      { labelKey: "tiers.perks.uploads", value: "100 GB" },
      { labelKey: "tiers.perks.profileBanner", value: null },
      { labelKey: "tiers.perks.frame", value: "Animated" },
      { labelKey: "tiers.perks.nameColour", value: "Animated" },
      { labelKey: "tiers.perks.profileEffect", value: "Animated" },
      { labelKey: "tiers.perks.theme", value: "Platinum" },
      { labelKey: "tiers.perks.screenShare", value: "HD + HD voice" },
      { labelKey: "tiers.perks.cookiesMonthly", value: "3,000" },
      { labelKey: "tiers.perks.shopDiscount", value: "25%" },
      { labelKey: "tiers.perks.dailyBonus", value: "4x" },
      { labelKey: "tiers.perks.xpBoost", value: "3x" },
      { labelKey: "tiers.perks.levelUpBonus", value: "+200" },
      { labelKey: "tiers.perks.birthdayBonus", value: "2,000" },
      { labelKey: "tiers.perks.emojiSlots", value: "40" },
      { labelKey: "tiers.perks.stickerSlots", value: "20" },
      { labelKey: "tiers.perks.soundSlots", value: "10" },
      { labelKey: "tiers.perks.avatarItems", value: "15" },
      { labelKey: "tiers.perks.lounge", value: "Platinum" },
      { labelKey: "tiers.perks.boardAi", value: "Unlimited questions" },
      { labelKey: "tiers.perks.vanityLinks", value: "2" },
      { labelKey: "tiers.perks.giveDailyLimit", value: "2,500" },
      { labelKey: "tiers.perks.serversCreatable", value: "12" },
      { labelKey: "tiers.perks.giftMonths", value: "1" },
    ],
  },
  {
    id: "beast",
    nameKey: "tiers.names.beast",
    priceMonthlyUsd: 50,
    stripeProductId: "prod_Vg0JN2zSHVsmad",
    stripePriceId: "price_1UeeIi3utvIcS7m1lEx8I1nn",
    uploadsGb: 200,
    serversCreatable: 25,
    perks: [
      { labelKey: "tiers.perks.badge", value: "Beast" },
      { labelKey: "tiers.perks.uploads", value: "200 GB" },
      { labelKey: "tiers.perks.profileBanner", value: null },
      { labelKey: "tiers.perks.frame", value: "Animated" },
      { labelKey: "tiers.perks.nameColour", value: "Animated" },
      { labelKey: "tiers.perks.profileEffect", value: "Animated" },
      { labelKey: "tiers.perks.theme", value: "Beast" },
      { labelKey: "tiers.perks.screenShare", value: "4K + HD voice" },
      { labelKey: "tiers.perks.cookiesMonthly", value: "6,000" },
      { labelKey: "tiers.perks.shopDiscount", value: "30%" },
      { labelKey: "tiers.perks.dailyBonus", value: "5x" },
      { labelKey: "tiers.perks.xpBoost", value: "4x" },
      { labelKey: "tiers.perks.levelUpBonus", value: "+500" },
      { labelKey: "tiers.perks.birthdayBonus", value: "5,000" },
      { labelKey: "tiers.perks.emojiSlots", value: "50" },
      { labelKey: "tiers.perks.stickerSlots", value: "30" },
      { labelKey: "tiers.perks.soundSlots", value: "25" },
      { labelKey: "tiers.perks.avatarItems", value: "20" },
      { labelKey: "tiers.perks.lounge", value: "Beast" },
      { labelKey: "tiers.perks.boardAi", value: "Unlimited questions" },
      { labelKey: "tiers.perks.vanityLinks", value: "3" },
      { labelKey: "tiers.perks.giveDailyLimit", value: "5,000" },
      { labelKey: "tiers.perks.serversCreatable", value: "25" },
      { labelKey: "tiers.perks.giftMonths", value: "1" },
    ],
  },
  {
    id: "boardplus",
    nameKey: "tiers.names.boardplus",
    priceMonthlyUsd: 60,
    stripeProductId: "prod_ViK0rGQjsNgKGl",
    stripePriceId: "price_1UgtMP3utvIcS7m11wSxb8ml",
    // Top of the ladder: uploads and server counts are the owner's pick,
    // still open. Do not invent numbers here.
    uploadsGb: null,
    serversCreatable: null,
    perks: [
      { labelKey: "tiers.perks.badge", value: "Board Plus (animated)" },
      { labelKey: "tiers.perks.profileBanner", value: null },
      { labelKey: "tiers.perks.frame", value: "Animated" },
      { labelKey: "tiers.perks.nameColour", value: "Animated + exclusive gradient" },
      { labelKey: "tiers.perks.profileEffect", value: "Exclusive Board Plus" },
      { labelKey: "tiers.perks.theme", value: "Board Plus" },
      { labelKey: "tiers.perks.screenShare", value: "4K + HD voice" },
      { labelKey: "tiers.perks.cookiesMonthly", value: "10,000" },
      { labelKey: "tiers.perks.shopDiscount", value: "40%" },
      { labelKey: "tiers.perks.dailyBonus", value: "6x" },
      { labelKey: "tiers.perks.xpBoost", value: "5x" },
      { labelKey: "tiers.perks.levelUpBonus", value: "+1,000" },
      { labelKey: "tiers.perks.birthdayBonus", value: "10,000" },
      { labelKey: "tiers.perks.emojiSlots", value: "75" },
      { labelKey: "tiers.perks.stickerSlots", value: "50" },
      { labelKey: "tiers.perks.soundSlots", value: "50" },
      { labelKey: "tiers.perks.avatarItems", value: "Every item + exclusive Board Plus set" },
      { labelKey: "tiers.perks.lounge", value: "Board Plus" },
      { labelKey: "tiers.perks.boardAi", value: "Unlimited + first access to new AI features" },
      { labelKey: "tiers.perks.betaAccess", value: null },
      { labelKey: "tiers.perks.directLine", value: null },
      { labelKey: "tiers.perks.vanityLinks", value: "5" },
      { labelKey: "tiers.perks.giveDailyLimit", value: "Unlimited" },
      { labelKey: "tiers.perks.giftMonths", value: "2" },
    ],
  },
];

/** A tier by its id, or undefined when it is not one of the seven. */
export function tierById(id: string): TierInfo | undefined {
  return TIERS.find((t) => t.id === id);
}

/** The tiers in ladder order, cheapest first. */
export function tierLadder(): TierInfo[] {
  return TIERS;
}
