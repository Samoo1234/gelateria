import { supabase } from '../lib/supabase';
import { IngredientTechnicalProfile } from '../types';

function mapProfileRow(p: any): IngredientTechnicalProfile {
  return {
    ...p,
    water_pct: Number(p.water_pct ?? 0),
    total_solids_pct: Number(p.total_solids_pct ?? 0),
    fat_pct: Number(p.fat_pct ?? 0),
    msnf_pct: Number(p.msnf_pct ?? 0),
    lactose_pct: Number(p.lactose_pct ?? 0),
    sucrose_pct: Number(p.sucrose_pct ?? 0),
    other_sugars_pct: Number(p.other_sugars_pct ?? 0),
    pod_factor: Number(p.pod_factor ?? 0),
    pac_factor: Number(p.pac_factor ?? 0),
    density_g_ml: p.density_g_ml != null ? Number(p.density_g_ml) : null,
    is_mix_ingredient: p.is_mix_ingredient ?? true,
    data_status: (p.data_status || 'ESTIMATED') as IngredientTechnicalProfile['data_status'],
    effective_pac_mode: (p.effective_pac_mode ||
      'BY_COMPONENTS') as IngredientTechnicalProfile['effective_pac_mode'],
  };
}

function validatePercentage(label: string, val: unknown): number {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    throw new Error(`${label} deve estar entre 0% e 100%.`);
  }
  return num;
}

export const ingredientTechnicalService = {
  /**
   * Busca todos os perfis técnicos cadastrados.
   */
  async getAllProfiles(): Promise<IngredientTechnicalProfile[]> {
    const { data, error } = await supabase
      .from('ingredient_technical_profiles')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Erro ao buscar perfis técnicos:', error);
      throw error;
    }

    return (data || []).map(mapProfileRow);
  },

  /**
   * Busca perfil técnico de um ingrediente específico.
   */
  async getProfileByIngredientId(
    ingredientId: string
  ): Promise<IngredientTechnicalProfile | null> {
    const { data, error } = await supabase
      .from('ingredient_technical_profiles')
      .select('*')
      .eq('ingredient_id', ingredientId)
      .maybeSingle();

    if (error) {
      console.error(`Erro ao buscar perfil do ingrediente ${ingredientId}:`, error);
      throw error;
    }

    if (!data) return null;
    return mapProfileRow(data);
  },

  /**
   * Salva ou atualiza a ficha técnica do ingrediente com validação estrita.
   */
  async saveProfile(
    profile: Partial<IngredientTechnicalProfile> & { ingredient_id: string }
  ): Promise<IngredientTechnicalProfile> {
    const isMix = profile.is_mix_ingredient ?? true;

    const waterPct = validatePercentage('Água %', profile.water_pct);
    const totalSolidsPct = validatePercentage('Sólidos Totais %', profile.total_solids_pct);
    const fatPct = validatePercentage('Gordura %', profile.fat_pct);
    const msnfPct = validatePercentage('ESDL %', profile.msnf_pct);
    const lactosePct = validatePercentage('Lactose %', profile.lactose_pct);
    const sucrosePct = validatePercentage('Sacarose %', profile.sucrose_pct);
    const otherSugarsPct = validatePercentage('Outros Açúcares %', profile.other_sugars_pct);

    const podFactor = Number(profile.pod_factor ?? 0);
    const pacFactor = Number(profile.pac_factor ?? 0);
    if (!Number.isFinite(podFactor) || podFactor < 0) {
      throw new Error('Fator POD inválido.');
    }
    if (!Number.isFinite(pacFactor) || pacFactor < 0) {
      throw new Error('Fator PAC inválido.');
    }

    let densityValue: number | null = null;
    if (profile.density_g_ml !== null && profile.density_g_ml !== undefined) {
      const d = Number(profile.density_g_ml);
      if (!Number.isFinite(d) || d <= 0) {
        throw new Error('A densidade (g/ml) deve ser maior que zero ou deixada em branco.');
      }
      densityValue = Number(d.toFixed(4));
    }

    const payload = {
      ingredient_id: profile.ingredient_id,
      water_pct: waterPct,
      total_solids_pct: totalSolidsPct,
      fat_pct: fatPct,
      msnf_pct: msnfPct,
      lactose_pct: lactosePct,
      sucrose_pct: sucrosePct,
      other_sugars_pct: otherSugarsPct,
      pod_factor: podFactor,
      pac_factor: pacFactor,
      density_g_ml: densityValue,
      is_mix_ingredient: isMix,
      data_status: profile.data_status ?? 'ESTIMATED',
      effective_pac_mode: profile.effective_pac_mode ?? 'BY_COMPONENTS',
      manufacturer: profile.manufacturer?.trim() || null,
      brand_product_name: profile.brand_product_name?.trim() || null,
      validated_by: profile.validated_by || null,
      validated_at: profile.validated_at || null,
      source: profile.source?.trim() || null,
      notes: profile.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('ingredient_technical_profiles')
      .upsert(payload, { onConflict: 'ingredient_id' })
      .select()
      .single();

    if (error) {
      console.error('Erro ao salvar perfil técnico:', error);
      throw new Error(error.message || 'Falha ao salvar perfil técnico.');
    }

    return mapProfileRow(data);
  },

  /**
   * Busca todos os ingredientes ativos combinados com seus perfis técnicos.
   */
  async getIngredientsWithProfiles() {
    const { data: ingredients, error: errIng } = await supabase
      .from('ingredients')
      .select(`
        id,
        name,
        unit,
        cost_per_unit,
        current_stock,
        min_stock,
        is_active,
        category:category_id(id, name)
      `)
      .eq('is_active', true)
      .order('name');

    if (errIng) {
      console.error('Erro ao buscar ingredientes:', errIng);
      throw errIng;
    }

    const profiles = await this.getAllProfiles();
    const profileMap = new Map<string, IngredientTechnicalProfile>();
    profiles.forEach((p) => profileMap.set(p.ingredient_id, p));

    return (ingredients || []).map((ing: any) => ({
      ...ing,
      profile: profileMap.get(ing.id) || null,
    }));
  },
};
