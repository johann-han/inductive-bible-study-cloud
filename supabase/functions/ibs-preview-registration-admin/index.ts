import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const DEFAULT_INVITE_REDIRECT_ORIGIN = "https://ibs-preview.onrender.com";

function getInviteRedirectUrl(): string {
  const configuredOrigin = String(Deno.env.get("IBS_PREVIEW_AUTH_REDIRECT_ORIGIN") || "").trim();
  if (!configuredOrigin) {
    return DEFAULT_INVITE_REDIRECT_ORIGIN + "/next-preview?ibs_auth=invite";
  }

  try {
    const parsed = new URL(configuredOrigin);
    const allowedHost = parsed.hostname === "ibs-preview.onrender.com" ||
      parsed.hostname.startsWith("ibs-preview-cloudflare.") && parsed.hostname.endsWith(".workers.dev");
    if (parsed.protocol !== "https:" || !allowedHost ||
        parsed.username || parsed.password || parsed.search || parsed.hash ||
        (parsed.pathname !== "/" && parsed.pathname !== "")) {
      console.error("IBS preview invite redirect origin was rejected by the allowlist.");
      return DEFAULT_INVITE_REDIRECT_ORIGIN + "/next-preview?ibs_auth=invite";
    }
    return parsed.origin + "/next-preview?ibs_auth=invite";
  } catch {
    console.error("IBS preview invite redirect origin was invalid.");
    return DEFAULT_INVITE_REDIRECT_ORIGIN + "/next-preview?ibs_auth=invite";
  }
}

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

function hasPasswordAuthentication(token: string, userId: string): boolean {
  const claims = decodeJwtPayload(token);
  if (claims?.sub !== userId || claims?.role !== "authenticated" || !Array.isArray(claims.amr)) return false;

  const methods = claims.amr.map((entry) => {
    if (typeof entry === "string") return entry;
    if (entry && typeof entry === "object" && typeof (entry as Record<string, unknown>).method === "string") {
      return String((entry as Record<string, unknown>).method);
    }
    return null;
  }).filter((method): method is string => typeof method === "string");

  const passwordIndex = methods.indexOf("password");
  if (passwordIndex < 0) return false;

  const allowedAfterPassword = new Set([
    "token_refresh",
    "totp",
    "mfa/totp",
    "mfa/phone",
    "mfa/webauthn",
    "mfa/recovery_code",
  ]);
  return methods.slice(0, passwordIndex).every((method) => allowedAfterPassword.has(method));
}

function normalizeEmail(value: unknown): string {
  return String(value || "").trim().toLowerCase();
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json({ error: "The isolated preview invitation service is not configured." }, 503);
  }

  const authorization = request.headers.get("Authorization") || "";
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) return json({ error: "Sign in before continuing." }, 401);
  const accessToken = tokenMatch[1];

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return json({ error: "A valid request body is required." }, 400);
  }
  const action = String(body.action || "");

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: "Bearer " + accessToken } },
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const { data: userResult, error: userError } = await userClient.auth.getUser(accessToken);
  const user = userResult?.user;
  if (userError || !user?.id || !user.email) return json({ error: "Your IBS sign-in session is invalid or has expired." }, 401);

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });

  if (action === "approve") {
    const { error: adminCheckError } = await userClient.rpc("ibs_preview_admin_dashboard");
    if (adminCheckError) return json({ error: "Administrator access is required to approve registrations." }, 403);

    const registrationId = String(body.registrationId || "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(registrationId)) {
      return json({ error: "Select a valid pending registration." }, 400);
    }

    const { data: registration, error: registrationError } = await adminClient
      .from("ibs_preview_tester_registrations")
      .select("id,email,full_name,status")
      .eq("id", registrationId)
      .maybeSingle();

    if (registrationError) return json({ error: "The registration could not be loaded." }, 502);
    if (!registration) return json({ error: "This registration was not found." }, 404);
    if (registration.status !== "pending") return json({ error: "This registration has already been reviewed." }, 409);

    const normalizedEmail = normalizeEmail(registration.email);
    const { data: usersData, error: usersError } = await adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (usersError) return json({ error: "The applicant account could not be checked." }, 502);
    const existingUser = (usersData?.users || []).find((candidate) =>
      normalizeEmail(candidate.email) === normalizedEmail
    );

    const { data: reservation, error: reservationError } = await adminClient.rpc(
      "ibs_preview_reserve_registration_invitation",
      { p_registration_id: registrationId, p_admin_user_id: user.id },
    );
    if (reservationError) {
      const message = reservationError.message || "A tester place could not be reserved.";
      const status = message.toLowerCase().includes("full") ? 409 : 400;
      return json({ error: message }, status);
    }

    let invitedUserId: string | null = null;
    let invitationSent = false;
    if (existingUser) {
      if (!existingUser.email_confirmed_at) {
        await adminClient.rpc("ibs_preview_release_registration_invitation", { p_registration_id: registrationId });
        return json({
          error: "An account already exists for this email address, but its email has not been confirmed. The applicant must complete that confirmation before the request can be approved.",
        }, 409);
      }
      invitedUserId = existingUser.id;
    } else {
      const { data: inviteResult, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(
        normalizedEmail,
        {
          redirectTo: getInviteRedirectUrl(),
          data: { full_name: registration.full_name },
        },
      );
      if (inviteError || !inviteResult?.user?.id) {
        await adminClient.rpc("ibs_preview_release_registration_invitation", { p_registration_id: registrationId });
        return json({
          error: "Supabase could not send the invitation. Check the email address and preview Auth email configuration, then try again.",
        }, 502);
      }
      invitedUserId = inviteResult.user.id;
      invitationSent = true;
    }

    const { error: finaliseError } = await adminClient.rpc(
      "ibs_preview_finish_registration_invitation",
      { p_registration_id: registrationId, p_user_id: invitedUserId },
    );
    if (finaliseError) {
      console.error("IBS preview invitation was sent but could not be linked to its registration:", finaliseError.message);
      return json({
        error: "The invitation was sent, but the tester record could not be finalised. The reserved place has been held; contact the administrator before retrying.",
      }, 502);
    }

    return json({
      ok: true,
      invitationSent,
      message: invitationSent
        ? "The application has been approved and an invitation email has been sent. The applicant must open the invitation and create a password before IBS access is activated."
        : "The existing confirmed account has been linked to this approved request. The applicant must sign in with its password to activate IBS access.",
    });
  }

  if (action === "activate") {
    if (!hasPasswordAuthentication(accessToken, user.id)) {
      return json({ ok: false, passwordRequired: true, message: "Create your password and sign in before activating IBS access." }, 403);
    }
    if (!user.email_confirmed_at && !user.confirmed_at) {
      return json({ ok: false, emailConfirmationRequired: true, message: "Confirm your email address before activating IBS access." }, 403);
    }

    const { data: registration, error: registrationError } = await adminClient
      .from("ibs_preview_tester_registrations")
      .select("id,status,user_id")
      .eq("email", normalizeEmail(user.email))
      .in("status", ["inviting", "invited", "approved"])
      .maybeSingle();

    if (registrationError) return json({ error: "Your invitation could not be verified." }, 502);
    if (!registration) return json({ ok: false, awaitingInvitation: true, message: "No approved invitation is waiting for this account." });

    // The applicant can open the invite immediately after Supabase sends it,
    // before the approval request has finished linking the new Auth account.
    // Complete that link only after the invitee has confirmed the email and
    // established password authentication.
    if (registration.status === "inviting" && !registration.user_id) {
      const { error: finishError } = await adminClient.rpc(
        "ibs_preview_finish_registration_invitation",
        { p_registration_id: registration.id, p_user_id: user.id },
      );
      if (finishError) return json({ error: "Your invitation is still being linked. Please try again shortly." }, 409);
    } else if (registration.user_id !== user.id) {
      return json({ error: "This invitation belongs to a different account." }, 403);
    }

    const { data: activation, error: activationError } = await adminClient.rpc(
      "ibs_preview_activate_invited_tester",
      { p_registration_id: registration.id, p_user_id: user.id },
    );
    if (activationError) return json({ error: activationError.message || "IBS account activation failed." }, 403);

    return json({
      ok: true,
      message: (activation as Record<string, unknown> | null)?.message || "Your IBS tester account is active.",
    });
  }

  return json({ error: "Unsupported invitation action." }, 400);
});
