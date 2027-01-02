interface ImportMeta {
  readonly env: {
    readonly DEV?: boolean;
    readonly PUBLIC_STK_FEEDBACK_ENABLED?: string;
    readonly PUBLIC_STK_FEEDBACK_ADMIN_NOTICE?: string;
    readonly PUBLIC_STK_FEEDBACK_TELEMETRY_ENABLED?: string;
    readonly PUBLIC_STK_FEEDBACK_OWNER_ENABLED?: string;
    readonly PUBLIC_STK_FEEDBACK_ELIGIBLE_KEYS?: string;
    readonly PUBLIC_STK_GUIDED_DEFAULT?: string;
    readonly PUBLIC_STK_RUNNER_ACCOUNT_ENABLED?: string;
    readonly PUBLIC_STK_RUNNER_EMAIL_LOGIN_ENABLED?: string;
    readonly PUBLIC_STK_RUNNER_DIRECTORY_NOTICE?: string;
    readonly PUBLIC_STK_RUNNER_PROFILE_ENABLED?: string;
    readonly PUBLIC_STK_RUNNER_ACCOUNT_STAGING?: string;
    readonly PUBLIC_STK_RUNNER_POLICY_ENABLED?: string;
    readonly PUBLIC_STK_TURNSTILE_SITE_KEY?: string;
  };
}

declare const process: {
  readonly env: Record<string, string | undefined>;
};

declare const __STK_RELEASE_ID__: string;
declare const __STK_NEARBY_ENABLED__: boolean;
