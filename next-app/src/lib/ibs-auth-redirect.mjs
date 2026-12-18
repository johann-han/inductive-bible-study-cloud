/**
 * Builds an authentication callback URL.
 *
 * The permanent Render preview remains the fallback for local development.
 * A Cloudflare Workers preview returns to its own origin so invite and reset
 * links cannot cross between the Render and Cloudflare preview deployments.
 */
export const IBS_PREVIEW_AUTH_REDIRECT_URL =
  'https://ibs-preview.onrender.com/next-preview';

function getPreviewRedirectBase(origin) {
  try {
    const current = new URL(String(origin || ''));
    if (current.protocol === 'https:' && current.hostname.startsWith('ibs-preview-cloudflare.') && current.hostname.endsWith('.workers.dev')) {
      return new URL('/next-preview', current.origin);
    }
  } catch (_) {
    // Fall back to the known permanent Render preview for local/invalid origins.
  }
  return new URL(IBS_PREVIEW_AUTH_REDIRECT_URL);
}

export function getIbsAuthRedirectUrl({
  previewTesterProgramme,
  origin,
  pathname,
  purpose
}) {
  const redirectTo = previewTesterProgramme
    ? getPreviewRedirectBase(origin)
    : new URL(`${origin}${pathname}`);

  if (purpose) redirectTo.searchParams.set('ibs_auth', purpose);
  return redirectTo.toString();
}
