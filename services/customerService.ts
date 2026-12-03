import { supabase } from '../lib/supabase';

export interface CustomerRow {
  id: string;
  name: string;
  phone?: string | null;
  points: number;
  total_orders?: number;
  total_spent: number;
  is_active?: boolean | null;
  created_at: string | null;
}

export interface LoyaltyTransactionRow {
  id: string;
  customer_id: string;
  order_id?: string | null;
  type: string;
  points_amount: number;
  balance_after: number;
  description?: string | null;
  created_at: string | null;
}

export const customerService = {
  /**
   * Busca segura de clientes por nome ou telefone via RPC parametrizada (minimização LGPD)
   */
  async searchCustomers(query: string, limit: number = 10): Promise<CustomerRow[]> {
    const clean = query.trim();
    if (clean.length < 2) return [];

    const { data, error } = await supabase.rpc('search_customers', {
      p_query: clean,
      p_limit: limit,
    });

    if (error) {
      throw new Error(error.message || 'Erro ao buscar clientes.');
    }

    if (!Array.isArray(data)) return [];

    return (data as Array<Record<string, unknown>>).map((c) => ({
      id: String(c.id ?? ''),
      name: String(c.name ?? ''),
      phone: typeof c.phone === 'string' ? c.phone : null,
      points: Number(c.points ?? 0),
      total_orders: Number(c.total_orders ?? 0),
      total_spent: Number(c.total_spent ?? 0),
      is_active: typeof c.is_active === 'boolean' ? c.is_active : true,
      created_at: typeof c.created_at === 'string' ? c.created_at : null,
    }));
  },

  /**
   * Lista clientes com colunas minimizadas (LGPD)
   */
  async getCustomers(limit: number = 50): Promise<CustomerRow[]> {
    const { data, error } = await supabase
      .from('customers')
      .select('id, name, phone, total_orders, total_spent, is_active, created_at')
      .order('updated_at', { ascending: false })
      .limit(limit);

    if (error) {
      throw new Error(error.message || 'Erro ao listar clientes.');
    }

    return (data || []).map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      points: 0,
      total_orders: Number(c.total_orders ?? 0),
      total_spent: Number(c.total_spent ?? 0),
      is_active: c.is_active,
      created_at: c.created_at,
    }));
  },

  /**
   * Cadastro rápido de cliente no balcão (sem enviar colunas inexistentes)
   */
  async createCustomer(customer: {
    name: string;
    phone?: string;
    email?: string;
  }): Promise<CustomerRow> {
    const cleanName = customer.name.trim();
    if (cleanName.length < 2) {
      throw new Error('Informe o nome completo do cliente (mínimo 2 caracteres).');
    }

    const { data, error } = await supabase
      .from('customers')
      .insert({
        name: cleanName,
        phone: customer.phone?.trim() || null,
        email: customer.email?.trim() || null,
        total_spent: 0.0,
      })
      .select('id, name, phone, total_orders, total_spent, is_active, created_at')
      .single();

    if (error) {
      throw new Error(error.message || 'Falha ao cadastrar cliente.');
    }

    return {
      id: data.id,
      name: data.name,
      phone: data.phone,
      points: 0,
      total_orders: Number(data.total_orders ?? 0),
      total_spent: Number(data.total_spent ?? 0),
      is_active: data.is_active,
      created_at: data.created_at,
    };
  },

  /**
   * Consulta extrato auditável do ledger de fidelidade
   */
  async getLoyaltyHistory(customerId: string): Promise<LoyaltyTransactionRow[]> {
    const { data, error } = await supabase
      .from('loyalty_transactions')
      .select('id, customer_id, order_id, type, points_amount, balance_after, description, created_at')
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(error.message || 'Erro ao buscar extrato de fidelidade.');
    }

    return (data || []) as LoyaltyTransactionRow[];
  },
};
