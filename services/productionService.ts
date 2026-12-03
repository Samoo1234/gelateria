import { supabase } from '../lib/supabase';
import {
  calculateFormulation,
  diagnoseRecipe,
  extractTechnicalProfile,
} from './formulationEngine';
import { FormulationIngredientItem, FormulationTargets } from '../types';

export interface ProductionBatchRow {
  id: string;
  batch_code: string;
  recipe_id: string;
  product_id?: string | null;
  employee_id?: string | null;
  planned_quantity: number;
  produced_quantity?: number | null;
  loss_quantity?: number | null;
  estimated_cost?: number | null;
  actual_cost?: number | null;
  status: 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  started_at?: string | null;
  completed_at?: string | null;
  expires_at?: string | null;
  notes?: string | null;
  created_at: string;
  tubs_count?: number;
  recipes?: {
    id?: string;
    name: string;
    yield_quantity?: number;
    yield_unit?: string;
    product_id?: string | null;
  };
  employees?: {
    name: string;
  };
}

export interface StockLossRow {
  id: string;
  loss_type:
    | 'MELTING'
    | 'LEFTOVER'
    | 'EXPIRED'
    | 'PRODUCTION_ERROR'
    | 'TASTING'
    | 'INTERNAL_CONSUMPTION'
    | 'BREAKAGE'
    | 'INVENTORY_DIFFERENCE'
    | 'OTHER';
  product_id?: string | null;
  ingredient_id?: string | null;
  tub_id?: string | null;
  batch_id?: string | null;
  quantity: number;
  unit: string;
  estimated_cost?: number | null;
  reason?: string | null;
  employee_id?: string | null;
  terminal_id?: string | null;
  created_at: string;
}

function buildRecipeTargets(recipe: any, targetWeightG: number): FormulationTargets {
  return {
    targetWeightG,
    fatPct:
      recipe.target_fat_pct != null
        ? {
            target: Number(recipe.target_fat_pct),
            tolerance: Number(recipe.fat_tolerance_pct ?? 1.0),
          }
        : undefined,
    msnfPct:
      recipe.target_msnf_pct != null
        ? {
            target: Number(recipe.target_msnf_pct),
            tolerance: Number(recipe.msnf_tolerance_pct ?? 1.0),
          }
        : undefined,
    sugarPct:
      recipe.target_sugar_pct != null
        ? {
            target: Number(recipe.target_sugar_pct),
            tolerance: Number(recipe.sugar_tolerance_pct ?? 1.5),
          }
        : undefined,
    totalSolidsPct:
      recipe.target_total_solids_pct != null
        ? {
            target: Number(recipe.target_total_solids_pct),
            tolerance: Number(recipe.solids_tolerance_pct ?? 2.0),
          }
        : undefined,
    pod:
      recipe.target_pod != null
        ? {
            target: Number(recipe.target_pod),
            tolerance: Number(recipe.pod_tolerance ?? 1.5),
          }
        : undefined,
    pac:
      recipe.target_pac != null
        ? {
            target: Number(recipe.target_pac),
            tolerance: Number(recipe.pac_tolerance ?? 2.0),
          }
        : undefined,
  };
}

function mapBatchRow(b: any): ProductionBatchRow {
  return {
    ...b,
    product_id: b.product_id || b.recipes?.product_id || null,
    tubs_count: Array.isArray(b.tubs) ? b.tubs.length : 0,
    recipes: {
      id: b.recipes?.id,
      name: b.recipes?.name || b.recipes?.products?.name || 'Fórmula de Gelato',
      yield_quantity: Number(b.recipes?.yield ?? 10),
      yield_unit: 'kg',
      product_id: b.recipes?.product_id || null,
    },
    planned_quantity: Number(b.planned_quantity || 0),
    produced_quantity: b.produced_quantity != null ? Number(b.produced_quantity) : null,
    loss_quantity: b.loss_quantity != null ? Number(b.loss_quantity) : null,
  };
}

export const productionService = {
  /**
   * Busca lotes de produção com relacionamentos e contagem real de cubas geradas.
   */
  async getBatches(): Promise<ProductionBatchRow[]> {
    const { data, error } = await supabase
      .from('production_batches')
      .select(`
        *,
        recipes:recipe_id(id, name, yield, recipe_type, product_id, products:product_id(name)),
        employees:employee_id(name),
        tubs(id)
      `)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Erro ao buscar lotes de produção:', error);
      throw error;
    }

    return (data || []).map(mapBatchRow);
  },

  /**
   * Cria um novo lote de produção após validar dados técnicos e eventuais desvios.
   */
  async createBatch(
    recipeId: string,
    plannedQuantity: number,
    employeeId?: string,
    notes?: string,
    deviationDetails?: {
      authorized: boolean;
      authorizedBy?: string | null;
      reason?: string | null;
    }
  ): Promise<ProductionBatchRow> {
    if (!Number.isFinite(plannedQuantity) || plannedQuantity <= 0) {
      throw new Error('A quantidade planejada deve ser maior que zero.');
    }

    const { data: recipe, error: recipeErr } = await supabase
      .from('recipes')
      .select(`
        id,
        name,
        product_id,
        recipe_type,
        target_weight_g,
        target_fat_pct,
        fat_tolerance_pct,
        target_msnf_pct,
        msnf_tolerance_pct,
        target_sugar_pct,
        sugar_tolerance_pct,
        target_total_solids_pct,
        solids_tolerance_pct,
        target_pod,
        pod_tolerance,
        target_pac,
        pac_tolerance,
        recipe_items(
          id,
          quantity,
          unit,
          is_closing_ingredient,
          ingredients:ingredient_id(
            id,
            name,
            unit,
            cost_per_unit,
            ingredient_technical_profiles(*)
          )
        )
      `)
      .eq('id', recipeId)
      .single();

    if (recipeErr || !recipe) {
      throw new Error('Receita não encontrada para iniciar lote de produção.');
    }

    let estimatedCost: number | null = null;

    if (recipe.recipe_type === 'MANUFACTURING') {
      const items: FormulationIngredientItem[] = (recipe.recipe_items || []).map((it: any) => ({
        ingredientId: it.ingredients?.id,
        ingredientName: it.ingredients?.name || 'Ingrediente',
        quantity: Number(it.quantity || 0),
        unit: it.unit,
        baseUnit: it.ingredients?.unit,
        costPerUnit: Number(it.ingredients?.cost_per_unit || 0),
        isClosingIngredient: it.is_closing_ingredient,
        profile: extractTechnicalProfile(it.ingredients?.ingredient_technical_profiles),
      }));

      const targetG = Number(recipe.target_weight_g || 10000);
      const metrics = calculateFormulation(items, targetG);
      const targets = buildRecipeTargets(recipe, targetG);
      const diagnostics = diagnoseRecipe(metrics, targets);

      if (metrics.hasDataError) {
        throw new Error(
          `Não é permitido iniciar batelada: dados técnicos da fórmula incompletos (${metrics.dataErrors?.join(
            '; '
          )}). Erros de dados cadastrais não podem ser contornados por autorização excepcional.`
        );
      }

      const baseMassKg = metrics.totalMassG > 0 ? metrics.totalMassG / 1000 : 1;
      estimatedCost = Number((metrics.costTotal * (plannedQuantity / baseMassKg)).toFixed(2));

      const hasOutOfBounds = diagnostics.some((d) => d.status === 'OUT_OF_BOUNDS');
      const isOutOfTolerance = !metrics.isBalanced || hasOutOfBounds;
      if (isOutOfTolerance) {
        if (!deviationDetails?.authorized) {
          throw new Error(
            'A fórmula possui desvio técnico fora da tolerância e exige autorização gerencial com justificativa.'
          );
        }
        if (!deviationDetails.authorizedBy) {
          throw new Error(
            'Autorização de desvio requer a identificação do responsável (Gerente/Admin).'
          );
        }
        if (!deviationDetails.reason || !deviationDetails.reason.trim()) {
          throw new Error('Autorização de desvio requer justificativa técnica obrigatória.');
        }
      }
    }

    const batchCode = `LOTE-${new Date()
      .toISOString()
      .slice(0, 10)
      .replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;

    const { data, error } = await supabase
      .from('production_batches')
      .insert({
        recipe_id: recipeId,
        product_id: recipe.product_id || null,
        batch_code: batchCode,
        planned_quantity: Number(plannedQuantity.toFixed(3)),
        estimated_cost: estimatedCost,
        employee_id: employeeId || null,
        status: 'IN_PROGRESS',
        started_at: new Date().toISOString(),
        notes: notes?.trim() || null,
        deviation_authorized: deviationDetails?.authorized || false,
        deviation_authorized_by: deviationDetails?.authorizedBy || null,
        deviation_reason: deviationDetails?.reason?.trim() || null,
      })
      .select(`
        *,
        recipes:recipe_id(id, name, yield, product_id)
      `)
      .single();

    if (error) {
      console.error('Erro ao criar lote de produção:', error);
      throw new Error(error.message || 'Falha ao criar lote.');
    }

    return mapBatchRow(data);
  },

  /**
   * Conclui um lote de produção de forma 100% atômica na RPC (baixa de insumos + perdas + cubas).
   */
  async completeBatchWithTubs(params: {
    batchId: string;
    batchCode?: string;
    recipeId?: string;
    productId?: string | null;
    producedQuantity: number;
    lossQuantity: number;
    employeeId?: string | null;
    tubsCount: number;
    tubCapacityKg?: number;
    notes?: string;
  }) {
    return this.completeBatch(
      params.batchId,
      params.producedQuantity,
      params.lossQuantity,
      params.employeeId || null,
      params.notes,
      params.tubsCount
    );
  },

  /**
   * Busca receitas elegíveis para fabricação em lote (tipo MANUFACTURING).
   */
  async getRecipesForProduction() {
    const { data, error } = await supabase
      .from('recipes')
      .select(`
        id,
        name,
        recipe_type,
        base_type,
        product_id,
        yield,
        prep_time,
        total_cost,
        target_weight_g,
        status,
        target_fat_pct,
        fat_tolerance_pct,
        target_msnf_pct,
        msnf_tolerance_pct,
        target_sugar_pct,
        sugar_tolerance_pct,
        target_total_solids_pct,
        solids_tolerance_pct,
        target_pod,
        pod_tolerance,
        target_pac,
        pac_tolerance,
        products:product_id(id, name, category_id, price, image_url),
        recipe_items:recipe_items(
          id,
          ingredient_id,
          quantity,
          unit,
          cost,
          is_closing_ingredient,
          ingredients:ingredient_id(
            id,
            name,
            unit,
            current_stock,
            min_stock,
            cost_per_unit,
            ingredient_technical_profiles(*)
          )
        )
      `)
      .eq('recipe_type', 'MANUFACTURING')
      .eq('is_active', true)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Erro ao buscar receitas para produção:', error);
      throw error;
    }

    return (data || []).map((r: any) => ({
      ...r,
      displayName: r.name || r.products?.name || 'Fórmula de Fabricação',
      yield: Number(r.yield ?? 10),
    }));
  },

  /**
   * Conclui um lote de produção e gera cubas em uma única transação via RPC.
   */
  async completeBatch(
    batchId: string,
    producedQuantity: number,
    lossQuantity: number,
    employeeId?: string | null,
    notes?: string,
    tubsCount: number = 0
  ) {
    const { data, error } = await supabase.rpc('complete_production_batch', {
      p_batch_id: batchId,
      p_produced_quantity: Number(producedQuantity.toFixed(3)),
      p_loss_quantity: Number((lossQuantity || 0).toFixed(3)),
      p_employee_id: employeeId || undefined,
      p_notes: notes?.trim() || 'Conclusão de produção em fábrica',
      p_tubs_count: Math.max(0, Math.floor(tubsCount || 0)),
    });

    if (error) {
      console.error('Erro na RPC complete_production_batch:', error);
      throw new Error(error.message || 'Falha ao concluir lote de produção.');
    }

    return data;
  },

  /**
   * Cancela um lote de produção em aberto de forma atômica e auditável via RPC.
   */
  async cancelBatch(batchId: string, _employeeId?: string, reason?: string) {
    const { data, error } = await supabase.rpc('cancel_production_batch', {
      p_batch_id: batchId,
      p_reason: reason?.trim() || undefined,
    });

    if (error) {
      console.error('Erro ao cancelar lote:', error);
      throw new Error(error.message || 'Falha ao cancelar lote de produção.');
    }

    return data;
  },

  /**
   * Registra uma perda estruturada no estoque.
   */
  async recordLoss(loss: {
    loss_type: StockLossRow['loss_type'];
    product_id?: string;
    ingredient_id?: string;
    tub_id?: string;
    batch_id?: string;
    quantity: number;
    unit?: string;
    estimated_cost?: number;
    reason?: string;
    employee_id?: string;
    terminal_id?: string;
  }) {
    const { data, error } = await supabase
      .from('stock_losses')
      .insert({
        loss_type: loss.loss_type,
        product_id: loss.product_id || null,
        ingredient_id: loss.ingredient_id || null,
        tub_id: loss.tub_id || null,
        batch_id: loss.batch_id || null,
        quantity: Number(loss.quantity.toFixed(3)),
        unit: loss.unit || 'kg',
        estimated_cost: loss.estimated_cost || 0.0,
        reason: loss.reason?.trim() || 'Perda operacional registrada',
        employee_id: loss.employee_id || null,
        terminal_id: loss.terminal_id || null,
      })
      .select()
      .single();

    if (error) {
      console.error('Erro ao registrar perda de estoque:', error);
      throw new Error(error.message || 'Falha ao registrar perda.');
    }

    return data;
  },

  /**
   * Lista perdas registradas.
   */
  async getStockLosses(limit: number = 30) {
    const { data, error } = await supabase
      .from('stock_losses')
      .select(`
        *,
        employees:employee_id(name)
      `)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('Erro ao buscar perdas:', error);
      throw error;
    }

    return data || [];
  },
};
