-- ============================================================================
-- Onda 3 — RPCs Atômicas de Estoque, Receitas e Cancelamento de Lotes
-- ============================================================================

-- 1. record_inventory_movement
CREATE OR REPLACE FUNCTION public.record_inventory_movement(
    p_ingredient_id UUID,
    p_movement_type TEXT,
    p_quantity NUMERIC,
    p_unit TEXT DEFAULT NULL,
    p_reason TEXT DEFAULT NULL,
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_id UUID := public.current_employee_id();
    v_ing RECORD;
    v_raw_type TEXT := upper(trim(COALESCE(p_movement_type, '')));
    v_db_type VARCHAR(20);
    v_is_loss BOOLEAN := false;
    v_from_unit TEXT;
    v_base_qty NUMERIC(10, 3);
    v_total_cost NUMERIC(10, 2);
    v_reason TEXT := NULLIF(trim(COALESCE(p_reason, '')), '');
    v_notes TEXT := NULLIF(trim(COALESCE(p_notes, '')), '');
    v_movement public.inventory_movements%ROWTYPE;
BEGIN
    IF v_actor_id IS NULL OR NOT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção']) THEN
        RAISE EXCEPTION 'Permissão negada para movimentar estoque.';
    END IF;

    IF p_ingredient_id IS NULL THEN
        RAISE EXCEPTION 'Ingrediente inválido.';
    END IF;

    SELECT i.*, itp.density_g_ml
    INTO v_ing
    FROM public.ingredients i
    LEFT JOIN public.ingredient_technical_profiles itp ON itp.ingredient_id = i.id
    WHERE i.id = p_ingredient_id
    FOR UPDATE OF i;

    IF v_ing.id IS NULL THEN
        RAISE EXCEPTION 'Ingrediente não encontrado.';
    END IF;

    IF v_raw_type = 'IN' THEN
        v_db_type := 'IN';
    ELSIF v_raw_type = 'OUT' THEN
        v_db_type := 'OUT';
    ELSIF v_raw_type = 'LOSS' THEN
        v_db_type := 'OUT';
        v_is_loss := true;
    ELSIF v_raw_type IN ('ADJUST', 'ADJUSTMENT') THEN
        v_db_type := 'ADJUSTMENT';
    ELSE
        RAISE EXCEPTION 'Tipo de movimentação inválido: %', p_movement_type;
    END IF;

    IF p_quantity IS NULL THEN
        RAISE EXCEPTION 'Quantidade inválida.';
    END IF;

    IF v_db_type = 'ADJUSTMENT' THEN
        IF p_quantity < 0 THEN
            RAISE EXCEPTION 'O saldo ajustado não pode ser negativo.';
        END IF;
    ELSE
        IF p_quantity <= 0 THEN
            RAISE EXCEPTION 'A quantidade da movimentação deve ser maior que zero.';
        END IF;
    END IF;

    v_from_unit := COALESCE(NULLIF(trim(COALESCE(p_unit, '')), ''), v_ing.unit);
    v_base_qty := ROUND(
        public.convert_quantity_to_base_unit(
            p_quantity,
            v_from_unit,
            v_ing.unit,
            v_ing.density_g_ml
        ),
        3
    );

    v_total_cost := ROUND(COALESCE(v_ing.cost_per_unit, 0) * v_base_qty, 2);

    -- Inserção única: o trigger update_stock_on_movement atualiza ingredients.current_stock
    INSERT INTO public.inventory_movements (
        ingredient_id,
        movement_type,
        quantity,
        unit,
        cost_per_unit,
        total_cost,
        reason,
        notes,
        employee_id,
        movement_date
    ) VALUES (
        p_ingredient_id,
        v_db_type,
        v_base_qty,
        v_ing.unit,
        v_ing.cost_per_unit,
        v_total_cost,
        COALESCE(v_reason, CASE WHEN v_is_loss THEN 'Perda de insumo' ELSE NULL END),
        v_notes,
        v_actor_id,
        NOW()
    )
    RETURNING * INTO v_movement;

    IF v_is_loss THEN
        INSERT INTO public.stock_losses (
            ingredient_id,
            employee_id,
            loss_type,
            quantity,
            unit,
            estimated_cost,
            reason
        ) VALUES (
            p_ingredient_id,
            v_actor_id,
            'OTHER',
            v_base_qty,
            v_ing.unit,
            v_total_cost,
            COALESCE(v_reason, 'Perda de insumo registrada no estoque')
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
        'INVENTORY_MOVEMENT',
        'inventory_movements',
        v_movement.id::TEXT,
        jsonb_build_object(
            'ingredient_id', p_ingredient_id,
            'ingredient_name', v_ing.name,
            'requested_type', v_raw_type,
            'movement_type', v_db_type,
            'quantity', v_base_qty,
            'unit', v_ing.unit,
            'reason', v_reason
        )
    );

    RETURN to_jsonb(v_movement);
END;
$$;

REVOKE ALL ON FUNCTION public.record_inventory_movement(UUID, TEXT, NUMERIC, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_inventory_movement(UUID, TEXT, NUMERIC, TEXT, TEXT, TEXT) TO authenticated;

-- 2. replace_recipe_items
CREATE OR REPLACE FUNCTION public.replace_recipe_items(
    p_recipe_id UUID,
    p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_id UUID := public.current_employee_id();
    v_recipe public.recipes%ROWTYPE;
    v_idx INTEGER := 0;
    v_item JSONB;
    v_ingredient_id UUID;
    v_qty NUMERIC;
    v_unit TEXT;
    v_is_closing BOOLEAN;
    v_items_json JSONB;
BEGIN
    IF v_actor_id IS NULL OR NOT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção']) THEN
        RAISE EXCEPTION 'Permissão negada para alterar itens de receita.';
    END IF;

    IF p_recipe_id IS NULL THEN
        RAISE EXCEPTION 'Receita inválida.';
    END IF;

    SELECT * INTO v_recipe
    FROM public.recipes
    WHERE id = p_recipe_id
    FOR UPDATE;

    IF v_recipe.id IS NULL THEN
        RAISE EXCEPTION 'Receita não encontrada.';
    END IF;

    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'A receita deve conter ao menos um item.';
    END IF;

    DELETE FROM public.recipe_items WHERE recipe_id = p_recipe_id;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_ingredient_id := (v_item->>'ingredient_id')::UUID;
        v_qty := (v_item->>'quantity')::NUMERIC;
        v_unit := NULLIF(trim(COALESCE(v_item->>'unit', '')), '');
        v_is_closing := COALESCE((v_item->>'is_closing_ingredient')::BOOLEAN, false);

        IF v_ingredient_id IS NULL THEN
            RAISE EXCEPTION 'Ingrediente inválido no item %.', v_idx + 1;
        END IF;
        IF v_qty IS NULL OR v_qty <= 0 THEN
            RAISE EXCEPTION 'Quantidade do item % deve ser maior que zero.', v_idx + 1;
        END IF;
        IF v_unit IS NULL THEN
            RAISE EXCEPTION 'Unidade obrigatória no item %.', v_idx + 1;
        END IF;

        INSERT INTO public.recipe_items (
            recipe_id,
            ingredient_id,
            quantity,
            unit,
            is_closing_ingredient,
            display_order
        ) VALUES (
            p_recipe_id,
            v_ingredient_id,
            v_qty,
            v_unit,
            v_is_closing,
            v_idx
        );

        v_idx := v_idx + 1;
    END LOOP;

    UPDATE public.recipes
    SET
        total_cost = (
            SELECT COALESCE(SUM(cost), 0)
            FROM public.recipe_items
            WHERE recipe_id = p_recipe_id
        ),
        updated_at = NOW()
    WHERE id = p_recipe_id;

    INSERT INTO public.audit_logs (
        employee_id,
        action,
        entity,
        entity_id,
        details
    ) VALUES (
        v_actor_id,
        'RECIPE_ITEMS_UPDATED',
        'recipes',
        p_recipe_id::TEXT,
        jsonb_build_object(
            'recipe_id', p_recipe_id,
            'items_count', v_idx
        )
    );

    SELECT COALESCE(jsonb_agg(to_jsonb(ri) ORDER BY ri.display_order), '[]'::jsonb)
    INTO v_items_json
    FROM public.recipe_items ri
    WHERE ri.recipe_id = p_recipe_id;

    RETURN v_items_json;
END;
$$;

REVOKE ALL ON FUNCTION public.replace_recipe_items(UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.replace_recipe_items(UUID, JSONB) TO authenticated;

-- 3. cancel_production_batch
CREATE OR REPLACE FUNCTION public.cancel_production_batch(
    p_batch_id UUID,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_id UUID := public.current_employee_id();
    v_batch public.production_batches%ROWTYPE;
    v_updated public.production_batches%ROWTYPE;
    v_reason TEXT := NULLIF(trim(COALESCE(p_reason, '')), '');
    v_merged_notes TEXT;
BEGIN
    IF v_actor_id IS NULL OR NOT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção']) THEN
        RAISE EXCEPTION 'Permissão negada para cancelar lote de produção.';
    END IF;

    IF p_batch_id IS NULL THEN
        RAISE EXCEPTION 'Lote inválido.';
    END IF;

    SELECT * INTO v_batch
    FROM public.production_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF v_batch.id IS NULL THEN
        RAISE EXCEPTION 'Lote de produção não encontrado.';
    END IF;

    IF v_batch.status NOT IN ('PLANNED', 'IN_PROGRESS') THEN
        RAISE EXCEPTION 'Lote % não pode ser cancelado pois está com status %.', v_batch.batch_code, v_batch.status;
    END IF;

    IF v_reason IS NOT NULL AND NULLIF(trim(COALESCE(v_batch.notes, '')), '') IS NOT NULL THEN
        v_merged_notes := trim(v_batch.notes) || E'\n[Cancelado] ' || v_reason;
    ELSIF v_reason IS NOT NULL THEN
        v_merged_notes := '[Cancelado] ' || v_reason;
    ELSIF NULLIF(trim(COALESCE(v_batch.notes, '')), '') IS NOT NULL THEN
        v_merged_notes := trim(v_batch.notes) || E'\n[Cancelado pelo operador]';
    ELSE
        v_merged_notes := '[Cancelado pelo operador]';
    END IF;

    UPDATE public.production_batches
    SET
        status = 'CANCELLED',
        notes = v_merged_notes,
        updated_at = NOW()
    WHERE id = p_batch_id
    RETURNING * INTO v_updated;

    INSERT INTO public.audit_logs (
        employee_id,
        action,
        entity,
        entity_id,
        details
    ) VALUES (
        v_actor_id,
        'PRODUCTION_CANCEL',
        'production_batches',
        p_batch_id::TEXT,
        jsonb_build_object(
            'batch_code', v_batch.batch_code,
            'previous_status', v_batch.status,
            'reason', v_reason
        )
    );

    RETURN to_jsonb(v_updated);
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_production_batch(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_production_batch(UUID, TEXT) TO authenticated;
