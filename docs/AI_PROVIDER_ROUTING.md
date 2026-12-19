# AI provider routing

Kerygma and the IBS AI Mentor use server-side provider selection. Browser requests cannot choose a provider or supply a paid-tier flag.

## Provider policy

- Free and testing accounts use Cloudflare Workers AI.
- Active subscription accounts use OpenRouter.
- The verified Supabase user's app_metadata.ai_tier is the only tier signal. The exact value subscription selects OpenRouter. Missing, unknown, or other values select the free Cloudflare tier.
- user_metadata and browser-submitted plan fields are never trusted.
- There is no automatic provider failover. Free users never incur OpenRouter usage when Cloudflare is unavailable or its shared quota is exhausted. Subscribers never silently fall back to Cloudflare.

The current IBS/Kerygma repository does not contain the PayFast subscription lifecycle or a subscription-entitlement webhook. Until a trusted payment webhook updates Supabase app_metadata.ai_tier, paid accounts must be granted the value through a trusted administrative process. Do not set this field from the browser or a user-editable profile form. The future payment integration must set ai_tier: subscription only after confirming an active paid entitlement and clear/downgrade it when that entitlement expires or is cancelled.

## Render environment variables

Set these in the server's Render environment, not in browser code:

| Variable | Purpose |
|---|---|
| CLOUDFLARE_ACCOUNT_ID | Cloudflare account containing Workers AI |
| CLOUDFLARE_API_TOKEN | Server-only API token with Account > Workers AI > Read permission |
| CLOUDFLARE_AI_MODEL | Optional model override; default is @cf/meta/llama-3.3-70b-instruct-fp8-fast |
| CLOUDFLARE_AI_GATEWAY_ID | Optional gateway ID; defaults to default |
| OPENROUTER_API_KEY | Existing server-only OpenRouter credential for subscription accounts |
| OPENROUTER_MODEL | Optional paid model override; defaults to the existing server setting |

Cloudflare's OpenAI-compatible endpoint is /accounts/{account_id}/ai/v1/chat/completions. Workers AI model requests include the cf-aig-gateway-id header. The selected default Cloudflare model is documented as supporting JSON Mode, which Kerygma needs for its structured stage workflows.

## Usage and limits

Cloudflare's Workers Free plan currently includes a shared 10,000-Neuron daily allocation. It is shared by all use of Workers AI on the Cloudflare account and resets at 00:00 UTC. The server also applies a small per-user burst limit to free/testing accounts. Cloudflare capacity or daily-allocation errors are reported to the user; they do not trigger paid OpenRouter failover.

## Security and acceptance

- Never expose either provider API token through /api/config, client JavaScript, localStorage, or HTML.
- /api/sermon-ai and /api/mentor both call the same server-side tier resolver.
- Keep the existing Supabase bearer-token verification before provider selection.
- Test the free/testing route, subscription route, missing credentials, user_metadata spoofing, Cloudflare structured JSON response, rate limits, and no-failover behavior.
- Provider routing is separate from Kerygma sermon cloud synchronisation. Signing in for AI does not start sermon sync.
