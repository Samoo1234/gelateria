-- ============================================================================
-- Onda 2 — RPCs Atômicas de Caixa (Abertura, Movimentação, Resumo e Fechamento)
-- ============================================================================

-- 1. open_cash_session
CREATE OR REPLACE FUNCTION public.open_cash_session(
    p_terminal_id UUID,
    p_initial_amount NUMERIC,
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_id UUID := public.current_employee_id();
    v_terminal_exists BOOLEAN;
    v_initial NUMERIC(10, 2);
    v_notes TEXT := NULLIF(trim(COALESCE(p_notes, '')), '');
    v_session public.cash_register_sessions%ROWTYPE;
BEGIN
    IF v_actor_id IS NULL OR NOT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa']) THEN
        RAISE EXCEPTION 'Permissão negada para operar o caixa.';
    END IF;

    IF p_terminal_id IS NULL THEN
        RAISE EXCEPTION 'Informe um terminal válido para abrir o caixa.';
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM public.terminals
        WHERE id = p_terminal_id
          AND is_active = true
    ) INTO v_terminal_exists;

    IF NOT v_terminal_exists THEN
        RAISE EXCEPTION 'Terminal não encontrado ou inativo.';
    END IF;

    IF p_initial_amount IS NULL OR p_initial_amount < 0 THEN
        RAISE EXCEPTION 'O fundo de troco inicial não pode ser negativo.';
    END IF;

    v_initial := ROUND(p_initial_amount, 2);

    BEGIN
        INSERT INTO public.cash_register_sessions (
            terminal_id,
            employee_id,
            initial_amount,
            status,
            opened_at,
            notes
        ) VALUES (
            p_terminal_id,
            v_actor_id,
            v_initial,
            'OPEN',
            NOW(),
            v_notes
        )
        RETURNING * INTO v_session;
    EXCEPTION
        WHEN unique_violation THEN
            RAISE EXCEPTION 'Já existe uma sessão de caixa aberta para este terminal.';
    END;

    IF v_initial > 0 THEN
        INSERT INTO public.cash_movements (
            session_id,
            employee_id,
            movement_type,
            amount,
            reason,
            is_opening_float
        ) VALUES (
            v_session.id,
            v_actor_id,
            'SUPPLY',
            v_initial,
            'Fundo de troco inicial (Abertura)',
            true
        );
    END IF;

    INSERT INTO public.audit_logs (
        employee_id,
        action,
        entity,
        entity_id,
        details
    ) VALUES (
        v_actor_id,
        'CASH_OPEN',
        'cash_register_sessions',
        v_session.id::TEXT,
        jsonb_build_object(
            'terminal_id', p_terminal_id,
            'initial_amount', v_initial
        )
    );

    RETURN to_jsonb(v_session);
END;
$$;

REVOKE ALL ON FUNCTION public.open_cash_session(UUID, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.open_cash_session(UUID, NUMERIC, TEXT) TO authenticated;

-- 2. add_cash_movement
CREATE OR REPLACE FUNCTION public.add_cash_movement(
    p_session_id UUID,
    p_movement_type TEXT,
    p_amount NUMERIC,
    p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_id UUID := public.current_employee_id();
    v_session public.cash_register_sessions%ROWTYPE;
    v_raw TEXT := upper(trim(COALESCE(p_movement_type, '')));
    v_type VARCHAR(20);
    v_amount NUMERIC(10, 2);
    v_reason TEXT := NULLIF(trim(COALESCE(p_reason, '')), '');
    v_movement public.cash_movements%ROWTYPE;
BEGIN
    IF v_actor_id IS NULL OR NOT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa']) THEN
        RAISE EXCEPTION 'Permissão negada para operar o caixa.';
    END IF;

    IF p_session_id IS NULL THEN
        RAISE EXCEPTION 'Sessão de caixa inválida.';
    END IF;

    SELECT * INTO v_session
    FROM public.cash_register_sessions
    WHERE id = p_session_id
    FOR UPDATE;

    IF v_session.id IS NULL THEN
        RAISE EXCEPTION 'Sessão de caixa não encontrada.';
    END IF;

    IF upper(COALESCE(v_session.status, '')) <> 'OPEN' THEN
        RAISE EXCEPTION 'A sessão de caixa precisa estar aberta para registrar movimentações.';
    END IF;

    v_type := CASE
        WHEN v_raw IN ('SANGRIA', 'BLEED') THEN 'BLEED'
        WHEN v_raw IN ('SUPRIMENTO', 'SUPPLY') THEN 'SUPPLY'
        ELSE NULL
    END;

    IF v_type IS NULL THEN
        RAISE EXCEPTION 'Tipo de movimentação inválido: %', p_movement_type;
    END IF;

    IF p_amount IS NULL OR p_amount <= 0 THEN
        RAISE EXCEPTION 'O valor da movimentação deve ser maior que zero.';
    END IF;

    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'A justificativa da movimentação é obrigatória.';
    END IF;

    v_amount := ROUND(p_amount, 2);

    INSERT INTO public.cash_movements (
        session_id,
        employee_id,
        movement_type,
        amount,
        reason,
        is_opening_float
    ) VALUES (
        p_session_id,
        v_actor_id,
        v_type,
        v_amount,
        v_reason,
        false
    )
    RETURNING * INTO v_movement;

    INSERT INTO public.audit_logs (
        employee_id,
        action,
        entity,
        entity_id,
        details
    ) VALUES (
        v_actor_id,
        CASE WHEN v_type = 'BLEED' THEN 'CASH_WITHDRAWAL' ELSE 'CASH_SUPPLY' END,
        'cash_movements',
        v_movement.id::TEXT,
        jsonb_build_object(
            'session_id', p_session_id,
            'movement_type', v_type,
            'amount', v_amount,
            'reason', v_reason
        )
    );

    RETURN to_jsonb(v_movement);
END;
$$;

REVOKE ALL ON FUNCTION public.add_cash_movement(UUID, TEXT, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_cash_movement(UUID, TEXT, NUMERIC, TEXT) TO authenticated;

-- 3. get_cash_session_summary
CREATE OR REPLACE FUNCTION public.get_cash_session_summary(p_session_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_id UUID := public.current_employee_id();
    v_session public.cash_register_sessions%ROWTYPE;
    v_total_sangrias NUMERIC(10, 2) := 0.00;
    v_total_suprimentos NUMERIC(10, 2) := 0.00;
    v_total_sales_money NUMERIC(10, 2) := 0.00;
    v_total_sales_pix NUMERIC(10, 2) := 0.00;
    v_total_sales_card NUMERIC(10, 2) := 0.00;
    v_total_sales_other NUMERIC(10, 2) := 0.00;
    v_initial NUMERIC(10, 2) := 0.00;
    v_expected NUMERIC(10, 2) := 0.00;
BEGIN
    IF v_actor_id IS NULL OR NOT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa']) THEN
        RAISE EXCEPTION 'Permissão negada para operar o caixa.';
    END IF;

    SELECT * INTO v_session
    FROM public.cash_register_sessions
    WHERE id = p_session_id;

    IF v_session.id IS NULL THEN
        RAISE EXCEPTION 'Sessão de caixa não encontrada.';
    END IF;

    SELECT
        ROUND(COALESCE(SUM(amount) FILTER (WHERE movement_type = 'BLEED'), 0.00), 2),
        ROUND(COALESCE(SUM(amount) FILTER (WHERE movement_type = 'SUPPLY' AND NOT COALESCE(is_opening_float, false)), 0.00), 2)
    INTO v_total_sangrias, v_total_suprimentos
    FROM public.cash_movements
    WHERE session_id = p_session_id;

    SELECT
        ROUND(COALESCE(SUM(GREATEST(op.amount - COALESCE(op.change_amount, 0.00), 0.00)) FILTER (WHERE op.payment_method = 'DINHEIRO'), 0.00), 2),
        ROUND(COALESCE(SUM(op.amount) FILTER (WHERE op.payment_method = 'PIX'), 0.00), 2),
        ROUND(COALESCE(SUM(op.amount) FILTER (WHERE op.payment_method IN ('CARTAO_DEBITO', 'CARTAO_CREDITO')), 0.00), 2),
        ROUND(COALESCE(SUM(op.amount) FILTER (WHERE op.payment_method NOT IN ('DINHEIRO', 'PIX', 'CARTAO_DEBITO', 'CARTAO_CREDITO')), 0.00), 2)
    INTO v_total_sales_money, v_total_sales_pix, v_total_sales_card, v_total_sales_other
    FROM public.order_payments op
    JOIN public.orders o ON o.id = op.order_id
    WHERE o.session_id = p_session_id
      AND COALESCE(o.status, '') <> 'Cancelled';

    v_initial := ROUND(COALESCE(v_session.initial_amount, 0.00), 2);
    v_expected := ROUND(v_initial + v_total_suprimentos + v_total_sales_money - v_total_sangrias, 2);

    RETURN jsonb_build_object(
        'session', to_jsonb(v_session),
        'initialAmount', v_initial,
        'totalSalesMoney', v_total_sales_money,
        'totalSalesCard', v_total_sales_card,
        'totalSalesPix', v_total_sales_pix,
        'totalSalesOther', v_total_sales_other,
        'totalSangrias', v_total_sangrias,
        'totalSuprimentos', v_total_suprimentos,
        'expectedCashInDrawer', v_expected
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_cash_session_summary(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_cash_session_summary(UUID) TO authenticated;

-- 4. close_cash_session
CREATE OR REPLACE FUNCTION public.close_cash_session(
    p_session_id UUID,
    p_closing_actual_amount NUMERIC,
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_id UUID := public.current_employee_id();
    v_session public.cash_register_sessions%ROWTYPE;
    v_updated public.cash_register_sessions%ROWTYPE;
    v_summary JSONB;
    v_expected NUMERIC(10, 2);
    v_actual NUMERIC(10, 2);
    v_diff NUMERIC(10, 2);
    v_close_note TEXT := NULLIF(trim(COALESCE(p_notes, '')), '');
    v_merged_notes TEXT;
BEGIN
    IF v_actor_id IS NULL OR NOT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa']) THEN
        RAISE EXCEPTION 'Permissão negada para operar o caixa.';
    END IF;

    IF p_closing_actual_amount IS NULL OR p_closing_actual_amount < 0 THEN
        RAISE EXCEPTION 'O valor contado na gaveta não pode ser negativo.';
    END IF;

    SELECT * INTO v_session
    FROM public.cash_register_sessions
    WHERE id = p_session_id
    FOR UPDATE;

    IF v_session.id IS NULL THEN
        RAISE EXCEPTION 'Sessão de caixa não encontrada.';
    END IF;

    IF upper(COALESCE(v_session.status, '')) <> 'OPEN' THEN
        RAISE EXCEPTION 'Esta sessão de caixa já se encontra fechada.';
    END IF;

    v_summary := public.get_cash_session_summary(p_session_id);
    v_expected := ROUND((v_summary->>'expectedCashInDrawer')::NUMERIC, 2);
    v_actual := ROUND(p_closing_actual_amount, 2);
    v_diff := ROUND(v_actual - v_expected, 2);

    IF v_close_note IS NOT NULL AND NULLIF(trim(COALESCE(v_session.notes, '')), '') IS NOT NULL THEN
        v_merged_notes := trim(v_session.notes) || E'\n[Fechamento] ' || v_close_note;
    ELSIF v_close_note IS NOT NULL THEN
        v_merged_notes := '[Fechamento] ' || v_close_note;
    ELSE
        v_merged_notes := v_session.notes;
    END IF;

    UPDATE public.cash_register_sessions
    SET
        status = 'CLOSED',
        closed_at = NOW(),
        closing_expected_amount = v_expected,
        closing_actual_amount = v_actual,
        difference = v_diff,
        notes = v_merged_notes,
        updated_at = NOW()
    WHERE id = p_session_id
    RETURNING * INTO v_updated;

    INSERT INTO public.audit_logs (
        employee_id,
        action,
        entity,
        entity_id,
        details
    ) VALUES (
        v_actor_id,
        'CASH_CLOSE',
        'cash_register_sessions',
        p_session_id::TEXT,
        jsonb_build_object(
            'expected_amount', v_expected,
            'actual_amount', v_actual,
            'difference', v_diff
        )
    );

    RETURN to_jsonb(v_updated);
END;
$$;

REVOKE ALL ON FUNCTION public.close_cash_session(UUID, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_cash_session(UUID, NUMERIC, TEXT) TO authenticated;
