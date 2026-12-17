/**
 * Builds an authentication callback URL.
 *
 * The preview tester programme always returns to the permanent hosted preview,
 * even when registration is initiated from a local development server.
 */
export const IBS_PREVIEW_AUTH_REDIRECT_URL =
  'https://ibs-preview.onrender.com/next-preview';

export function getIbsAuthRedirectUrl({
  previewTesterProgramme,
  origin,
  pathname,
  purpose
}) {
  const redirectTo = previewTesterProgramme
    ? new URL(IBS_PREVIEW_AUTH_REDIRECT_URL)
    : new URL(`${origin}${pathname}`);

  if (purpose) redirectTo.searchParams.set('ibs_auth', purpose);
  return redirectTo.toString();
}
