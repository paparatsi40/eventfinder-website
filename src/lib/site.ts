export const SITE_URL = 'https://geteventfinder.com';
export const SITE_NAME = 'EventFinder';
export const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.carlitoswy.eventfinder';

/** For every link to another website. scripts/verify-dist.mjs checks the built pages. */
export const EXTERNAL = { target: '_blank', rel: 'noopener noreferrer' };
export const SUPPORT_EMAIL = 'support@geteventfinder.com';

/** In the address of the home page: the shortcut "Events near me" of the installed app. */
export const NEAR_SHORTCUT = 'near=1';

/**
 * The copy of the website that opens without a connection (src/lib/service-worker.js). With
 * "false", /sw.js removes itself and all its copies from every browser on its next visit.
 */
export const SERVICE_WORKER_ENABLED = true;
