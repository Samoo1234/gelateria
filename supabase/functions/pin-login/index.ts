import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Método não permitido." }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      return jsonResponse({ error: "Configuração do servidor incompleta." }, 500);
    }

    const body = await req.json().catch(() => ({}));
    const pin = typeof body?.pin === "string" ? body.pin.trim() : "";
    const terminalCode = typeof body?.terminal_code === "string" ? body.terminal_code.trim() : "";

    if (!/^\d{4,6}$/.test(pin)) {
      return jsonResponse({ error: "Informe um PIN numérico de 4 a 6 dígitos." }, 400);
    }

    const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    const cfIp = req.headers.get("cf-connecting-ip")?.trim();
    const clientIp = cfIp || forwarded || "unknown";
    const scopeKey = terminalCode ? `pin:${terminalCode}:${clientIp}` : `pin:${clientIp}`;

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: verifyRes, error: verifyErr } = await adminClient.rpc("verify_employee_pin", {
      p_pin: pin,
      p_scope_key: scopeKey,
    });

    if (verifyErr) {
      console.error("verify_employee_pin error:", verifyErr);
      return jsonResponse({ error: "Falha ao validar PIN no servidor." }, 500);
    }

    if (!verifyRes?.ok) {
      const status = verifyRes?.locked ? 429 : 401;
      return jsonResponse({ error: verifyRes?.error || "PIN incorreto ou operador inativo." }, status);
    }

    const emp = verifyRes.employee as {
      id: string;
      name: string;
      role: string;
      email: string | null;
      status: string;
      auth_user_id: string | null;
    };

    let authUserId = emp.auth_user_id;
    let resolvedEmail = (emp.email && emp.email.trim()) || `emp-${emp.id}@gelato.local`;

    if (!authUserId) {
      const { data: createdUser, error: createErr } = await adminClient.auth.admin.createUser({
        email: resolvedEmail,
        email_confirm: true,
        password: `${crypto.randomUUID()}-${crypto.randomUUID()}`,
        app_metadata: { role: emp.role, employee_id: emp.id },
        user_metadata: { name: emp.name },
      });

      if (createErr || !createdUser?.user) {
        // Caso já exista usuário em auth.users com este e-mail, localizar e vincular
        let foundUser: { id: string; email?: string; app_metadata?: Record<string, unknown> } | null = null;
        let page = 1;
        while (!foundUser) {
          const { data: usersPage, error: listErr } = await adminClient.auth.admin.listUsers({
            page,
            perPage: 100,
          });
          if (listErr || !usersPage?.users?.length) break;
          foundUser =
            usersPage.users.find((u) => (u.email || "").toLowerCase() === resolvedEmail.toLowerCase()) ||
            null;
          if (usersPage.users.length < 100) break;
          page++;
        }

        if (!foundUser) {
          console.error("Erro ao criar/localizar auth user:", createErr);
          return jsonResponse({ error: "Falha ao provisionar sessão autenticada." }, 500);
        }

        authUserId = foundUser.id;
        resolvedEmail = foundUser.email || resolvedEmail;
        await adminClient.auth.admin.updateUserById(authUserId, {
          email_confirm: true,
          app_metadata: { ...(foundUser.app_metadata || {}), role: emp.role, employee_id: emp.id },
          user_metadata: { name: emp.name },
        });
      } else {
        authUserId = createdUser.user.id;
        resolvedEmail = createdUser.user.email || resolvedEmail;
      }

      const { error: linkEmpErr } = await adminClient
        .from("employees")
        .update({ auth_user_id: authUserId })
        .eq("id", emp.id);

      if (linkEmpErr) {
        console.error("Erro ao vincular auth_user_id:", linkEmpErr);
        return jsonResponse({ error: "Falha ao vincular operador autenticado." }, 500);
      }
    } else {
      const { data: existingAuth, error: getUserErr } = await adminClient.auth.admin.getUserById(authUserId);
      if (getUserErr || !existingAuth?.user) {
        return jsonResponse({ error: "Conta autenticada vinculada não encontrada." }, 500);
      }
      resolvedEmail = existingAuth.user.email || resolvedEmail;
      await adminClient.auth.admin.updateUserById(authUserId, {
        app_metadata: {
          ...(existingAuth.user.app_metadata || {}),
          role: emp.role,
          employee_id: emp.id,
        },
        user_metadata: { name: emp.name },
      });
    }

    const { data: linkData, error: linkErr } = await adminClient.auth.admin.generateLink({
      type: "magiclink",
      email: resolvedEmail,
    });

    const hashedToken = linkData?.properties?.hashed_token;
    if (linkErr || !hashedToken) {
      console.error("generateLink error:", linkErr);
      return jsonResponse({ error: "Falha ao emitir token de sessão." }, 500);
    }

    const anonClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: otpData, error: otpErr } = await anonClient.auth.verifyOtp({
      token_hash: hashedToken,
      type: "magiclink",
    });

    if (otpErr || !otpData?.session) {
      console.error("verifyOtp error:", otpErr);
      return jsonResponse({ error: "Falha ao validar token de sessão." }, 500);
    }

    await adminClient.from("audit_logs").insert({
      employee_id: emp.id,
      action: "LOGIN_PIN_SUCCESS",
      entity: "employees",
      entity_id: emp.id,
      terminal_code: terminalCode || null,
      details: { operator: emp.name, role: emp.role },
    });

    return jsonResponse({
      session: {
        access_token: otpData.session.access_token,
        refresh_token: otpData.session.refresh_token,
      },
      user: {
        id: emp.id,
        name: emp.name,
        role: emp.role,
        email: emp.email,
        status: emp.status,
      },
    });
  } catch (err) {
    console.error("pin-login unhandled error:", err);
    return jsonResponse({ error: "Erro interno no servidor de autenticação." }, 500);
  }
});
