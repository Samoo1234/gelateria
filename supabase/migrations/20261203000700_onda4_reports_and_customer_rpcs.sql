-- ============================================================
-- ONDA 4 - MIGRATION 7: RPCs Gerenciais de Relatórios e Busca Segura de Clientes
-- ============================================================

-- 1. Relatório completo de vendas em SQL (fuso America/Sao_Paulo, sem cap de 1000 linhas, exclui cancelados, desconta troco)
CREATE OR REPLACE FUNCTION public.get_sales_report(
    p_start_date DATE DEFAULT NULL,
    p_end_date DATE DEFAULT NULL,
    p_top_limit INTEGER DEFAULT 10,
    p_recent_limit INTEGER DEFAULT 25
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_today DATE;
    v_month_start DATE;
    v_start DATE;
    v_end DATE;
    v_top_limit INTEGER;
    v_recent_limit INTEGER;
    v_summary JSONB;
    v_top_products JSONB;
    v_payment_breakdown JSONB;
    v_recent_orders JSONB;
BEGIN
    IF NOT public.has_any_role(ARRAY['Administrador', 'Gerente']) THEN
        RAISE EXCEPTION 'Acesso negado para consultar relatórios gerenciais.' USING ERRCODE = '42501';
    END IF;

    v_today := (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE;
    v_month_start := date_trunc('month', v_today)::DATE;
    v_start := COALESCE(p_start_date, v_month_start);
    v_end := COALESCE(p_end_date, v_today);

    IF v_end < v_start THEN
        v_end := v_start;
    END IF;

    v_top_limit := LEAST(GREATEST(COALESCE(p_top_limit, 10), 1), 100);
    v_recent_limit := LEAST(GREATEST(COALESCE(p_recent_limit, 25), 1), 200);

    -- Resumo de hoje, mês atual e período filtrado
    WITH valid_orders AS (
        SELECT
            o.id,
            COALESCE(o.total, 0)::NUMERIC AS total,
            (COALESCE(o.order_date, o.created_at) AT TIME ZONE 'America/Sao_Paulo')::DATE AS brt_date
        FROM public.orders o
        WHERE COALESCE(o.status, '') <> 'Cancelled'
          AND (COALESCE(o.order_date, o.created_at) AT TIME ZONE 'America/Sao_Paulo')::DATE
              BETWEEN LEAST(v_start, v_month_start) AND GREATEST(v_end, v_today)
    ),
    order_qty AS (
        SELECT
            oi.order_id,
            COALESCE(SUM(oi.quantity), 0)::NUMERIC AS total_qty
        FROM public.order_items oi
        INNER JOIN valid_orders vo ON vo.id = oi.order_id
        GROUP BY oi.order_id
    ),
    agg AS (
        SELECT
            COALESCE(SUM(CASE WHEN vo.brt_date = v_today THEN vo.total ELSE 0 END), 0)::NUMERIC AS today_sales,
            COUNT(*) FILTER (WHERE vo.brt_date = v_today)::INTEGER AS today_count,
            COALESCE(SUM(CASE WHEN vo.brt_date = v_today THEN COALESCE(oq.total_qty, 0) ELSE 0 END), 0)::NUMERIC AS today_items,
            COALESCE(SUM(CASE WHEN vo.brt_date BETWEEN v_month_start AND v_today THEN vo.total ELSE 0 END), 0)::NUMERIC AS month_sales,
            COALESCE(SUM(CASE WHEN vo.brt_date BETWEEN v_start AND v_end THEN vo.total ELSE 0 END), 0)::NUMERIC AS period_sales,
            COUNT(*) FILTER (WHERE vo.brt_date BETWEEN v_start AND v_end)::INTEGER AS period_count,
            COALESCE(SUM(CASE WHEN vo.brt_date BETWEEN v_start AND v_end THEN COALESCE(oq.total_qty, 0) ELSE 0 END), 0)::NUMERIC AS period_items
        FROM valid_orders vo
        LEFT JOIN order_qty oq ON oq.order_id = vo.id
    )
    SELECT jsonb_build_object(
        'todaySalesTotal', ROUND(today_sales, 2),
        'todayOrdersCount', today_count,
        'averageTicket', CASE WHEN today_count > 0 THEN ROUND(today_sales / today_count, 2) ELSE 0 END,
        'totalProductsSold', ROUND(today_items, 2),
        'monthSalesTotal', ROUND(month_sales, 2),
        'periodSalesTotal', ROUND(period_sales, 2),
        'periodOrdersCount', period_count,
        'periodAverageTicket', CASE WHEN period_count > 0 THEN ROUND(period_sales / period_count, 2) ELSE 0 END,
        'periodProductsSold', ROUND(period_items, 2),
        'startDate', v_start::TEXT,
        'endDate', v_end::TEXT
    )
    INTO v_summary
    FROM agg;

    -- Ranking de produtos mais vendidos no período
    WITH top_raw AS (
        SELECT
            COALESCE(oi.product_id::TEXT, 'unknown') AS product_id,
            COALESCE(p.name, 'Produto Removido') AS product_name,
            COALESCE(SUM(oi.quantity), 0)::NUMERIC AS quantity_sold,
            COALESCE(SUM(oi.subtotal), 0)::NUMERIC AS total_revenue
        FROM public.order_items oi
        INNER JOIN public.orders o ON o.id = oi.order_id
        LEFT JOIN public.products p ON p.id = oi.product_id
        WHERE COALESCE(o.status, '') <> 'Cancelled'
          AND (COALESCE(o.order_date, o.created_at) AT TIME ZONE 'America/Sao_Paulo')::DATE BETWEEN v_start AND v_end
        GROUP BY COALESCE(oi.product_id::TEXT, 'unknown'), COALESCE(p.name, 'Produto Removido')
        ORDER BY total_revenue DESC, quantity_sold DESC
        LIMIT v_top_limit
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'productId', product_id,
                'productName', product_name,
                'quantitySold', ROUND(quantity_sold, 2),
                'totalRevenue', ROUND(total_revenue, 2)
            )
            ORDER BY total_revenue DESC, quantity_sold DESC
        ),
        '[]'::JSONB
    )
    INTO v_top_products
    FROM top_raw;

    -- Distribuição líquida por método de pagamento no período (descontando troco em DINHEIRO)
    WITH period_orders AS (
        SELECT
            o.id,
            COALESCE(o.total, 0)::NUMERIC AS total,
            o.payment_method
        FROM public.orders o
        WHERE COALESCE(o.status, '') <> 'Cancelled'
          AND (COALESCE(o.order_date, o.created_at) AT TIME ZONE 'America/Sao_Paulo')::DATE BETWEEN v_start AND v_end
    ),
    payment_lines AS (
        SELECT
            UPPER(COALESCE(op.payment_method, 'OUTRO')) AS method,
            CASE
                WHEN UPPER(COALESCE(op.payment_method, '')) = 'DINHEIRO'
                    THEN GREATEST(COALESCE(op.amount, 0) - COALESCE(op.change_amount, 0), 0)::NUMERIC
                ELSE COALESCE(op.amount, 0)::NUMERIC
            END AS net_amount
        FROM public.order_payments op
        INNER JOIN period_orders po ON po.id = op.order_id

        UNION ALL

        SELECT
            UPPER(COALESCE(po.payment_method, 'OUTRO')) AS method,
            po.total AS net_amount
        FROM period_orders po
        WHERE NOT EXISTS (
            SELECT 1 FROM public.order_payments op2 WHERE op2.order_id = po.id
        )
    ),
    grouped_payments AS (
        SELECT
            method,
            COUNT(*)::INTEGER AS cnt,
            ROUND(COALESCE(SUM(net_amount), 0), 2) AS total_amt
        FROM payment_lines
        GROUP BY method
    ),
    with_pct AS (
        SELECT
            method,
            cnt,
            total_amt,
            SUM(total_amt) OVER () AS grand_total
        FROM grouped_payments
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'method', method,
                'count', cnt,
                'total', total_amt,
                'percentage', CASE WHEN grand_total > 0 THEN ROUND((total_amt / grand_total) * 100, 1) ELSE 0 END
            )
            ORDER BY total_amt DESC
        ),
        '[]'::JSONB
    )
    INTO v_payment_breakdown
    FROM with_pct;

    -- Pedidos recentes do período
    WITH recent_raw AS (
        SELECT
            o.id,
            COALESCE(o.order_number, '') AS order_number,
            COALESCE(o.total, 0)::NUMERIC AS total,
            COALESCE(o.payment_method, 'OUTRO') AS payment_method,
            COALESCE(o.status, 'Delivered') AS status,
            COALESCE(o.order_date, o.created_at) AS created_at,
            COALESCE(e.name, 'Operador') AS employee_name,
            COALESCE(t.code, 'PDV') AS terminal_code,
            COALESCE((
                SELECT COUNT(*)::INTEGER
                FROM public.order_items oi
                WHERE oi.order_id = o.id
            ), 0) AS item_count
        FROM public.orders o
        LEFT JOIN public.employees e ON e.id = o.employee_id
        LEFT JOIN public.terminals t ON t.id = o.terminal_id
        WHERE COALESCE(o.status, '') <> 'Cancelled'
          AND (COALESCE(o.order_date, o.created_at) AT TIME ZONE 'America/Sao_Paulo')::DATE BETWEEN v_start AND v_end
        ORDER BY COALESCE(o.order_date, o.created_at) DESC
        LIMIT v_recent_limit
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', id,
                'orderNumber', order_number,
                'total', ROUND(total, 2),
                'paymentMethod', payment_method,
                'status', status,
                'createdAt', created_at,
                'employeeName', employee_name,
                'terminalCode', terminal_code,
                'itemCount', item_count
            )
            ORDER BY created_at DESC
        ),
        '[]'::JSONB
    )
    INTO v_recent_orders
    FROM recent_raw;

    RETURN jsonb_build_object(
        'summary', v_summary,
        'topProducts', v_top_products,
        'paymentBreakdown', v_payment_breakdown,
        'recentOrders', v_recent_orders
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_sales_report(DATE, DATE, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_sales_report(DATE, DATE, INTEGER, INTEGER) TO authenticated;


-- 2. Exportação completa de pedidos do período (até 5000 linhas, exclui cancelados)
CREATE OR REPLACE FUNCTION public.get_orders_for_export(
    p_start_date DATE DEFAULT NULL,
    p_end_date DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_today DATE;
    v_month_start DATE;
    v_start DATE;
    v_end DATE;
    v_result JSONB;
BEGIN
    IF NOT public.has_any_role(ARRAY['Administrador', 'Gerente']) THEN
        RAISE EXCEPTION 'Acesso negado para exportar relatórios gerenciais.' USING ERRCODE = '42501';
    END IF;

    v_today := (NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE;
    v_month_start := date_trunc('month', v_today)::DATE;
    v_start := COALESCE(p_start_date, v_month_start);
    v_end := COALESCE(p_end_date, v_today);

    IF v_end < v_start THEN
        v_end := v_start;
    END IF;

    WITH export_raw AS (
        SELECT
            o.id,
            COALESCE(o.order_number, '') AS order_number,
            COALESCE(o.total, 0)::NUMERIC AS total,
            COALESCE(o.payment_method, 'OUTRO') AS payment_method,
            COALESCE(o.status, 'Delivered') AS status,
            COALESCE(o.order_date, o.created_at) AS created_at,
            COALESCE(e.name, 'Operador') AS employee_name,
            COALESCE(t.code, 'PDV') AS terminal_code,
            COALESCE((
                SELECT COUNT(*)::INTEGER
                FROM public.order_items oi
                WHERE oi.order_id = o.id
            ), 0) AS item_count
        FROM public.orders o
        LEFT JOIN public.employees e ON e.id = o.employee_id
        LEFT JOIN public.terminals t ON t.id = o.terminal_id
        WHERE COALESCE(o.status, '') <> 'Cancelled'
          AND (COALESCE(o.order_date, o.created_at) AT TIME ZONE 'America/Sao_Paulo')::DATE BETWEEN v_start AND v_end
        ORDER BY COALESCE(o.order_date, o.created_at) DESC
        LIMIT 5000
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', id,
                'orderNumber', order_number,
                'total', ROUND(total, 2),
                'paymentMethod', payment_method,
                'status', status,
                'createdAt', created_at,
                'employeeName', employee_name,
                'terminalCode', terminal_code,
                'itemCount', item_count
            )
            ORDER BY created_at DESC
        ),
        '[]'::JSONB
    )
    INTO v_result
    FROM export_raw;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_orders_for_export(DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_orders_for_export(DATE, DATE) TO authenticated;


-- 3. Busca parametrizada e segura de clientes com minimização LGPD
CREATE OR REPLACE FUNCTION public.search_customers(
    p_query TEXT,
    p_limit INTEGER DEFAULT 10
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_clean TEXT;
    v_escaped TEXT;
    v_pattern TEXT;
    v_limit INTEGER;
    v_result JSONB;
BEGIN
    IF NOT public.has_any_role(ARRAY['Administrador', 'Gerente', 'Caixa']) THEN
        RAISE EXCEPTION 'Acesso negado para consultar clientes.' USING ERRCODE = '42501';
    END IF;

    v_clean := btrim(COALESCE(p_query, ''));
    IF length(v_clean) < 2 THEN
        RETURN '[]'::JSONB;
    END IF;

    v_escaped := replace(replace(replace(v_clean, '\', '\\'), '%', '\%'), '_', '\_');
    v_pattern := '%' || v_escaped || '%';
    v_limit := LEAST(GREATEST(COALESCE(p_limit, 10), 1), 50);

    WITH matched AS (
        SELECT
            c.id,
            c.name,
            c.phone,
            COALESCE(c.total_orders, 0)::INTEGER AS total_orders,
            COALESCE(c.total_spent, 0)::NUMERIC AS total_spent,
            COALESCE(c.is_active, true) AS is_active,
            c.created_at,
            COALESCE(bal.balance_after, 0)::INTEGER AS points
        FROM public.customers c
        LEFT JOIN LATERAL (
            SELECT lt.balance_after
            FROM public.loyalty_transactions lt
            WHERE lt.customer_id = c.id
            ORDER BY lt.created_at DESC
            LIMIT 1
        ) bal ON true
        WHERE c.name ILIKE v_pattern ESCAPE '\'
           OR COALESCE(c.phone, '') ILIKE v_pattern ESCAPE '\'
        ORDER BY COALESCE(c.is_active, true) DESC, c.name ASC
        LIMIT v_limit
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', id,
                'name', name,
                'phone', phone,
                'total_orders', total_orders,
                'total_spent', ROUND(total_spent, 2),
                'is_active', is_active,
                'created_at', created_at,
                'points', points
            )
            ORDER BY is_active DESC, name ASC
        ),
        '[]'::JSONB
    )
    INTO v_result
    FROM matched;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.search_customers(TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_customers(TEXT, INTEGER) TO authenticated;
