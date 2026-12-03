-- ============================================================
-- ONDA 1 - MIGRATION 2: Hardening Completo de RLS (Zero anon, Zero duplicidade)
-- ============================================================

-- 1. Remover todas as policies antigas do schema public
DO $$
DECLARE
    v_pol RECORD;
BEGIN
    FOR v_pol IN
        SELECT schemaname, tablename, policyname
        FROM pg_policies
        WHERE schemaname = 'public'
    LOOP
        EXECUTE format(
            'DROP POLICY IF EXISTS %I ON %I.%I;',
            v_pol.policyname,
            v_pol.schemaname,
            v_pol.tablename
        );
    END LOOP;
END $$;

-- 2. Garantir RLS habilitado em todas as tabelas do schema public
DO $$
DECLARE
    v_tbl RECORD;
BEGIN
    FOR v_tbl IN
        SELECT tablename
        FROM pg_tables
        WHERE schemaname = 'public'
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', v_tbl.tablename);
    END LOOP;
END $$;

-- 3. employees: leitura apenas para operadores autenticados ativos; escrita somente via RPC admin_upsert_employee
CREATE POLICY employees_select_auth
    ON public.employees
    FOR SELECT
    TO authenticated
    USING ((SELECT public.current_employee_id()) IS NOT NULL);

-- 4. Catálogo e configurações comerciais: leitura para todos autenticados; escrita Admin/Gerente
CREATE POLICY categories_select_auth ON public.categories FOR SELECT TO authenticated
    USING ((SELECT public.current_employee_id()) IS NOT NULL);
CREATE POLICY categories_insert_mgr ON public.categories FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));
CREATE POLICY categories_update_mgr ON public.categories FOR UPDATE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])))
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));
CREATE POLICY categories_delete_mgr ON public.categories FOR DELETE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));

CREATE POLICY products_select_auth ON public.products FOR SELECT TO authenticated
    USING ((SELECT public.current_employee_id()) IS NOT NULL);
CREATE POLICY products_insert_mgr ON public.products FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));
CREATE POLICY products_update_mgr ON public.products FOR UPDATE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])))
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));
CREATE POLICY products_delete_mgr ON public.products FOR DELETE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));

CREATE POLICY containers_select_auth ON public.containers FOR SELECT TO authenticated
    USING ((SELECT public.current_employee_id()) IS NOT NULL);
CREATE POLICY containers_insert_mgr ON public.containers FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));
CREATE POLICY containers_update_mgr ON public.containers FOR UPDATE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])))
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));
CREATE POLICY containers_delete_mgr ON public.containers FOR DELETE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));

CREATE POLICY terminals_select_auth ON public.terminals FOR SELECT TO authenticated
    USING ((SELECT public.current_employee_id()) IS NOT NULL);
CREATE POLICY terminals_insert_mgr ON public.terminals FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));
CREATE POLICY terminals_update_mgr ON public.terminals FOR UPDATE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])))
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));
CREATE POLICY terminals_delete_mgr ON public.terminals FOR DELETE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));

CREATE POLICY pricing_rules_select_auth ON public.pricing_rules FOR SELECT TO authenticated
    USING ((SELECT public.current_employee_id()) IS NOT NULL);
CREATE POLICY pricing_rules_insert_mgr ON public.pricing_rules FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));
CREATE POLICY pricing_rules_update_mgr ON public.pricing_rules FOR UPDATE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])))
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));
CREATE POLICY pricing_rules_delete_mgr ON public.pricing_rules FOR DELETE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));

CREATE POLICY ingredient_categories_select_auth ON public.ingredient_categories FOR SELECT TO authenticated
    USING ((SELECT public.current_employee_id()) IS NOT NULL);
CREATE POLICY ingredient_categories_insert_mgr ON public.ingredient_categories FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));
CREATE POLICY ingredient_categories_update_mgr ON public.ingredient_categories FOR UPDATE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])))
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));
CREATE POLICY ingredient_categories_delete_mgr ON public.ingredient_categories FOR DELETE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));

CREATE POLICY suppliers_select_auth ON public.suppliers FOR SELECT TO authenticated
    USING ((SELECT public.current_employee_id()) IS NOT NULL);
CREATE POLICY suppliers_insert_mgr ON public.suppliers FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));
CREATE POLICY suppliers_update_mgr ON public.suppliers FOR UPDATE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])))
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));
CREATE POLICY suppliers_delete_mgr ON public.suppliers FOR DELETE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));

-- 5. Insumos, perfis técnicos e receitas: leitura para autenticados; escrita Admin/Gerente/Produção
CREATE POLICY ingredients_select_auth ON public.ingredients FOR SELECT TO authenticated
    USING ((SELECT public.current_employee_id()) IS NOT NULL);
CREATE POLICY ingredients_insert_prod ON public.ingredients FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])));
CREATE POLICY ingredients_update_prod ON public.ingredients FOR UPDATE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])))
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])));
CREATE POLICY ingredients_delete_prod ON public.ingredients FOR DELETE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])));

CREATE POLICY itp_select_auth ON public.ingredient_technical_profiles FOR SELECT TO authenticated
    USING ((SELECT public.current_employee_id()) IS NOT NULL);
CREATE POLICY itp_insert_prod ON public.ingredient_technical_profiles FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])));
CREATE POLICY itp_update_prod ON public.ingredient_technical_profiles FOR UPDATE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])))
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])));
CREATE POLICY itp_delete_prod ON public.ingredient_technical_profiles FOR DELETE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])));

CREATE POLICY recipes_select_auth ON public.recipes FOR SELECT TO authenticated
    USING ((SELECT public.current_employee_id()) IS NOT NULL);
CREATE POLICY recipes_insert_prod ON public.recipes FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])));
CREATE POLICY recipes_update_prod ON public.recipes FOR UPDATE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])))
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])));
CREATE POLICY recipes_delete_prod ON public.recipes FOR DELETE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])));

CREATE POLICY recipe_items_select_auth ON public.recipe_items FOR SELECT TO authenticated
    USING ((SELECT public.current_employee_id()) IS NOT NULL);
CREATE POLICY recipe_items_insert_prod ON public.recipe_items FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])));
CREATE POLICY recipe_items_update_prod ON public.recipe_items FOR UPDATE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])))
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])));
CREATE POLICY recipe_items_delete_prod ON public.recipe_items FOR DELETE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])));

-- 6. Vendas e fidelidade: leitura para Admin/Gerente/Caixa; escrita exclusiva via RPCs
CREATE POLICY orders_select_pos ON public.orders FOR SELECT TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa'])));

CREATE POLICY order_items_select_pos ON public.order_items FOR SELECT TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa'])));

CREATE POLICY order_payments_select_pos ON public.order_payments FOR SELECT TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa'])));

CREATE POLICY loyalty_transactions_select_pos ON public.loyalty_transactions FOR SELECT TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa'])));

-- 7. Caixa e Clientes: Admin/Gerente/Caixa
CREATE POLICY cash_sessions_select_pos ON public.cash_register_sessions FOR SELECT TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa'])));
CREATE POLICY cash_sessions_insert_pos ON public.cash_register_sessions FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa'])));
CREATE POLICY cash_sessions_update_pos ON public.cash_register_sessions FOR UPDATE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa'])))
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa'])));

CREATE POLICY cash_movements_select_pos ON public.cash_movements FOR SELECT TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa'])));
CREATE POLICY cash_movements_insert_pos ON public.cash_movements FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa'])));

CREATE POLICY customers_select_pos ON public.customers FOR SELECT TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa'])));
CREATE POLICY customers_insert_pos ON public.customers FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa'])));
CREATE POLICY customers_update_pos ON public.customers FOR UPDATE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa'])))
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa'])));

-- 8. Produção, Cubas, Perdas e Movimentações de Estoque
CREATE POLICY production_batches_select_auth ON public.production_batches FOR SELECT TO authenticated
    USING ((SELECT public.current_employee_id()) IS NOT NULL);
CREATE POLICY production_batches_insert_prod ON public.production_batches FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])));
CREATE POLICY production_batches_update_prod ON public.production_batches FOR UPDATE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])))
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])));

CREATE POLICY tubs_select_auth ON public.tubs FOR SELECT TO authenticated
    USING ((SELECT public.current_employee_id()) IS NOT NULL);
CREATE POLICY tubs_insert_prod ON public.tubs FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])));
CREATE POLICY tubs_update_ops ON public.tubs FOR UPDATE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção', 'Caixa'])))
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção', 'Caixa'])));

CREATE POLICY stock_losses_select_auth ON public.stock_losses FOR SELECT TO authenticated
    USING ((SELECT public.current_employee_id()) IS NOT NULL);
CREATE POLICY stock_losses_insert_prod ON public.stock_losses FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])));

CREATE POLICY inventory_movements_select_auth ON public.inventory_movements FOR SELECT TO authenticated
    USING ((SELECT public.current_employee_id()) IS NOT NULL);
CREATE POLICY inventory_movements_insert_prod ON public.inventory_movements FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Produção'])));

CREATE POLICY tub_reconciliations_select_auth ON public.tub_reconciliations FOR SELECT TO authenticated
    USING ((SELECT public.current_employee_id()) IS NOT NULL);

-- 9. Auditoria (leitura Admin/Gerente; inserção apenas autenticada com identidade própria; imutável)
CREATE POLICY audit_logs_select_mgr ON public.audit_logs FOR SELECT TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador', 'Gerente'])));
CREATE POLICY audit_logs_insert_auth ON public.audit_logs FOR INSERT TO authenticated
    WITH CHECK (
        (SELECT public.current_employee_id()) IS NOT NULL
        AND (employee_id IS NULL OR employee_id = (SELECT public.current_employee_id()))
    );

-- 10. Configurações: leitura autenticada; escrita exclusiva Administrador
CREATE POLICY settings_select_auth ON public.settings FOR SELECT TO authenticated
    USING ((SELECT public.current_employee_id()) IS NOT NULL);
CREATE POLICY settings_insert_admin ON public.settings FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador'])));
CREATE POLICY settings_update_admin ON public.settings FOR UPDATE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador'])))
    WITH CHECK ((SELECT public.has_any_role(ARRAY['Administrador'])));
CREATE POLICY settings_delete_admin ON public.settings FOR DELETE TO authenticated
    USING ((SELECT public.has_any_role(ARRAY['Administrador'])));
