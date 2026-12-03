import { supabase } from '../lib/supabase';
import { Database } from '../lib/database.types';

export type IngredientRow = Database['public']['Tables']['ingredients']['Row'];
export type InventoryMovementRow = Database['public']['Tables']['inventory_movements']['Row'];

export interface LowStockIngredient {
  id: string;
  name: string;
  current_stock: number;
  min_stock: number;
  unit: string;
  cost_per_unit: number;
  deficit?: number;
}

export interface InventoryStats {
  totalItems: number;
  inStockItems: number;
  lowStockCount: number;
  totalStockValue: number;
}

export const inventoryService = {
  /**
   * Obtém os indicadores de estoque calculados com base no banco real.
   */
  async getInventoryStats(): Promise<InventoryStats> {
    const { data: ingredients, error } = await supabase
      .from('ingredients')
      .select('id, current_stock, min_stock, cost_per_unit')
      .eq('is_active', true);

    if (error) {
      console.error('Erro ao calcular estatísticas de estoque:', error);
      throw error;
    }

    const items = ingredients || [];
    let totalStockValue = 0;
    let inStockItems = 0;
    let lowStockCount = 0;

    items.forEach((item) => {
      const stock = Number(item.current_stock || 0);
      const min = Number(item.min_stock || 0);
      const cost = Number(item.cost_per_unit || 0);

      totalStockValue += stock * cost;
      if (stock > 0) inStockItems++;
      if (stock <= min) lowStockCount++;
    });

    return {
      totalItems: items.length,
      inStockItems,
      lowStockCount,
      totalStockValue: Number(totalStockValue.toFixed(2)),
    };
  },

  /**
   * Consulta a view oficial v_low_stock_ingredients.
   */
  async getLowStockIngredients(): Promise<LowStockIngredient[]> {
    const { data, error } = await supabase
      .from('v_low_stock_ingredients')
      .select('*');

    if (error) {
      console.error('Erro ao buscar ingredientes com baixo estoque:', error);
      throw error;
    }

    return (data || []).map((item: any) => ({
      id: item.id,
      name: item.name,
      current_stock: Number(item.current_stock || 0),
      min_stock: Number(item.min_stock || 0),
      unit: item.unit,
      cost_per_unit: Number(item.cost_per_unit || 0),
      deficit: Math.max(0, Number((item.min_stock - item.current_stock).toFixed(3))),
    }));
  },

  /**
   * Registra uma movimentação de estoque atomicamente via RPC no PostgreSQL.
   */
  async recordMovement(
    ingredientId: string,
    movementType: 'IN' | 'OUT' | 'LOSS' | 'ADJUST' | 'ADJUSTMENT',
    quantity: number,
    unit: string,
    reason?: string,
    notes?: string
  ): Promise<InventoryMovementRow> {
    const { data, error } = await supabase.rpc('record_inventory_movement', {
      p_ingredient_id: ingredientId,
      p_movement_type: movementType,
      p_quantity: Number(quantity.toFixed(3)),
      p_unit: unit || undefined,
      p_reason: reason?.trim() || undefined,
      p_notes: notes?.trim() || undefined,
    });

    if (error) {
      console.error('Erro na RPC record_inventory_movement:', error);
      throw new Error(error.message || 'Falha ao registrar movimentação de estoque.');
    }

    return data as unknown as InventoryMovementRow;
  },

  /**
   * Busca as movimentações recentes de estoque.
   */
  async getRecentMovements(limit: number = 20) {
    const { data, error } = await supabase
      .from('inventory_movements')
      .select(`
        *,
        ingredients(name)
      `)
      .order('movement_date', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('Erro ao carregar movimentações:', error);
      throw error;
    }

    return (data || []).map((m: any) => ({
      ...m,
      ingredient_name: m.ingredients?.name || 'Ingrediente Desconhecido',
    }));
  },
};
