import { describe, it, expect } from 'vitest';
import {
  parsePtBrNumber,
  convertQuantityUnit,
  calculateItemCost,
  calculateFormulation,
  diagnoseRecipe,
} from '../services/formulationEngine';
import type { FormulationIngredientItem, IngredientTechnicalProfile } from '../types';

const makeProfile = (
  overrides: Partial<IngredientTechnicalProfile> = {}
): IngredientTechnicalProfile => ({
  id: 'prof-1',
  ingredient_id: 'ing-1',
  density_g_ml: null,
  fat_pct: 0,
  msnf_pct: 0,
  lactose_pct: 0,
  sucrose_pct: 0,
  other_sugars_pct: 0,
  total_solids_pct: 0,
  water_pct: 0,
  pod_factor: 0,
  pac_factor: 0,
  effective_pac_mode: 'BY_COMPONENTS',
  is_mix_ingredient: true,
  data_status: 'CONFIRMED',
  ...overrides,
});

describe('formulationEngine', () => {
  it('parses pt-BR numbers strictly and rejects negatives/garbage', () => {
    expect(parsePtBrNumber('1.250,5')).toBe(1250.5);
    expect(parsePtBrNumber('0,75')).toBe(0.75);
    expect(parsePtBrNumber('10')).toBe(10);
    expect(parsePtBrNumber('-5')).toBeNull();
    expect(parsePtBrNumber('')).toBeNull();
    expect(parsePtBrNumber('abc')).toBeNull();
  });

  it('requires positive density when converting between mass and volume', () => {
    const blocked = convertQuantityUnit(1, 'L', 'kg', null);
    expect(blocked.error).toBeDefined();
    expect(blocked.value).toBe(0);

    const allowed = convertQuantityUnit(1, 'L', 'kg', 1.03);
    expect(allowed.error).toBeUndefined();
    expect(allowed.value).toBeCloseTo(1.03, 4);
  });

  it('calculates proportional item cost using baseUnit and density', () => {
    // 500 ml milk (density 1.03 g/ml => 515 g => 0.515 kg) at R$ 6.00/kg
    const cost = calculateItemCost(500, 'ml', 'kg', 6.0, 1.03);
    expect(cost).toBeCloseTo(3.09, 2);

    // Same unit family: 250 g of sugar at R$ 5.00/kg => R$ 1.25
    expect(calculateItemCost(250, 'g', 'kg', 5.0)).toBeCloseTo(1.25, 4);
  });

  it('uses lactose PAC = 1.00 and preserves PAC/POD = 0 without falling back to 1', () => {
    const items: FormulationIngredientItem[] = [
      {
        ingredientId: 'milk-powder',
        ingredientName: 'Leite em Pó Desnatado',
        quantity: 1000,
        unit: 'g',
        baseUnit: 'kg',
        costPerUnit: 30,
        profile: makeProfile({
          msnf_pct: 96,
          lactose_pct: 50,
          total_solids_pct: 96,
          water_pct: 4,
          effective_pac_mode: 'BY_COMPONENTS',
        }),
      },
      {
        ingredientId: 'oil',
        ingredientName: 'Gordura Neutra',
        quantity: 1000,
        unit: 'g',
        baseUnit: 'kg',
        costPerUnit: 20,
        profile: makeProfile({
          fat_pct: 100,
          other_sugars_pct: 0,
          total_solids_pct: 100,
          pod_factor: 0,
          pac_factor: 0,
          effective_pac_mode: 'DIRECT_FACTOR',
        }),
      },
    ];

    const metrics = calculateFormulation(items, 2000);
    // 1000g milk powder (50% lactose => 500g lactose, POD 0.16 => 80, PAC 1.00 => 500)
    // 1000g fat (DIRECT_FACTOR pod=0, pac=0 => 0)
    // Over 2000g total: POD = (100/2000)*80 = 4.00, PAC = (100/2000)*500 = 25.00
    expect(metrics.pod).toBeCloseTo(4.0, 2);
    expect(metrics.pac).toBeCloseTo(25.0, 2);
  });

  it('preserves high direct PAC values (> 5, e.g. NaCl 5.85) without dividing by 100', () => {
    const items: FormulationIngredientItem[] = [
      {
        ingredientId: 'salt',
        ingredientName: 'Sal Refinado',
        quantity: 10,
        unit: 'g',
        baseUnit: 'kg',
        costPerUnit: 4,
        profile: makeProfile({
          total_solids_pct: 100,
          pod_factor: 0,
          pac_factor: 5.85,
          effective_pac_mode: 'DIRECT_FACTOR',
        }),
      },
      {
        ingredientId: 'water',
        ingredientName: 'Água Filtrada',
        quantity: 990,
        unit: 'g',
        baseUnit: 'kg',
        costPerUnit: 0.1,
        profile: makeProfile({
          water_pct: 100,
          pod_factor: 0,
          pac_factor: 0,
          effective_pac_mode: 'DIRECT_FACTOR',
        }),
      },
    ];

    const metrics = calculateFormulation(items, 1000);
    // 10g * 5.85 * (100/1000) = 5.85 (would be 0.06 if wrongly divided by 100!)
    expect(metrics.pac).toBeCloseTo(5.85, 2);
  });

  it('marks diagnostics as PENDING whenever hasDataError is true', () => {
    const items: FormulationIngredientItem[] = [
      {
        ingredientId: 'milk-no-density',
        ingredientName: 'Leite Integral',
        quantity: 2,
        unit: 'L',
        baseUnit: 'L',
        costPerUnit: 5,
        profile: makeProfile({
          density_g_ml: null,
          fat_pct: 3.2,
          msnf_pct: 8.8,
          water_pct: 88,
        }),
      },
    ];

    const metrics = calculateFormulation(items, 2000);
    expect(metrics.hasDataError).toBe(true);
    expect(metrics.isCalculationComplete).toBe(false);

    const diagnostics = diagnoseRecipe(metrics, {
      targetWeightG: 2000,
      fatPct: { target: 8, tolerance: 2 },
      pod: { target: 16, tolerance: 2 },
      pac: { target: 22, tolerance: 2 },
    });

    expect(diagnostics.length).toBeGreaterThan(0);
    expect(diagnostics.every((d) => d.status === 'PENDING')).toBe(true);
  });
});
