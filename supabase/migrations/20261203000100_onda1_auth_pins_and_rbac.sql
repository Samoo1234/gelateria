-- ============================================================
-- ONDA 1 - MIGRATION 1: Auth, PIN Hashing (pgcrypto), Rate Limit e RBAC
-- ============================================================

-- 1. Colunas de hash de PIN em public.employees e eliminação de PIN em texto puro
ALTER TABLE public.employees
    ADD COLUMN IF NOT EXISTS pin_hash TEXT,
    ADD COLUMN IF NOT EXISTS pin_lookup_hash TEXT;

UPDATE public.employees
SET
    pin_hash = COALESCE(pin_hash, extensions.crypt(trim(pin_code), extensions.gen_salt('bf', 10))),
    pin_lookup_hash = COALESCE(pin_lookup_hash, encode(extensions.digest(trim(pin_code) || ':gelato-pin-v1', 'sha256'), 'hex')),
    pin_code = NULL
WHERE pin_code IS NOT NULL AND trim(pin_code) <> '';

-- Limpar eventuais pin_code vazios antes da constraint
UPDATE public.employees
SET pin_code = NULL
WHERE pin_code IS NOT NULL;

ALTER TABLE public.employees
    DROP CONSTRAINT IF EXISTS employees_pin_code_must_be_null;

ALTER TABLE public.employees
    ADD CONSTRAINT employees_pin_code_must_be_null CHECK (pin_code IS NULL);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_employees_active_pin_lookup
    ON public.employees (pin_lookup_hash)
    WHERE status = 'Active' AND pin_lookup_hash IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uniq_employees_auth_user_id
    ON public.employees (auth_user_id)
    WHERE auth_user_id IS NOT NULL;

-- Revogar leitura direta de colunas sensíveis por anon/authenticated
REVOKE SELECT (pin_code, pin_hash, pin_lookup_hash, salary) ON public.employees FROM anon, authenticated;

-- 2. Tabela de controle de tentativas de login por PIN (rate limiting)
CREATE TABLE IF NOT EXISTS public.pin_login_attempts (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    scope_key TEXT NOT NULL,
    attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    success BOOLEAN NOT NULL DEFAULT false
);

ALTER TABLE public.pin_login_attempts ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_pin_login_attempts_scope_time
    ON public.pin_login_attempts (scope_key, attempted_at DESC);

-- 3. Helpers de identidade e RBAC para RLS e RPCs
CREATE OR REPLACE FUNCTION public.current_employee_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
    SELECT id
    FROM public.employees
    WHERE auth_user_id = (SELECT auth.uid())
      AND status = 'Active'
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_employee_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
    SELECT role::TEXT
    FROM public.employees
    WHERE auth_user_id = (SELECT auth.uid())
      AND status = 'Active'
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.has_any_role(p_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_role TEXT;
BEGIN
    v_role := public.current_employee_role();
    IF v_role IS NULL THEN
        RETURN false;
    END IF;

    IF lower(v_role) = 'administrador' THEN
        RETURN true;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM unnest(p_roles) AS allowed(r)
        WHERE lower(allowed.r) = lower(v_role)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.current_employee_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_employee_id() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.current_employee_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_employee_role() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.has_any_role(TEXT[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_any_role(TEXT[]) TO authenticated, service_role;

-- 4. Perfil do usuário autenticado atual (sem colunas sensíveis)
CREATE OR REPLACE FUNCTION public.get_my_employee_profile()
RETURNS TABLE(
    id UUID,
    name VARCHAR,
    role VARCHAR,
    email VARCHAR,
    status VARCHAR
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
    SELECT e.id, e.name, e.role, e.email, e.status
    FROM public.employees e
    WHERE e.auth_user_id = (SELECT auth.uid())
      AND e.status = 'Active'
    LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_my_employee_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_employee_profile() TO authenticated;

-- 5. Verificação de PIN de operador (apenas service_role / Edge Function pin-login)
CREATE OR REPLACE FUNCTION public.verify_employee_pin(
    p_pin TEXT,
    p_scope_key TEXT DEFAULT 'global'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_clean_pin TEXT := trim(COALESCE(p_pin, ''));
    v_scope TEXT := COALESCE(NULLIF(trim(p_scope_key), ''), 'global');
    v_fail_count INTEGER := 0;
    v_lookup TEXT;
    v_emp RECORD;
BEGIN
    IF v_clean_pin !~ '^\d{4,6}$' THEN
        RETURN jsonb_build_object(
            'ok', false,
            'locked', false,
            'error', 'Formato de PIN inválido. Informe 4 a 6 dígitos numéricos.'
        );
    END IF;

    SELECT COUNT(*) INTO v_fail_count
    FROM public.pin_login_attempts
    WHERE scope_key = v_scope
      AND success = false
      AND attempted_at >= NOW() - INTERVAL '5 minutes';

    IF v_fail_count >= 5 THEN
        INSERT INTO public.audit_logs (action, entity, details)
        VALUES (
            'LOGIN_PIN_LOCKED',
            'employees',
            jsonb_build_object('scope', v_scope, 'failed_attempts', v_fail_count)
        );
        RETURN jsonb_build_object(
            'ok', false,
            'locked', true,
            'error', 'Muitas tentativas incorretas. Aguarde 5 minutos para tentar novamente.'
        );
    END IF;

    v_lookup := encode(extensions.digest(v_clean_pin || ':gelato-pin-v1', 'sha256'), 'hex');

    SELECT id, name, role, email, status, auth_user_id, pin_hash
    INTO v_emp
    FROM public.employees
    WHERE status = 'Active'
      AND pin_lookup_hash = v_lookup
    LIMIT 1;

    IF v_emp.id IS NULL OR v_emp.pin_hash IS NULL OR extensions.crypt(v_clean_pin, v_emp.pin_hash) <> v_emp.pin_hash THEN
        INSERT INTO public.pin_login_attempts (scope_key, success)
        VALUES (v_scope, false);

        INSERT INTO public.audit_logs (action, entity, details)
        VALUES (
            'LOGIN_PIN_FAILED',
            'employees',
            jsonb_build_object('scope', v_scope)
        );

        RETURN jsonb_build_object(
            'ok', false,
            'locked', false,
            'error', 'PIN incorreto ou operador inativo.'
        );
    END IF;

    INSERT INTO public.pin_login_attempts (scope_key, success)
    VALUES (v_scope, true);

    RETURN jsonb_build_object(
        'ok', true,
        'locked', false,
        'employee', jsonb_build_object(
            'id', v_emp.id,
            'name', v_emp.name,
            'role', v_emp.role,
            'email', v_emp.email,
            'status', v_emp.status,
            'auth_user_id', v_emp.auth_user_id
        )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_employee_pin(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_employee_pin(TEXT, TEXT) TO service_role;

-- 6. Verificação de PIN gerencial (para autorizar desvios de produção)
CREATE OR REPLACE FUNCTION public.verify_manager_pin(p_pin TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_actor_id UUID := public.current_employee_id();
    v_clean_pin TEXT := trim(COALESCE(p_pin, ''));
    v_scope TEXT;
    v_fail_count INTEGER := 0;
    v_lookup TEXT;
    v_mgr RECORD;
BEGIN
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Operador não autenticado.';
    END IF;

    IF v_clean_pin !~ '^\d{4,6}$' THEN
        RETURN jsonb_build_object(
            'authorized', false,
            'error', 'PIN gerencial inválido. Informe 4 a 6 dígitos.'
        );
    END IF;

    v_scope := 'mgr:' || (SELECT auth.uid())::TEXT;

    SELECT COUNT(*) INTO v_fail_count
    FROM public.pin_login_attempts
    WHERE scope_key = v_scope
      AND success = false
      AND attempted_at >= NOW() - INTERVAL '5 minutes';

    IF v_fail_count >= 5 THEN
        RETURN jsonb_build_object(
            'authorized', false,
            'locked', true,
            'error', 'Limite de tentativas excedido. Aguarde 5 minutos.'
        );
    END IF;

    v_lookup := encode(extensions.digest(v_clean_pin || ':gelato-pin-v1', 'sha256'), 'hex');

    SELECT id, name, role, pin_hash
    INTO v_mgr
    FROM public.employees
    WHERE status = 'Active'
      AND pin_lookup_hash = v_lookup
    LIMIT 1;

    IF v_mgr.id IS NULL OR v_mgr.pin_hash IS NULL OR extensions.crypt(v_clean_pin, v_mgr.pin_hash) <> v_mgr.pin_hash THEN
        INSERT INTO public.pin_login_attempts (scope_key, success)
        VALUES (v_scope, false);

        INSERT INTO public.audit_logs (employee_id, action, entity, details)
        VALUES (v_actor_id, 'MANAGER_PIN_FAILED', 'employees', jsonb_build_object('scope', v_scope));

        RETURN jsonb_build_object(
            'authorized', false,
            'error', 'PIN gerencial incorreto ou colaborador inativo.'
        );
    END IF;

    IF lower(COALESCE(v_mgr.role, '')) NOT IN ('administrador', 'gerente') THEN
        INSERT INTO public.pin_login_attempts (scope_key, success)
        VALUES (v_scope, false);

        INSERT INTO public.audit_logs (employee_id, action, entity, entity_id, details)
        VALUES (
            v_actor_id,
            'MANAGER_PIN_UNAUTHORIZED_ROLE',
            'employees',
            v_mgr.id::TEXT,
            jsonb_build_object('attempted_role', v_mgr.role)
        );

        RETURN jsonb_build_object(
            'authorized', false,
            'error', 'Apenas Gerentes ou Administradores podem autorizar desvios técnicos.'
        );
    END IF;

    INSERT INTO public.pin_login_attempts (scope_key, success)
    VALUES (v_scope, true);

    RETURN jsonb_build_object(
        'authorized', true,
        'employee_id', v_mgr.id,
        'name', v_mgr.name,
        'role', v_mgr.role
    );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_manager_pin(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_manager_pin(TEXT) TO authenticated;

-- 7. RPC segura para criação e edição de colaboradores (RBAC + hash de PIN + auditoria)
CREATE OR REPLACE FUNCTION public.admin_upsert_employee(
    p_id UUID DEFAULT NULL,
    p_name TEXT DEFAULT NULL,
    p_role TEXT DEFAULT NULL,
    p_email TEXT DEFAULT NULL,
    p_phone TEXT DEFAULT NULL,
    p_status TEXT DEFAULT 'Active',
    p_pin TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_actor_id UUID := public.current_employee_id();
    v_actor_role TEXT := public.current_employee_role();
    v_clean_name TEXT := trim(COALESCE(p_name, ''));
    v_clean_role TEXT := trim(COALESCE(p_role, ''));
    v_clean_email TEXT := NULLIF(trim(COALESCE(p_email, '')), '');
    v_clean_phone TEXT := NULLIF(trim(COALESCE(p_phone, '')), '');
    v_clean_status TEXT := trim(COALESCE(p_status, 'Active'));
    v_clean_pin TEXT := NULLIF(trim(COALESCE(p_pin, '')), '');
    v_pin_hash TEXT := NULL;
    v_pin_lookup TEXT := NULL;
    v_existing RECORD;
    v_active_admins INTEGER := 0;
    v_result RECORD;
BEGIN
    IF v_actor_id IS NULL OR NOT public.has_any_role(ARRAY['Administrador', 'Gerente']) THEN
        RAISE EXCEPTION 'Permissão negada para gerenciar colaboradores.';
    END IF;

    IF v_clean_name = '' THEN
        RAISE EXCEPTION 'O nome do colaborador é obrigatório.';
    END IF;

    IF v_clean_role NOT IN ('Administrador', 'Gerente', 'Produção', 'Caixa') THEN
        RAISE EXCEPTION 'Cargo inválido: %.', v_clean_role;
    END IF;

    IF v_clean_status NOT IN ('Active', 'Inactive') THEN
        RAISE EXCEPTION 'Status inválido: %.', v_clean_status;
    END IF;

    IF lower(COALESCE(v_actor_role, '')) <> 'administrador' AND lower(v_clean_role) = 'administrador' THEN
        RAISE EXCEPTION 'Apenas um Administrador Geral pode atribuir o cargo Administrador.';
    END IF;

    IF v_clean_pin IS NOT NULL THEN
        IF v_clean_pin !~ '^\d{4,6}$' THEN
            RAISE EXCEPTION 'O PIN deve conter entre 4 e 6 dígitos numéricos.';
        END IF;

        v_pin_lookup := encode(extensions.digest(v_clean_pin || ':gelato-pin-v1', 'sha256'), 'hex');
        v_pin_hash := extensions.crypt(v_clean_pin, extensions.gen_salt('bf', 10));

        IF EXISTS (
            SELECT 1
            FROM public.employees
            WHERE status = 'Active'
              AND pin_lookup_hash = v_pin_lookup
              AND (p_id IS NULL OR id <> p_id)
        ) THEN
            RAISE EXCEPTION 'Este PIN já está em uso por outro colaborador ativo.';
        END IF;
    END IF;

    IF p_id IS NULL THEN
        IF v_clean_pin IS NULL THEN
            RAISE EXCEPTION 'Informe um PIN numérico de 4 a 6 dígitos para o novo colaborador.';
        END IF;

        INSERT INTO public.employees (
            name, role, email, phone, status, pin_code, pin_hash, pin_lookup_hash
        ) VALUES (
            v_clean_name, v_clean_role, v_clean_email, v_clean_phone, v_clean_status, NULL, v_pin_hash, v_pin_lookup
        )
        RETURNING id, name, role, email, phone, status, created_at, updated_at
        INTO v_result;

        INSERT INTO public.audit_logs (employee_id, action, entity, entity_id, details)
        VALUES (
            v_actor_id,
            'EMPLOYEE_CREATED',
            'employees',
            v_result.id::TEXT,
            jsonb_build_object('name', v_result.name, 'role', v_result.role, 'status', v_result.status)
        );
    ELSE
        SELECT * INTO v_existing FROM public.employees WHERE id = p_id FOR UPDATE;
        IF v_existing.id IS NULL THEN
            RAISE EXCEPTION 'Colaborador não encontrado.';
        END IF;

        IF lower(COALESCE(v_actor_role, '')) <> 'administrador' AND lower(COALESCE(v_existing.role, '')) = 'administrador' THEN
            RAISE EXCEPTION 'Apenas um Administrador Geral pode editar outro Administrador.';
        END IF;

        IF p_id = v_actor_id AND v_clean_status <> 'Active' THEN
            RAISE EXCEPTION 'Você não pode inativar o seu próprio usuário em uso.';
        END IF;

        IF lower(COALESCE(v_existing.role, '')) = 'administrador'
           AND v_existing.status = 'Active'
           AND (lower(v_clean_role) <> 'administrador' OR v_clean_status <> 'Active') THEN
            SELECT COUNT(*) INTO v_active_admins
            FROM public.employees
            WHERE lower(role) = 'administrador' AND status = 'Active' AND id <> p_id;

            IF v_active_admins = 0 THEN
                RAISE EXCEPTION 'Não é possível remover ou inativar o último Administrador ativo do sistema.';
            END IF;
        END IF;

        -- Se reativando sem novo PIN, checar colisão do PIN existente
        IF v_clean_status = 'Active' AND v_pin_lookup IS NULL AND v_existing.pin_lookup_hash IS NOT NULL THEN
            IF EXISTS (
                SELECT 1 FROM public.employees
                WHERE status = 'Active' AND pin_lookup_hash = v_existing.pin_lookup_hash AND id <> p_id
            ) THEN
                RAISE EXCEPTION 'O PIN anterior deste colaborador colide com outro colaborador ativo. Defina um novo PIN.';
            END IF;
        END IF;

        UPDATE public.employees
        SET
            name = v_clean_name,
            role = v_clean_role,
            email = v_clean_email,
            phone = v_clean_phone,
            status = v_clean_status,
            pin_code = NULL,
            pin_hash = COALESCE(v_pin_hash, pin_hash),
            pin_lookup_hash = COALESCE(v_pin_lookup, pin_lookup_hash),
            updated_at = NOW()
        WHERE id = p_id
        RETURNING id, name, role, email, phone, status, created_at, updated_at
        INTO v_result;

        INSERT INTO public.audit_logs (employee_id, action, entity, entity_id, details)
        VALUES (
            v_actor_id,
            'EMPLOYEE_UPDATED',
            'employees',
            v_result.id::TEXT,
            jsonb_build_object(
                'name', v_result.name,
                'role', v_result.role,
                'status', v_result.status,
                'pin_changed', (v_clean_pin IS NOT NULL)
            )
        );
    END IF;

    RETURN jsonb_build_object(
        'id', v_result.id,
        'name', v_result.name,
        'role', v_result.role,
        'email', v_result.email,
        'phone', v_result.phone,
        'status', v_result.status,
        'created_at', v_result.created_at,
        'updated_at', v_result.updated_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_employee(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_upsert_employee(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
