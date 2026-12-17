export interface IbsAuthRedirectOptions {
  previewTesterProgramme: boolean;
  origin: string;
  pathname: string;
  purpose?: 'reset' | 'invite';
}

export declare const IBS_PREVIEW_AUTH_REDIRECT_URL: string;

export declare function getIbsAuthRedirectUrl(
  options: IbsAuthRedirectOptions
): string;
