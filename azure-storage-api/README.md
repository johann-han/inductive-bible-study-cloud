# IBS Azure storage API — preview deployment

## Purpose

This is the isolated storage service for the new IBS Cloudflare preview. Cloudflare remains responsible for the IBS interface, static assets and application routing. Azure Functions runs the authenticated storage API in Azure and connects to the existing isolated Azure SQL evaluation database.

The legacy IBS and Kerygma services are not changed by this project. No production database records are copied or migrated.

## Staged routing

| Request | Current route |
|---|---|
| IBS interface and static assets | Cloudflare Worker / Static Assets |
| Read-only SQL diagnostic | Azure API when its protected Cloudflare bindings are configured; otherwise existing Cloudflare diagnostic fallback |
| Study reads and writes | Temporary Render storage proxy, pending Gate 1 and Gate 2 |
| Kerygma sermon storage | Temporary Render storage proxy, pending a later administrator-only acceptance gate |

The Azure API already implements study and sermon GET/PUT operations. The Worker deliberately does not route those requests to Azure until direct connectivity and read-only study retrieval have passed acceptance.

## Security controls

- Only the dedicated IBS preview Supabase Auth project is accepted. There is no production Supabase or SQL credential fallback.
- Every request must contain a verified Supabase bearer token and the server-only shared Worker token.
- Tokens must represent a password-authenticated session and the Supabase user must have a confirmed email.
- Non-administrator access is checked against \`ibs_preview_has_workspace_access\`.
- Kerygma sermon endpoints are administrator-only.
- The owner UUID comes from the verified Supabase Auth response, never from the request body.
- The existing \`createAzureSqlStore\` performs owner-scoped parameterized SQL operations and validates record payloads.
- Request bodies are limited to 8 MB and 200 rows per batch.
- The diagnostic performs DNS, TCP and an owner-scoped study SELECT only. It returns limited record identities, not note content, and always reports \`recordsChanged: false\`.
- The Azure SQL password and shared Worker token are secure Function App settings. They are not committed to Git or returned to the browser.
- The Function App endpoint is HTTPS-only. Calls from the Worker also require the shared internal token.

## Azure network architecture

The Bicep template provisions:
- A Linux Azure Functions Premium EP1 plan running Node.js 22.
- A dedicated VNet integration subnet.
- A Standard NAT Gateway and static Standard public IP.
- A private-by-default Azure Storage account for the Functions host runtime.
- A Function App configured with the isolated preview Auth and Azure SQL credentials.

The VNet integration itself is connected after provisioning using the Azure CLI commands below. The Function App must route all outbound internet traffic through that VNet before its NAT address is used for Azure SQL.

### Important cost boundary

The Premium EP1 plan, NAT Gateway, static public IP and host storage account have ongoing Azure charges. This template is prepared for review only. Do not deploy it or add firewall rules until the user has explicitly approved the resources and their expected monthly cost.

## Provisioning checklist

1. Select the Azure region for the Function App and VNet. Prefer the region containing the existing Azure SQL server to reduce network latency where available.
2. Create or select a resource group.
3. Review \`infra/main.bicep\`. It targets only the fixed evaluation server \`ibs-eval-jh-2026.database.windows.net\`, database \`ibs_sql_evaluation\`, and application login \`ibs_app_user\`.
4. Generate a random shared Worker token of at least 32 characters. Use the same value for the secure Bicep parameter and later for the Cloudflare Worker secret. Do not put it in a committed parameters file.
5. Deploy the Bicep template using the Azure Portal Bicep deployment experience or an approved secure deployment pipeline. Mark the Supabase anon key, SQL password and shared Worker token as secure parameters.
6. Record the template output \`natGatewayPublicIp\`. Do not add it to Azure SQL yet.
7. Connect the Function App to the delegated VNet subnet and enable route-all:

   \`\`\`powershell
   az functionapp vnet-integration add --resource-group <resource-group> --name <function-app-name> --vnet <function-app-name>-vnet --subnet functions-integration
   az functionapp config set --resource-group <resource-group> --name <function-app-name> --vnet-route-all-enabled
   \`\`\`

8. Verify the Function App reports the NAT Gateway public IP as its outbound address. Only then add a single Azure SQL firewall rule for that exact static address. Do not use a broad IP range or allow Azure services indiscriminately.
9. Set the GitHub repository variable \`IBS_AZURE_STORAGE_FUNCTIONAPP_NAME\` and secret \`IBS_AZURE_STORAGE_FUNCTIONAPP_PUBLISH_PROFILE\` for the isolated Function App.
10. Run the manual GitHub workflow **Deploy IBS Azure storage API** from branch \`ibs-preview\`.
11. In the Cloudflare Worker environment, set:
    - \`IBS_AZURE_STORAGE_API_ORIGIN\` to the Function App HTTPS origin, such as \`https://<function-app-name>.azurewebsites.net\`.
    - \`IBS_AZURE_STORAGE_API_TOKEN\` as a Cloudflare secret, using the same random token provisioned in Azure.
12. Deploy the Worker configuration to the permanent Cloudflare preview.
13. Run **Cloud Sync → Test SQL connection**. The expected result is DNS resolved, TCP reachable, SQL study query passed, and no records changed.

## Migration acceptance gates

### Gate 1 — direct connectivity

The diagnostic must pass through Cloudflare → Azure Function → NAT Gateway → Azure SQL. Verify the reported outbound address matches the NAT Gateway IP and that the result includes \`recordsChanged: false\`.

### Gate 2 — direct study reads

Only after Gate 1 passes, route \`GET /api/storage/studies\` through the Azure API. Compare record identities/counts for the same account against the existing route. Do not write, delete, merge or edit any records during this comparison.

### Gate 3 — study writes

Only after Gate 2 passes, route \`PUT /api/storage/studies\` through Azure. Use a synthetic test study and explicit user approval before making the live write. Verify persistence and owner isolation.

### Gate 4 — sermon storage and Render removal

Move the administrator-only sermon endpoints after their own acceptance test. Remove the Render proxy and its origin variable only after all storage routes have passed. Keep Render available as a rollback target until the Cloudflare-hosted IBS has completed acceptance.

## Rollback

Until the Azure API origin and Worker token are configured, the diagnostic continues to use the existing Cloudflare diagnostic fallback and study/sermon operations continue through the existing Render proxy. If the Azure API is configured but fails, remove its two Worker bindings to return the diagnostic to the previous fallback. No database record changes are part of that rollback.
