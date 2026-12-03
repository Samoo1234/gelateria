import { supabase } from '../lib/supabase';
import { Database } from '../lib/database.types';

export type TubRow = Database['public']['Tables']['tubs']['Row'];
export type TubInsert = Database['public']['Tables']['tubs']['Insert'];

export interface TubWithFlavor extends TubRow {
  product_name?: string;
}

export const tubService = {
  /**
   * Lista todas as cubas ativas (por padrão AVAILABLE, IN_USE, LOW).
   */
  async getActiveTubs(includeClosed: boolean = false): Promise<TubWithFlavor[]> {
    let query = supabase
      .from('tubs')
      .select(`
        *,
        products:flavor_product_id(name)
      `)
      .order('created_at', { ascending: false });

    if (!includeClosed) {
      query = query.in('status', ['AVAILABLE', 'IN_USE', 'LOW']);
    }

    const { data, error } = await query;

    if (error) {
      console.error('Erro ao buscar cubas ativas:', error);
      throw error;
    }

    return (data || []).map((t: any) => ({
      ...t,
      product_name: t.products?.name || 'Sabor não vinculado',
    }));
  },

  /**
   * Abre / registra uma nova cuba no balcão com status padronizado em MAIÚSCULAS.
   */
  async registerTub(
    flavorProductId: string,
    code: string,
    capacityKg: number = 5.0
  ): Promise<TubRow> {
    const safeCapacity = Number(capacityKg.toFixed(3));
    const { data, error } = await supabase
      .from('tubs')
      .insert({
        flavor_product_id: flavorProductId,
        code,
        capacity_kg: safeCapacity,
        current_weight_kg: safeCapacity,
        status: 'IN_USE',
        qr_code: `TUB-${code}`,
      })
      .select()
      .single();

    if (error) {
      console.error('Erro ao cadastrar cuba:', error);
      throw new Error(error.message || 'Falha ao registrar cuba.');
    }

    return data;
  },

  /**
   * Atualiza peso restante na cuba usando os status oficiais do CHECK constraint.
   */
  async updateTubWeight(tubId: string, currentWeightKg: number): Promise<TubRow> {
    const safeWeight = Math.max(0, Number(currentWeightKg.toFixed(3)));
    const { data: currentTub, error: fetchError } = await supabase
      .from('tubs')
      .select('capacity_kg')
      .eq('id', tubId)
      .single();

    if (fetchError) {
      console.error('Erro ao buscar capacidade da cuba:', fetchError);
      throw fetchError;
    }

    const capacity = Number(currentTub?.capacity_kg || 5.0);
    const status =
      safeWeight <= 0.05 ? 'EMPTY' : safeWeight <= capacity * 0.2 ? 'LOW' : 'IN_USE';

    const { data, error } = await supabase
      .from('tubs')
      .update({
        current_weight_kg: safeWeight,
        status,
        updated_at: new Date().toISOString(),
      })
      .eq('id', tubId)
      .select()
      .single();

    if (error) {
      console.error('Erro ao atualizar peso da cuba:', error);
      throw error;
    }

    return data;
  },

  /**
   * Encerra a cuba atomicamente via reconcile_tub (gera registro de reconciliação, perda e auditoria).
   */
  async closeTub(
    tubId: string,
    employeeId?: string | null,
    terminalId?: string | null,
    reason?: string
  ) {
    return this.reconcileTub(
      tubId,
      0,
      employeeId ?? null,
      terminalId ?? null,
      reason || 'Encerramento manual de cuba vazia'
    );
  },

  /**
   * Reconcilia a cuba com o peso físico real medido na balança.
   */
  async reconcileTub(
    tubId: string,
    physicalWeightKg: number,
    employeeId?: string | null,
    terminalId?: string | null,
    reason?: string
  ) {
    const { data, error } = await supabase.rpc('reconcile_tub', {
      p_tub_id: tubId,
      p_physical_weight_kg: Number(physicalWeightKg.toFixed(3)),
      p_employee_id: employeeId || undefined,
      p_terminal_id: terminalId || undefined,
      p_reason: reason?.trim() || 'Aferição periódica de estoque em balcão',
    });

    if (error) {
      console.error('Erro na RPC reconcile_tub:', error);
      throw new Error(error.message || 'Falha ao reconciliar cuba.');
    }

    return data;
  },

  /**
   * Consulta histórico de reconciliações de cubas.
   */
  async getReconciliations(limit: number = 20) {
    const { data, error } = await supabase
      .from('tub_reconciliations')
      .select(`
        *,
        tubs:tub_id(code, flavor_product_id, products:flavor_product_id(name)),
        employees:employee_id(name)
      `)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('Erro ao buscar reconciliações:', error);
      throw error;
    }

    return data || [];
  },
};
