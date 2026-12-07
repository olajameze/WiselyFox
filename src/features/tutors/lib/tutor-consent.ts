/** Tutor marketplace consent policy version — bump when tutor terms/fee copy changes. */
export const TUTOR_CONSENT_VERSION = "1.2";

export const TUTOR_FEE_BPS = 200;
export const TUTOR_FEE_PERCENT = TUTOR_FEE_BPS / 100;

export const TUTOR_FEE_COPY = {
  title: "Platform fee disclosure",
  body:
    "Joining WiselyFox as a tutor is free. WiselyFox deducts a 2% platform commission from each tutoring payment. Stripe processing fees are also deducted from your connected account.",
  example:
    "Example: on a £40 tutoring payment, the WiselyFox commission is £0.80; Stripe processing fees are separate.",
} as const;

export const TUTOR_TERMS_COPY = {
  title: "Tutor marketplace terms",
  body:
    "I confirm I am at least 18 years old. I am an independent tutor, not a WiselyFox employee. Joining is free; fees apply only on payments received. I will not contact children directly outside parent-approved channels. I understand my profile requires admin verification before publishing.",
} as const;
