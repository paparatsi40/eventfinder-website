// Selling featured events: everything there is to configure. The README says how to turn it on.

/** With this off, or without a link, nobody sees a button or a page to buy. Showing featured events always works. */
export const FEATURED_SALES_ENABLED: boolean = false;
/** The Payment Link of Stripe: https://buy.stripe.com/... It is a public address, not a secret. */
const PAYMENT_LINK: string = '';
/** What the pages say. What is charged is decided in the Payment Link: both must be the same. */
export const FEATURED_PRICE = 5;
export const FEATURED_CURRENCY = 'USD';
/** From the activation, and never beyond the end of the event. Also how long before the event it goes on sale. */
export const FEATURED_MAX_DAYS = 7;
/** How long somebody who paid may have to wait, at most. */
export const ACTIVATION_HOURS = 24;

// Set only for local tests; Vite drops it from the real build.
const TEST_LINK = import.meta.env?.PUBLIC_USE_EMULATORS === '1' ? import.meta.env.PUBLIC_TEST_PAYMENT_LINK : undefined;
const link: string = TEST_LINK ?? (FEATURED_SALES_ENABLED ? PAYMENT_LINK : '');
/** Empty while nothing is sold. */
export const SALES_LINK: string = link.startsWith('https://buy.stripe.com/') ? link : '';
