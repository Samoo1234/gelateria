-- ============================================================
-- ONDA 1 - MIGRATION 3: RPCs, Triggers, Constraints, Views e Índices de FK
-- ============================================================

-- 1. Ajustar tipo de recipes.yield (dropar e recriar v_recipes_detailed depois)
DROP VIEW IF EXISTS public.v_recipes_detailed CASCADE;

ALTER TABLE public.recipes
    ALTER COLUMN yield TYPE NUMERIC(10, 3) USING yield::NUMERIC(10, 3);

CREATE VIEW public.v_recipes_detailed WITH (security_invoker = true) AS
SELECT
    r.id AS recipe_id,
    p.id AS product_id,
    p.name AS product_name,
    r.yield,
    r.prep_time,
    r.total_cost,
    COALESCE(
        json_agg(
            json_build_object(
                'ingredient_id', i.id,
                'ingredient_name', i.name,
                'quantity', ri.quantity,
                'unit', ri.unit,
                'cost', ri.cost
            ) ORDER BY ri.display_order
        ) FILTER (WHERE i.id IS NOT NULL),
        '[]'::json
    ) AS ingredients
FROM public.recipes r
JOIN public.products p ON r.product_id = p.id
LEFT JOIN public.recipe_items ri ON ri.recipe_id = r.id
LEFT JOIN public.ingredients i ON ri.ingredient_id = i.id
WHERE r.is_active = true
GROUP BY r.id, p.id, p.name, r.yield, r.prep_time, r.total_cost;

-- 2. Constraints, colunas auxiliares e índices únicos parciais
ALTER TABLE public.recipes
    DROP CONSTRAINT IF EXISTS recipes_product_id_key;

CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_recipe_per_product_type
    ON public.recipes (product_id, recipe_type)
    WHERE product_id IS NOT NULL AND is_active = true;

ALTER TABLE public.cash_movements
    ADD COLUMN IF NOT EXISTS is_opening_float BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS uniq_open_cash_session_per_terminal
    ON public.cash_register_sessions (terminal_id)
    WHERE status = 'OPEN';

ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_price_non_negative;
ALTER TABLE public.products ADD CONSTRAINT products_price_non_negative CHECK (price >= 0);

ALTER TABLE public.ingredients DROP CONSTRAINT IF EXISTS ingredients_cost_non_negative;
ALTER TABLE public.ingredients ADD CONSTRAINT ingredients_cost_non_negative CHECK (cost_per_unit >= 0);

ALTER TABLE public.tubs DROP CONSTRAINT IF EXISTS tubs_capacity_and_weight_valid;
ALTER TABLE public.tubs ADD CONSTRAINT tubs_capacity_and_weight_valid CHECK (capacity_kg > 0 AND current_weight_kg >= 0);

-- 3. Sequence e trigger seguro para número de pedido
CREATE SEQUENCE IF NOT EXISTS public.order_number_seq START 1;

DO $$
DECLARE
    v_max_seq BIGINT := 0;
BEGIN
    SELECT COALESCE(MAX(NULLIF(regexp_replace(order_number, '.*-', ''), '')::BIGINT), 0)
    INTO v_max_seq
    FROM public.orders
    WHERE order_number ~ '-[0-9]+$';

    PERFORM setval('public.order_number_seq', GREATEST(v_max_seq, 1), v_max_seq > 0);
END $$;

CREATE OR REPLACE FUNCTION public.generate_order_number()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_today_str VARCHAR(8);
BEGIN
    IF NEW.order_number IS NULL OR trim(NEW.order_number) = '' THEN
        v_today_str := TO_CHAR(NOW() AT TIME ZONE 'America/Sao_Paulo', 'YYYYMMDD');
        NEW.order_number := 'ORD-' || v_today_str || '-' || LPAD(NEXTVAL('public.order_number_seq')::TEXT, 5, '0');
    END IF;
    RETURN NEW;
END;
$$;

-- 4. Conversão canônica de unidades e correção dos triggers de custo e estoque
CREATE OR REPLACE FUNCTION public.convert_quantity_to_base_unit(
    p_qty NUMERIC,
    p_from_unit TEXT,
    p_to_unit TEXT,
    p_density NUMERIC DEFAULT NULL
)
RETURNS NUMERIC
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
    v_from TEXT := lower(trim(COALESCE(p_from_unit, '')));
    v_to TEXT := lower(trim(COALESCE(p_to_unit, '')));
    v_grams NUMERIC;
    v_ml NUMERIC;
BEGIN
    IF p_qty IS NULL THEN
        RETURN NULL;
    END IF;

    IF v_from = v_to THEN
        RETURN p_qty;
    END IF;

    IF v_from IN ('kg', 'g') AND v_to IN ('kg', 'g') THEN
        v_grams := CASE WHEN v_from = 'kg' THEN p_qty * 1000.0 ELSE p_qty END;
        RETURN CASE WHEN v_to = 'kg' THEN v_grams / 1000.0 ELSE v_grams END;
    END IF;

    IF v_from IN ('l', 'ml') AND v_to IN ('l', 'ml') THEN
        v_ml := CASE WHEN v_from = 'l' THEN p_qty * 1000.0 ELSE p_qty END;
        RETURN CASE WHEN v_to = 'l' THEN v_ml / 1000.0 ELSE v_ml END;
    END IF;

    IF v_from IN ('l', 'ml') AND v_to IN ('kg', 'g') THEN
        IF p_density IS NULL OR p_density <= 0 THEN
            RAISE EXCEPTION 'Densidade obrigatória (> 0) para converter % para %.', p_from_unit, p_to_unit;
        END IF;
        v_ml := CASE WHEN v_from = 'l' THEN p_qty * 1000.0 ELSE p_qty END;
        v_grams := v_ml * p_density;
        RETURN CASE WHEN v_to = 'kg' THEN v_grams / 1000.0 ELSE v_grams END;
    END IF;

    IF v_from IN ('kg', 'g') AND v_to IN ('l', 'ml') THEN
        IF p_density IS NULL OR p_density <= 0 THEN
            RAISE EXCEPTION 'Densidade obrigatória (> 0) para converter % para %.', p_from_unit, p_to_unit;
        END IF;
        v_grams := CASE WHEN v_from = 'kg' THEN p_qty * 1000.0 ELSE p_qty END;
        v_ml := v_grams / p_density;
        RETURN CASE WHEN v_to = 'l' THEN v_ml / 1000.0 ELSE v_ml END;
    END IF;

    RAISE EXCEPTION 'Conversão de unidade incompatível: % -> %.', p_from_unit, p_to_unit;
END;
$$;

CREATE OR REPLACE FUNCTION public.calculate_recipe_item_cost()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_ing_cost NUMERIC(10, 2);
    v_ing_unit TEXT;
    v_density NUMERIC;
    v_converted_qty NUMERIC;
BEGIN
    SELECT i.cost_per_unit, i.unit, itp.density_g_ml
    INTO v_ing_cost, v_ing_unit, v_density
    FROM public.ingredients i
    LEFT JOIN public.ingredient_technical_profiles itp ON itp.ingredient_id = i.id
    WHERE i.id = NEW.ingredient_id;

    IF v_ing_unit IS NULL THEN
        NEW.cost := 0;
        RETURN NEW;
    END IF;

    IF lower(NEW.unit) = lower(v_ing_unit) THEN
        v_converted_qty := NEW.quantity;
    ELSIF lower(NEW.unit) IN ('kg', 'g') AND lower(v_ing_unit) IN ('kg', 'g') THEN
        v_converted_qty := public.convert_quantity_to_base_unit(NEW.quantity, NEW.unit, v_ing_unit, NULL);
    ELSIF lower(NEW.unit) IN ('l', 'ml') AND lower(v_ing_unit) IN ('l', 'ml') THEN
        v_converted_qty := public.convert_quantity_to_base_unit(NEW.quantity, NEW.unit, v_ing_unit, NULL);
    ELSIF (lower(NEW.unit) IN ('l', 'ml') AND lower(v_ing_unit) IN ('kg', 'g'))
       OR (lower(NEW.unit) IN ('kg', 'g') AND lower(v_ing_unit) IN ('l', 'ml')) THEN
        v_converted_qty := public.convert_quantity_to_base_unit(NEW.quantity, NEW.unit, v_ing_unit, COALESCE(NULLIF(v_density, 0), 1.0));
    ELSE
        v_converted_qty := NEW.quantity;
    END IF;

    NEW.cost := ROUND(COALESCE(v_ing_cost, 0) * v_converted_qty, 2);
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_ingredient_stock()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
    IF NEW.movement_type = 'IN' THEN
        UPDATE public.ingredients
        SET current_stock = current_stock + NEW.quantity,
            last_updated = NOW(),
            updated_at = NOW()
        WHERE id = NEW.ingredient_id;
    ELSIF NEW.movement_type = 'OUT' THEN
        UPDATE public.ingredients
        SET current_stock = GREATEST(0.0, current_stock - NEW.quantity),
            last_updated = NOW(),
            updated_at = NOW()
        WHERE id = NEW.ingredient_id;
    ELSIF NEW.movement_type = 'ADJUSTMENT' THEN
        UPDATE public.ingredients
        SET current_stock = GREATEST(0.0, NEW.quantity),
            last_updated = NOW(),
            updated_at = NOW()
        WHERE id = NEW.ingredient_id;
    END IF;

    RETURN NEW;
END;
$$;

-- 5. RPC complete_production_batch (sem baixa dupla, com conversão de unidade, FOR UPDATE, search_path e cubas atômicas)
DROP FUNCTION IF EXISTS public.complete_production_batch(UUID, NUMERIC, NUMERIC, UUID, TEXT);
DROP FUNCTION IF EXISTS public.complete_production_batch(UUID, NUMERIC, NUMERIC, UUID, TEXT, INTEGER);

CREATE OR REPLACE FUNCTION public.complete_production_batch(
    p_batch_id UUID,
    p_produced_quantity NUMERIC,
    p_loss_quantity NUMERIC DEFAULT 0,
    p_employee_id UUID DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_tubs_count INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_id UUID := public.current_employee_id();
    v_batch RECORD;
    v_recipe RECORD;
    v_item RECORD;
    v_ratio NUMERIC;
    v_yield NUMERIC;
    v_consumed_base_qty NUMERIC(10, 3);
    v_item_cost NUMERIC(10, 2);
    v_total_actual_cost NUMERIC(10, 2) := 0;
    v_product_id UUID;
    v_tubs_created INTEGER := 0;
    v_weight_per_tub NUMERIC(10, 3);
    v_idx INTEGER;
    v_tub_code TEXT;
BEGIN
    IF v_actor_id IS NULL OR NOT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção']) THEN
        RAISE EXCEPTION 'Permissão negada para concluir lote de produção.';
    END IF;

    IF p_produced_quantity IS NULL OR p_produced_quantity <= 0 THEN
        RAISE EXCEPTION 'A quantidade produzida deve ser maior que zero.';
    END IF;

    IF COALESCE(p_loss_quantity, 0) < 0 THEN
        RAISE EXCEPTION 'A quantidade de perda não pode ser negativa.';
    END IF;

    IF COALESCE(p_tubs_count, 0) < 0 THEN
        RAISE EXCEPTION 'A quantidade de cubas não pode ser negativa.';
    END IF;

    SELECT * INTO v_batch
    FROM public.production_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF v_batch.id IS NULL THEN
        RAISE EXCEPTION 'Lote % não encontrado.', p_batch_id;
    END IF;

    IF v_batch.status NOT IN ('PLANNED', 'IN_PROGRESS') THEN
        RAISE EXCEPTION 'Lote % não pode ser concluído pois está com status %.', v_batch.batch_code, v_batch.status;
    END IF;

    SELECT * INTO v_recipe FROM public.recipes WHERE id = v_batch.recipe_id;
    IF v_recipe.id IS NULL THEN
        RAISE EXCEPTION 'Receita vinculada ao lote não encontrada.';
    END IF;

    v_yield := GREATEST(COALESCE(v_recipe.yield::NUMERIC, 1.0), 0.001);
    v_ratio := (p_produced_quantity + COALESCE(p_loss_quantity, 0)) / v_yield;

    -- Baixa única via inventory_movements (o trigger update_stock_on_movement atualiza ingredients.current_stock)
    FOR v_item IN
        SELECT
            ri.ingredient_id,
            ri.quantity,
            ri.unit AS item_unit,
            ing.unit AS base_unit,
            ing.cost_per_unit,
            itp.density_g_ml,
            COALESCE(itp.is_mix_ingredient, true) AS is_mix
        FROM public.recipe_items ri
        JOIN public.ingredients ing ON ing.id = ri.ingredient_id
        LEFT JOIN public.ingredient_technical_profiles itp ON itp.ingredient_id = ri.ingredient_id
        WHERE ri.recipe_id = v_recipe.id
    LOOP
        v_consumed_base_qty := ROUND(
            public.convert_quantity_to_base_unit(
                v_item.quantity * v_ratio,
                v_item.item_unit,
                v_item.base_unit,
                v_item.density_g_ml
            ),
            3
        );
        v_item_cost := ROUND(v_consumed_base_qty * COALESCE(v_item.cost_per_unit, 0), 2);
        v_total_actual_cost := v_total_actual_cost + v_item_cost;

        INSERT INTO public.inventory_movements (
            ingredient_id,
            movement_type,
            quantity,
            unit,
            cost_per_unit,
            total_cost,
            reason,
            employee_id,
            notes
        ) VALUES (
            v_item.ingredient_id,
            'OUT',
            v_consumed_base_qty,
            v_item.base_unit,
            v_item.cost_per_unit,
            v_item_cost,
            'PRODUCTION',
            v_actor_id,
            'Consumo no lote ' || v_batch.batch_code
        );
    END LOOP;

    v_product_id := COALESCE(v_batch.product_id, v_recipe.product_id);

    IF COALESCE(p_loss_quantity, 0) > 0 THEN
        INSERT INTO public.stock_losses (
            product_id,
            batch_id,
            employee_id,
            loss_type,
            quantity,
            unit,
            reason
        ) VALUES (
            v_product_id,
            p_batch_id,
            v_actor_id,
            'PRODUCTION_ERROR',
            p_loss_quantity,
            'kg',
            COALESCE(NULLIF(trim(COALESCE(p_notes, '')), ''), 'Perda registrada na conclusão do lote')
        );
    END IF;

    -- Geração atômica de cubas se solicitada e se houver produto vinculado
    IF COALESCE(p_tubs_count, 0) > 0 THEN
        IF v_product_id IS NULL THEN
            RAISE EXCEPTION 'Não é possível gerar cubas para lote sem produto de venda vinculado.';
        END IF;

        v_weight_per_tub := ROUND(p_produced_quantity / p_tubs_count, 3);
        IF v_weight_per_tub <= 0 THEN
            RAISE EXCEPTION 'Peso calculado por cuba inválido (%).', v_weight_per_tub;
        END IF;

        FOR v_idx IN 1..p_tubs_count LOOP
            v_tub_code := 'CUBA-' || v_batch.batch_code || '-' || LPAD(v_idx::TEXT, 2, '0');
            INSERT INTO public.tubs (
                code,
                flavor_product_id,
                batch_id,
                capacity_kg,
                current_weight_kg,
                status
            ) VALUES (
                v_tub_code,
                v_product_id,
                p_batch_id,
                v_weight_per_tub,
                v_weight_per_tub,
                'AVAILABLE'
            );
            v_tubs_created := v_tubs_created + 1;
        END LOOP;
    END IF;

    UPDATE public.production_batches
    SET
        product_id = v_product_id,
        status = 'COMPLETED',
        produced_quantity = p_produced_quantity,
        loss_quantity = COALESCE(p_loss_quantity, 0),
        actual_cost = v_total_actual_cost,
        completed_at = NOW(),
        notes = COALESCE(NULLIF(trim(COALESCE(p_notes, '')), ''), notes),
        updated_at = NOW()
    WHERE id = p_batch_id;

    INSERT INTO public.audit_logs (
        employee_id,
        action,
        entity,
        entity_id,
        details
    ) VALUES (
        v_actor_id,
        'PRODUCTION_COMPLETE',
        'production_batches',
        p_batch_id::TEXT,
        jsonb_build_object(
            'batch_code', v_batch.batch_code,
            'produced_quantity', p_produced_quantity,
            'loss_quantity', COALESCE(p_loss_quantity, 0),
            'actual_cost', v_total_actual_cost,
            'tubs_created', v_tubs_created
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'batch_id', p_batch_id,
        'batch_code', v_batch.batch_code,
        'produced_quantity', p_produced_quantity,
        'loss_quantity', COALESCE(p_loss_quantity, 0),
        'actual_cost', v_total_actual_cost,
        'tubs_created', v_tubs_created,
        'status', 'COMPLETED'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.complete_production_batch(UUID, NUMERIC, NUMERIC, UUID, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_production_batch(UUID, NUMERIC, NUMERIC, UUID, TEXT, INTEGER) TO authenticated;

-- 6. RPC reconcile_tub (MAIÚSCULAS compatíveis com tubs_status_check + RBAC + FOR UPDATE)
CREATE OR REPLACE FUNCTION public.reconcile_tub(
    p_tub_id UUID,
    p_physical_weight_kg NUMERIC,
    p_employee_id UUID DEFAULT NULL,
    p_terminal_id UUID DEFAULT NULL,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_id UUID := public.current_employee_id();
    v_terminal_id UUID := CASE
        WHEN p_terminal_id = '00000000-0000-0000-0000-000000000000'::UUID THEN NULL
        ELSE p_terminal_id
    END;
    v_tub RECORD;
    v_diff NUMERIC(10, 3);
    v_new_status VARCHAR(30);
BEGIN
    IF v_actor_id IS NULL OR NOT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção', 'Caixa']) THEN
        RAISE EXCEPTION 'Permissão negada para reconciliar cubas.';
    END IF;

    IF p_physical_weight_kg IS NULL OR p_physical_weight_kg < 0 THEN
        RAISE EXCEPTION 'O peso físico aferido não pode ser negativo.';
    END IF;

    SELECT * INTO v_tub FROM public.tubs WHERE id = p_tub_id FOR UPDATE;
    IF v_tub.id IS NULL THEN
        RAISE EXCEPTION 'Cuba % não encontrada.', p_tub_id;
    END IF;

    v_diff := ROUND(p_physical_weight_kg - COALESCE(v_tub.current_weight_kg, 0), 3);
    v_new_status := CASE
        WHEN p_physical_weight_kg <= 0.050 THEN 'EMPTY'
        WHEN p_physical_weight_kg <= COALESCE(v_tub.capacity_kg, 5.0) * 0.20 THEN 'LOW'
        ELSE 'IN_USE'
    END;

    INSERT INTO public.tub_reconciliations (
        tub_id,
        employee_id,
        terminal_id,
        estimated_weight_kg,
        physical_weight_kg,
        difference_kg,
        reason
    ) VALUES (
        p_tub_id,
        v_actor_id,
        v_terminal_id,
        COALESCE(v_tub.current_weight_kg, 0),
        p_physical_weight_kg,
        v_diff,
        p_reason
    );

    IF v_diff < 0 THEN
        INSERT INTO public.stock_losses (
            product_id,
            tub_id,
            batch_id,
            employee_id,
            terminal_id,
            loss_type,
            quantity,
            unit,
            reason
        ) VALUES (
            v_tub.flavor_product_id,
            p_tub_id,
            v_tub.batch_id,
            v_actor_id,
            v_terminal_id,
            'INVENTORY_DIFFERENCE',
            ABS(v_diff),
            'kg',
            COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), 'Diferença identificada na reconciliação de cuba')
        );
    END IF;

    UPDATE public.tubs
    SET
        current_weight_kg = p_physical_weight_kg,
        status = v_new_status,
        updated_at = NOW()
    WHERE id = p_tub_id;

    INSERT INTO public.audit_logs (
        employee_id,
        action,
        entity,
        entity_id,
        details
    ) VALUES (
        v_actor_id,
        'TUB_RECONCILIATION',
        'tubs',
        p_tub_id::TEXT,
        jsonb_build_object(
            'tub_code', v_tub.code,
            'estimated_kg', COALESCE(v_tub.current_weight_kg, 0),
            'physical_kg', p_physical_weight_kg,
            'difference_kg', v_diff,
            'new_status', v_new_status,
            'reason', p_reason
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'tub_id', p_tub_id,
        'estimated_weight_kg', COALESCE(v_tub.current_weight_kg, 0),
        'physical_weight_kg', p_physical_weight_kg,
        'difference_kg', v_diff,
        'status', v_new_status
    );
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_tub(UUID, NUMERIC, UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reconcile_tub(UUID, NUMERIC, UUID, UUID, TEXT) TO authenticated;

-- 7. RPC finalize_sale (sessão aberta obrigatória, pagamento obrigatório, desconto validado, tara do banco e cubas em MAIÚSCULAS)
CREATE OR REPLACE FUNCTION public.finalize_sale(p_sale_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_id UUID := public.current_employee_id();
    v_order_id UUID;
    v_order_number VARCHAR(50);
    v_idempotency_key VARCHAR(100) := NULL;
    v_customer_id UUID := NULL;
    v_terminal_id UUID := NULL;
    v_session_id UUID := NULL;
    v_session_status VARCHAR(20);
    v_notes TEXT := NULL;
    v_discount NUMERIC(10, 2) := 0.00;
    v_calculated_subtotal NUMERIC(10, 2) := 0.00;
    v_calculated_total NUMERIC(10, 2) := 0.00;

    v_existing_id UUID;
    v_existing_order_number VARCHAR(50);
    v_existing_subtotal NUMERIC(10, 2);
    v_existing_discount NUMERIC(10, 2);
    v_existing_total NUMERIC(10, 2);

    v_item JSONB;
    v_item_product_id UUID;
    v_item_container_id UUID;
    v_item_sale_type VARCHAR(20);
    v_item_qty INTEGER;
    v_item_gross_weight NUMERIC(10, 3);
    v_item_tare_weight NUMERIC(10, 3);
    v_item_net_weight NUMERIC(10, 3);
    v_official_unit_price NUMERIC(10, 2);
    v_item_subtotal NUMERIC(10, 2);
    v_item_options JSONB;

    v_scoop_count INTEGER;
    v_scoop_base_price NUMERIC(10, 2);
    v_container_surcharge NUMERIC(10, 2);
    v_container_tare NUMERIC(10, 3);
    v_premium_surcharge NUMERIC(10, 2);
    v_flavor_elem JSONB;
    v_flavor_str TEXT;
    v_single_flavor_surcharge NUMERIC(10, 2);
    v_flavor_is_premium BOOLEAN;
    v_flavor_prod_id UUID;
    v_target_tub_id UUID;

    v_payment JSONB;
    v_payment_method VARCHAR(50);
    v_first_payment_method VARCHAR(50) := NULL;
    v_payment_count INTEGER := 0;
    v_payment_amount NUMERIC(10, 2);
    v_payment_change NUMERIC(10, 2);
    v_total_paid NUMERIC(10, 2) := 0.00;

    v_points_earned INTEGER := 0;
BEGIN
    IF v_actor_id IS NULL OR NOT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa']) THEN
        RAISE EXCEPTION 'Permissão negada para finalizar venda.';
    END IF;

    IF NULLIF(trim(COALESCE(p_sale_payload->>'idempotency_key', '')), '') IS NOT NULL THEN
        v_idempotency_key := trim(p_sale_payload->>'idempotency_key');
        SELECT id, order_number, subtotal, discount, total
        INTO v_existing_id, v_existing_order_number, v_existing_subtotal, v_existing_discount, v_existing_total
        FROM public.orders
        WHERE idempotency_key = v_idempotency_key
        LIMIT 1;

        IF v_existing_id IS NOT NULL THEN
            RETURN jsonb_build_object(
                'success', true,
                'order_id', v_existing_id,
                'order_number', v_existing_order_number,
                'subtotal', v_existing_subtotal,
                'discount', v_existing_discount,
                'total', v_existing_total,
                'is_replay', true,
                'message', 'Venda recuperada por chave de idempotência.'
            );
        END IF;
    END IF;

    IF NULLIF(trim(COALESCE(p_sale_payload->>'customer_id', '')), '') IS NOT NULL THEN
        v_customer_id := (p_sale_payload->>'customer_id')::UUID;
    END IF;

    IF NULLIF(trim(COALESCE(p_sale_payload->>'terminal_id', '')), '') IS NOT NULL THEN
        v_terminal_id := (p_sale_payload->>'terminal_id')::UUID;
    END IF;

    IF NULLIF(trim(COALESCE(p_sale_payload->>'session_id', '')), '') IS NOT NULL THEN
        v_session_id := (p_sale_payload->>'session_id')::UUID;
    END IF;

    IF v_session_id IS NULL THEN
        RAISE EXCEPTION 'É obrigatório possuir um caixa aberto para finalizar vendas.';
    END IF;

    SELECT status INTO v_session_status
    FROM public.cash_register_sessions
    WHERE id = v_session_id;

    IF v_session_status IS NULL OR upper(v_session_status) <> 'OPEN' THEN
        RAISE EXCEPTION 'A sessão de caixa informada não está aberta.';
    END IF;

    v_notes := p_sale_payload->>'notes';
    v_discount := COALESCE((p_sale_payload->>'discount')::NUMERIC, 0.00);
    IF v_discount < 0 THEN
        RAISE EXCEPTION 'O desconto não pode ser negativo.';
    END IF;

    IF p_sale_payload->'items' IS NULL OR jsonb_array_length(p_sale_payload->'items') = 0 THEN
        RAISE EXCEPTION 'O pedido não pode ser finalizado sem itens.';
    END IF;

    INSERT INTO public.orders (
        customer_id,
        employee_id,
        terminal_id,
        session_id,
        status,
        subtotal,
        discount,
        total,
        notes,
        idempotency_key
    ) VALUES (
        v_customer_id,
        v_actor_id,
        v_terminal_id,
        v_session_id,
        'Delivered',
        0.00,
        v_discount,
        0.00,
        v_notes,
        v_idempotency_key
    ) RETURNING id, order_number INTO v_order_id, v_order_number;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_sale_payload->'items')
    LOOP
        v_item_product_id := (v_item->>'product_id')::UUID;
        v_item_qty := COALESCE((v_item->>'quantity')::INTEGER, 1);
        IF v_item_qty <= 0 THEN
            RAISE EXCEPTION 'A quantidade do item deve ser maior que zero.';
        END IF;

        v_item_options := COALESCE(v_item->'options', '{}'::jsonb);

        IF NULLIF(trim(COALESCE(v_item->>'container_id', '')), '') IS NOT NULL THEN
            v_item_container_id := (v_item->>'container_id')::UUID;
        ELSE
            v_item_container_id := NULL;
        END IF;

        SELECT price, sale_type INTO v_official_unit_price, v_item_sale_type
        FROM public.products
        WHERE id = v_item_product_id AND is_active = true;

        IF v_official_unit_price IS NULL THEN
            RAISE EXCEPTION 'Produto % não encontrado ou inativo.', v_item_product_id;
        END IF;

        v_container_surcharge := 0.00;
        v_container_tare := 0.000;
        IF v_item_container_id IS NOT NULL THEN
            SELECT COALESCE(price, 0.00), COALESCE(tare_weight, 0.000)
            INTO v_container_surcharge, v_container_tare
            FROM public.containers
            WHERE id = v_item_container_id AND is_active = true;
        END IF;

        IF v_item_sale_type = 'WEIGHT' THEN
            v_item_gross_weight := COALESCE((v_item->>'gross_weight')::NUMERIC, 0.000);
            IF v_item_gross_weight <= 0 THEN
                RAISE EXCEPTION 'Peso bruto inválido para item vendido por peso.';
            END IF;
            v_item_tare_weight := CASE
                WHEN v_item_container_id IS NOT NULL THEN v_container_tare
                ELSE GREATEST(COALESCE((v_item->>'tare_weight')::NUMERIC, 0.000), 0.000)
            END;
            v_item_net_weight := GREATEST(v_item_gross_weight - v_item_tare_weight, 0.000);
            IF v_item_net_weight <= 0 THEN
                RAISE EXCEPTION 'Peso líquido deve ser maior que zero após desconto da tara.';
            END IF;

            v_item_subtotal := ROUND((v_item_net_weight * v_official_unit_price) + (v_container_surcharge * v_item_qty), 2);

        ELSIF v_item_sale_type = 'SCOOP' THEN
            v_item_gross_weight := 0.000;
            v_item_tare_weight := 0.000;
            v_item_net_weight := 0.000;

            IF v_item_options->'flavors' IS NOT NULL AND jsonb_array_length(v_item_options->'flavors') > 0 THEN
                v_scoop_count := jsonb_array_length(v_item_options->'flavors');
            ELSE
                v_scoop_count := 1;
            END IF;

            v_scoop_base_price := NULL;
            SELECT base_price INTO v_scoop_base_price
            FROM public.pricing_rules
            WHERE sale_type = 'SCOOP'
              AND scoop_count = v_scoop_count
              AND is_active = true
              AND (container_id IS NULL OR container_id = v_item_container_id)
              AND (product_id IS NULL OR product_id = v_item_product_id)
            ORDER BY priority DESC, created_at DESC
            LIMIT 1;

            IF v_scoop_base_price IS NULL THEN
                v_scoop_base_price := ROUND(v_scoop_count * v_official_unit_price, 2);
            END IF;

            v_premium_surcharge := 0.00;
            IF v_item_options->'flavors' IS NOT NULL AND jsonb_array_length(v_item_options->'flavors') > 0 THEN
                FOR v_flavor_elem IN SELECT * FROM jsonb_array_elements(v_item_options->'flavors')
                LOOP
                    IF jsonb_typeof(v_flavor_elem) = 'object' THEN
                        v_flavor_str := COALESCE(v_flavor_elem->>'id', v_flavor_elem->>'name');
                    ELSE
                        v_flavor_str := trim(both '"' from v_flavor_elem::text);
                    END IF;

                    v_single_flavor_surcharge := 0.00;
                    v_flavor_is_premium := false;
                    v_flavor_prod_id := NULL;

                    SELECT id, COALESCE(is_premium, false), COALESCE(premium_surcharge, 0.00)
                    INTO v_flavor_prod_id, v_flavor_is_premium, v_single_flavor_surcharge
                    FROM public.products
                    WHERE (id::text = v_flavor_str OR name = v_flavor_str)
                      AND is_active = true
                    LIMIT 1;

                    IF v_flavor_is_premium AND v_single_flavor_surcharge > 0 THEN
                        v_premium_surcharge := v_premium_surcharge + v_single_flavor_surcharge;
                    END IF;

                    IF v_flavor_prod_id IS NOT NULL THEN
                        SELECT id INTO v_target_tub_id
                        FROM public.tubs
                        WHERE flavor_product_id = v_flavor_prod_id
                          AND status IN ('IN_USE', 'LOW')
                          AND current_weight_kg > 0
                        ORDER BY current_weight_kg ASC
                        LIMIT 1
                        FOR UPDATE;

                        IF v_target_tub_id IS NOT NULL THEN
                            UPDATE public.tubs
                            SET
                                current_weight_kg = GREATEST(0.000, current_weight_kg - (0.070 * v_item_qty)),
                                status = CASE
                                    WHEN (current_weight_kg - (0.070 * v_item_qty)) <= 0.050 THEN 'EMPTY'
                                    WHEN (current_weight_kg - (0.070 * v_item_qty)) <= COALESCE(capacity_kg, 5.0) * 0.20 THEN 'LOW'
                                    ELSE 'IN_USE'
                                END,
                                updated_at = NOW()
                            WHERE id = v_target_tub_id;
                        END IF;
                    END IF;
                END LOOP;
            END IF;

            v_item_subtotal := ROUND((v_scoop_base_price + v_container_surcharge + v_premium_surcharge) * v_item_qty, 2);

        ELSE
            v_item_gross_weight := 0.000;
            v_item_tare_weight := 0.000;
            v_item_net_weight := 0.000;
            v_item_subtotal := ROUND(v_item_qty * v_official_unit_price, 2);
        END IF;

        v_calculated_subtotal := v_calculated_subtotal + v_item_subtotal;

        INSERT INTO public.order_items (
            order_id,
            product_id,
            container_id,
            sale_type,
            quantity,
            gross_weight,
            tare_weight,
            net_weight,
            unit_price,
            subtotal,
            options
        ) VALUES (
            v_order_id,
            v_item_product_id,
            v_item_container_id,
            v_item_sale_type,
            v_item_qty,
            v_item_gross_weight,
            v_item_tare_weight,
            v_item_net_weight,
            v_official_unit_price,
            v_item_subtotal,
            v_item_options
        );
    END LOOP;

    IF v_discount > v_calculated_subtotal THEN
        RAISE EXCEPTION 'O desconto (R$ %) não pode ultrapassar o subtotal (R$ %).', v_discount, v_calculated_subtotal;
    END IF;

    v_calculated_total := ROUND(v_calculated_subtotal - v_discount, 2);

    IF v_calculated_total > 0 AND (p_sale_payload->'payments' IS NULL OR jsonb_array_length(p_sale_payload->'payments') = 0) THEN
        RAISE EXCEPTION 'Informe ao menos uma forma de pagamento para finalizar o pedido.';
    END IF;

    IF p_sale_payload->'payments' IS NOT NULL AND jsonb_array_length(p_sale_payload->'payments') > 0 THEN
        FOR v_payment IN SELECT * FROM jsonb_array_elements(p_sale_payload->'payments')
        LOOP
            v_payment_method := v_payment->>'payment_method';
            v_payment_amount := (v_payment->>'amount')::NUMERIC;
            v_payment_change := COALESCE((v_payment->>'change_amount')::NUMERIC, 0.00);

            IF v_payment_amount IS NULL OR v_payment_amount <= 0 THEN
                RAISE EXCEPTION 'Valor de pagamento inválido.';
            END IF;

            IF v_payment_change < 0 THEN
                RAISE EXCEPTION 'Troco não pode ser negativo.';
            END IF;

            INSERT INTO public.order_payments (
                order_id,
                payment_method,
                amount,
                change_amount
            ) VALUES (
                v_order_id,
                v_payment_method,
                v_payment_amount,
                v_payment_change
            );

            v_payment_count := v_payment_count + 1;
            IF v_first_payment_method IS NULL THEN
                v_first_payment_method := v_payment_method;
            END IF;

            v_total_paid := v_total_paid + v_payment_amount;
        END LOOP;

        IF v_total_paid < v_calculated_total THEN
            RAISE EXCEPTION 'Valor total pago (R$ %) é inferior ao total do pedido (R$ %).', v_total_paid, v_calculated_total;
        END IF;
    END IF;

    UPDATE public.orders
    SET
        subtotal = v_calculated_subtotal,
        total = v_calculated_total,
        payment_method = CASE
            WHEN v_payment_count > 1 THEN 'MISTO'
            ELSE v_first_payment_method
        END,
        updated_at = NOW()
    WHERE id = v_order_id;

    IF v_customer_id IS NOT NULL AND v_calculated_total > 0 THEN
        v_points_earned := FLOOR(v_calculated_total)::INTEGER;

        UPDATE public.customers
        SET
            total_orders = COALESCE(total_orders, 0) + 1,
            total_spent = COALESCE(total_spent, 0.00) + v_calculated_total,
            updated_at = NOW()
        WHERE id = v_customer_id;

        INSERT INTO public.loyalty_transactions (
            customer_id,
            order_id,
            type,
            points_amount,
            balance_after,
            description
        )
        SELECT
            v_customer_id,
            v_order_id,
            'EARN',
            v_points_earned,
            v_points_earned,
            'Pontos acumulados no pedido ' || v_order_number;
    END IF;

    INSERT INTO public.audit_logs (
        employee_id,
        action,
        entity,
        entity_id,
        details
    ) VALUES (
        v_actor_id,
        'FINALIZAR_VENDA',
        'orders',
        v_order_id::TEXT,
        jsonb_build_object(
            'order_number', v_order_number,
            'total', v_calculated_total,
            'subtotal', v_calculated_subtotal,
            'discount', v_discount,
            'items_count', jsonb_array_length(p_sale_payload->'items'),
            'total_paid', v_total_paid,
            'idempotency_key', v_idempotency_key
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'order_id', v_order_id,
        'order_number', v_order_number,
        'subtotal', v_calculated_subtotal,
        'discount', v_discount,
        'total', v_calculated_total,
        'total_paid', v_total_paid,
        'is_replay', false
    );
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_sale(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalize_sale(JSONB) TO authenticated;

-- 8. RPC cancel_sale (somente Admin/Gerente, motivo obrigatório, FOR UPDATE)
CREATE OR REPLACE FUNCTION public.cancel_sale(
    p_order_id UUID,
    p_cancelled_by UUID DEFAULT NULL,
    p_reason TEXT DEFAULT 'Cancelamento solicitado'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_id UUID := public.current_employee_id();
    v_clean_reason TEXT := trim(COALESCE(p_reason, ''));
    v_order RECORD;
    v_customer_id UUID;
    v_order_total NUMERIC(10, 2);
    v_order_number VARCHAR(50);
BEGIN
    IF v_actor_id IS NULL OR NOT public.has_any_role(ARRAY['Administrador', 'Gerente']) THEN
        RAISE EXCEPTION 'Apenas Gerentes ou Administradores podem cancelar vendas.';
    END IF;

    IF v_clean_reason = '' THEN
        RAISE EXCEPTION 'Informe o motivo do cancelamento.';
    END IF;

    SELECT * INTO v_order
    FROM public.orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF v_order.id IS NULL THEN
        RAISE EXCEPTION 'Pedido % não encontrado.', p_order_id;
    END IF;

    IF v_order.status = 'Cancelled' THEN
        RAISE EXCEPTION 'O pedido % já se encontra cancelado.', v_order.order_number;
    END IF;

    v_customer_id := v_order.customer_id;
    v_order_total := COALESCE(v_order.total, 0);
    v_order_number := v_order.order_number;

    UPDATE public.orders
    SET
        status = 'Cancelled',
        cancelled_at = NOW(),
        cancelled_by = v_actor_id,
        cancellation_reason = v_clean_reason,
        updated_at = NOW()
    WHERE id = p_order_id;

    IF v_customer_id IS NOT NULL AND v_order_total > 0 THEN
        DECLARE
            v_reversal_points INTEGER := FLOOR(v_order_total)::INTEGER;
        BEGIN
            UPDATE public.customers
            SET
                total_spent = GREATEST(0.00, COALESCE(total_spent, 0.00) - v_order_total),
                updated_at = NOW()
            WHERE id = v_customer_id;

            INSERT INTO public.loyalty_transactions (
                customer_id,
                order_id,
                type,
                points_amount,
                balance_after,
                description
            ) VALUES (
                v_customer_id,
                p_order_id,
                'REVERSAL',
                -v_reversal_points,
                0,
                'Estorno de fidelidade referente ao cancelamento do pedido ' || v_order_number
            );
        END;
    END IF;

    INSERT INTO public.audit_logs (
        employee_id,
        action,
        entity,
        entity_id,
        details
    ) VALUES (
        v_actor_id,
        'SALE_CANCEL',
        'orders',
        p_order_id::TEXT,
        jsonb_build_object(
            'order_number', v_order_number,
            'reason', v_clean_reason,
            'total', v_order_total
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'order_id', p_order_id,
        'order_number', v_order_number,
        'status', 'Cancelled',
        'message', 'Pedido cancelado e estornado com sucesso.'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_sale(UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_sale(UUID, UUID, TEXT) TO authenticated;

-- 9. Views atualizadas (security_invoker = true)
DROP VIEW IF EXISTS public.v_products_with_cost CASCADE;
CREATE VIEW public.v_products_with_cost WITH (security_invoker = true) AS
SELECT
    p.id,
    p.name,
    p.price,
    p.category_id,
    c.name AS category_name,
    p.image_url,
    p.sale_type,
    p.is_flavor,
    p.stock_trackable,
    p.is_premium,
    p.premium_surcharge,
    r.id AS recipe_id,
    r.total_cost,
    (p.price - COALESCE(r.total_cost, 0.00)) AS profit,
    CASE
        WHEN p.price > 0 THEN ((p.price - COALESCE(r.total_cost, 0.00)) / p.price) * 100
        ELSE 0
    END AS margin_percentage,
    p.is_active,
    p.created_at,
    p.updated_at
FROM public.products p
LEFT JOIN public.categories c ON p.category_id = c.id
LEFT JOIN public.recipes r ON r.product_id = p.id AND r.is_active = true;

DROP VIEW IF EXISTS public.v_low_stock_ingredients CASCADE;
CREATE VIEW public.v_low_stock_ingredients WITH (security_invoker = true) AS
SELECT
    i.id,
    i.name,
    ic.name AS category_name,
    i.current_stock,
    i.min_stock,
    i.unit,
    i.cost_per_unit,
    s.name AS supplier_name,
    s.phone AS supplier_phone,
    s.email AS supplier_email
FROM public.ingredients i
LEFT JOIN public.ingredient_categories ic ON i.category_id = ic.id
LEFT JOIN public.suppliers s ON i.supplier_id = s.id
WHERE i.current_stock <= i.min_stock AND i.is_active = true;

-- 10. Índices cobrindo todas as 27 Foreign Keys sem índice (Performance Advisor 0001)
CREATE INDEX IF NOT EXISTS idx_audit_logs_employee_id ON public.audit_logs(employee_id);
CREATE INDEX IF NOT EXISTS idx_cash_movements_employee_id ON public.cash_movements(employee_id);
CREATE INDEX IF NOT EXISTS idx_cash_movements_session_id ON public.cash_movements(session_id);
CREATE INDEX IF NOT EXISTS idx_cash_register_sessions_terminal_id ON public.cash_register_sessions(terminal_id);
CREATE INDEX IF NOT EXISTS idx_itp_validated_by ON public.ingredient_technical_profiles(validated_by);
CREATE INDEX IF NOT EXISTS idx_loyalty_transactions_order_id ON public.loyalty_transactions(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_container_id ON public.order_items(container_id);
CREATE INDEX IF NOT EXISTS idx_orders_cancelled_by ON public.orders(cancelled_by);
CREATE INDEX IF NOT EXISTS idx_orders_session_id ON public.orders(session_id);
CREATE INDEX IF NOT EXISTS idx_orders_terminal_id ON public.orders(terminal_id);
CREATE INDEX IF NOT EXISTS idx_pricing_rules_container_id ON public.pricing_rules(container_id);
CREATE INDEX IF NOT EXISTS idx_pricing_rules_product_id ON public.pricing_rules(product_id);
CREATE INDEX IF NOT EXISTS idx_production_batches_deviation_auth_by ON public.production_batches(deviation_authorized_by);
CREATE INDEX IF NOT EXISTS idx_production_batches_employee_id ON public.production_batches(employee_id);
CREATE INDEX IF NOT EXISTS idx_production_batches_product_id ON public.production_batches(product_id);
CREATE INDEX IF NOT EXISTS idx_production_batches_recipe_id ON public.production_batches(recipe_id);
CREATE INDEX IF NOT EXISTS idx_stock_losses_batch_id ON public.stock_losses(batch_id);
CREATE INDEX IF NOT EXISTS idx_stock_losses_employee_id ON public.stock_losses(employee_id);
CREATE INDEX IF NOT EXISTS idx_stock_losses_ingredient_id ON public.stock_losses(ingredient_id);
CREATE INDEX IF NOT EXISTS idx_stock_losses_product_id ON public.stock_losses(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_losses_terminal_id ON public.stock_losses(terminal_id);
CREATE INDEX IF NOT EXISTS idx_stock_losses_tub_id ON public.stock_losses(tub_id);
CREATE INDEX IF NOT EXISTS idx_tub_reconciliations_employee_id ON public.tub_reconciliations(employee_id);
CREATE INDEX IF NOT EXISTS idx_tub_reconciliations_terminal_id ON public.tub_reconciliations(terminal_id);
CREATE INDEX IF NOT EXISTS idx_tub_reconciliations_tub_id ON public.tub_reconciliations(tub_id);
CREATE INDEX IF NOT EXISTS idx_tubs_batch_id ON public.tubs(batch_id);
CREATE INDEX IF NOT EXISTS idx_tubs_flavor_product_id ON public.tubs(flavor_product_id);
