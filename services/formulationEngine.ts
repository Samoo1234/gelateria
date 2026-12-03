import {
  UnitType,
  FormulationIngredientItem,
  FormulationCalculatedMetrics,
  FormulationTargets,
  TargetDiagnostic,
  PricingMetrics,
  IngredientTechnicalProfile,
} from '../types';

function finiteOrZero(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

function finiteOrUndefined(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const num = Number(value);
  return Number.isFinite(num) ? num : undefined;
}

/**
 * Faz o parse estrito de números em pt-BR (suporta milhares com "." e decimais com "," ou "." até 6 casas).
 * Rejeita valores negativos, vazios, NaN ou malformados.
 */
export function parsePtBrNumber(raw: string): number | null {
  const cleaned = raw.replace(/\s+/g, '').trim();
  if (!cleaned || cleaned.startsWith('-')) return null;

  let normalized: string;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    if (!/^\d{1,3}(\.\d{3})+(,\d{1,6})?$/.test(cleaned)) {
      return null;
    }
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    if (!/^\d+(,\d{1,6})?$/.test(cleaned)) {
      return null;
    }
    normalized = cleaned.replace(',', '.');
  } else if (cleaned.includes('.')) {
    if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
      normalized = cleaned.replace(/\./g, '');
    } else if (/^\d+\.\d{1,6}$/.test(cleaned)) {
      normalized = cleaned;
    } else {
      return null;
    }
  } else {
    if (!/^\d+$/.test(cleaned)) {
      return null;
    }
    normalized = cleaned;
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return null;
  }

  return parsed;
}

/**
 * Normaliza e extrai de forma resiliente a ficha técnica do ingrediente,
 * suportando tanto objeto { ... } quanto array [ { ... } ] retornados pelo PostgREST Supabase.
 */
export function extractTechnicalProfile(raw: any): IngredientTechnicalProfile | null {
  if (!raw) return null;
  if (Array.isArray(raw)) {
    return raw.length > 0 && raw[0] ? (raw[0] as IngredientTechnicalProfile) : null;
  }
  if (typeof raw === 'object') {
    return raw as IngredientTechnicalProfile;
  }
  return null;
}

/**
 * Converte qualquer quantidade de uma unidade para outra, exigindo densidade (> 0)
 * exclusivamente quando houver conversão entre massa (kg/g) e volume (L/ml).
 */
export function convertQuantityUnit(
  quantity: number,
  fromUnit: UnitType,
  toUnit: UnitType,
  densityGPerMl?: number | null
): { value: number; error?: string } {
  if (!Number.isFinite(quantity) || quantity < 0) {
    return { value: 0, error: 'Quantidade inválida ou negativa.' };
  }

  if (fromUnit === toUnit) {
    return { value: quantity };
  }

  const isFromMass = fromUnit === 'kg' || fromUnit === 'g';
  const isToMass = toUnit === 'kg' || toUnit === 'g';
  const isFromVol = fromUnit === 'L' || fromUnit === 'ml';
  const isToVol = toUnit === 'L' || toUnit === 'ml';

  if (isFromMass && isToMass) {
    const grams = fromUnit === 'kg' ? quantity * 1000 : quantity;
    return { value: toUnit === 'kg' ? grams / 1000 : grams };
  }

  if (isFromVol && isToVol) {
    const ml = fromUnit === 'L' ? quantity * 1000 : quantity;
    return { value: toUnit === 'L' ? ml / 1000 : ml };
  }

  const validDensity =
    densityGPerMl !== null &&
    densityGPerMl !== undefined &&
    Number.isFinite(Number(densityGPerMl)) &&
    Number(densityGPerMl) > 0
      ? Number(densityGPerMl)
      : null;

  if (isFromVol && isToMass) {
    if (!validDensity) {
      return {
        value: 0,
        error: `Densidade válida (> 0) obrigatória para converter ${fromUnit} em ${toUnit}.`,
      };
    }
    const ml = fromUnit === 'L' ? quantity * 1000 : quantity;
    const grams = ml * validDensity;
    return { value: toUnit === 'kg' ? grams / 1000 : grams };
  }

  if (isFromMass && isToVol) {
    if (!validDensity) {
      return {
        value: 0,
        error: `Densidade válida (> 0) obrigatória para converter ${fromUnit} em ${toUnit}.`,
      };
    }
    const grams = fromUnit === 'kg' ? quantity * 1000 : quantity;
    const ml = grams / validDensity;
    return { value: toUnit === 'L' ? ml / 1000 : ml };
  }

  return {
    value: 0,
    error: `Conversão incompatível entre "${fromUnit}" e "${toUnit}".`,
  };
}

/**
 * Calcula o custo proporcional do item convertendo para a unidade base de compra/estoque do ingrediente.
 */
export function calculateItemCost(
  quantity: number,
  itemUnit: UnitType,
  baseUnit: UnitType | undefined,
  costPerUnit: number,
  densityGPerMl?: number | null
): number {
  if (
    !Number.isFinite(quantity) ||
    !Number.isFinite(costPerUnit) ||
    quantity < 0 ||
    costPerUnit < 0
  ) {
    return 0;
  }

  if (baseUnit) {
    const { value, error } = convertQuantityUnit(quantity, itemUnit, baseUnit, densityGPerMl);
    if (error) return 0;
    return Number((value * costPerUnit).toFixed(4));
  }

  if (itemUnit === 'g' || itemUnit === 'ml') {
    return Number(((quantity / 1000) * costPerUnit).toFixed(4));
  }

  return Number((quantity * costPerUnit).toFixed(4));
}

/**
 * Converte qualquer quantidade e unidade para gramas internamente com validação estrita.
 * Litros (L) e Mililitros (ml) SÓ podem ser convertidos se houver densidade válida (g/ml).
 * Nunca assume densidade 1.0 silenciosamente para líquidos.
 */
export function normalizeMassInGrams(
  quantity: number,
  unit: UnitType,
  densityGPerMl?: number | null
): { grams: number; error?: string; isPending?: boolean } {
  if (!Number.isFinite(quantity) || quantity < 0) {
    return { grams: 0, error: 'Quantidade inválida ou negativa.' };
  }

  switch (unit) {
    case 'g':
      return { grams: quantity };
    case 'kg':
      return { grams: quantity * 1000 };
    case 'ml': {
      if (!densityGPerMl || !Number.isFinite(densityGPerMl) || densityGPerMl <= 0) {
        return {
          grams: 0,
          error: 'Conversão de mililitros (ml) para massa requer densidade válida (> 0).',
          isPending: true,
        };
      }
      return { grams: quantity * densityGPerMl };
    }
    case 'L': {
      if (!densityGPerMl || !Number.isFinite(densityGPerMl) || densityGPerMl <= 0) {
        return {
          grams: 0,
          error: 'Conversão de Litros (L) para massa requer densidade válida (> 0).',
          isPending: true,
        };
      }
      return { grams: quantity * 1000 * densityGPerMl };
    }
    case 'un':
      return {
        grams: 0,
        error: 'Unidade "un" (descartável/embalagem) não possui massa contínua no mix técnico.',
      };
    default:
      return { grams: 0, error: `Unidade desconhecida: ${unit}` };
  }
}

/**
 * Converte gramas para a unidade de exibição original do ingrediente.
 * Para volumes (L e ml), exige densidade estritamente válida sem fallback implícito.
 */
export function convertGramsToUnit(
  grams: number,
  unit: UnitType,
  densityGPerMl?: number | null
): number {
  if (!Number.isFinite(grams) || grams < 0) {
    return 0;
  }

  switch (unit) {
    case 'g':
      return Number(grams.toFixed(3));
    case 'kg':
      return Number((grams / 1000).toFixed(3));
    case 'ml': {
      if (!densityGPerMl || !Number.isFinite(densityGPerMl) || densityGPerMl <= 0) {
        throw new Error('Conversão de gramas para mililitros (ml) requer densidade válida (> 0).');
      }
      return Number((grams / densityGPerMl).toFixed(3));
    }
    case 'L': {
      if (!densityGPerMl || !Number.isFinite(densityGPerMl) || densityGPerMl <= 0) {
        throw new Error('Conversão de gramas para Litros (L) requer densidade válida (> 0).');
      }
      return Number((grams / (1000 * densityGPerMl)).toFixed(6));
    }
    case 'un':
      return Math.round(grams);
  }
}

/**
 * Motor central de formulação técnica pura de sorvetes, açaí e picolés.
 */
export function calculateFormulation(
  items: FormulationIngredientItem[],
  targetWeightG: number = 10000
): FormulationCalculatedMetrics {
  let totalMassG = 0;
  let totalFatG = 0;
  let totalMsnfG = 0;
  let totalLactoseG = 0;
  let totalSucroseG = 0;
  let totalOtherSugarsG = 0;
  let totalSolidsG = 0;
  let totalWaterG = 0;
  let weightedPodSum = 0;
  let weightedPacSum = 0;
  let costTotal = 0;

  const missingFactors: { ingredientName: string; missingProperties: string[] }[] = [];
  const dataErrors: string[] = [];

  for (const item of items) {
    const prof = extractTechnicalProfile(item.profile);

    // Itens que não entram no mix (ex: casquinha, copo, colher, palito) não entram na calda
    if (prof && prof.is_mix_ingredient === false) {
      continue;
    }

    if (!prof) {
      const err = `Ficha técnica ausente para o ingrediente "${item.ingredientName}".`;
      dataErrors.push(err);
      missingFactors.push({
        ingredientName: item.ingredientName,
        missingProperties: ['Ficha técnica completa não cadastrada ou não vinculada'],
      });
      continue;
    }

    const isLiquid = item.unit === 'L' || item.unit === 'ml';
    const density = finiteOrUndefined(prof.density_g_ml);

    if (isLiquid && (!density || density <= 0)) {
      const err = `Densidade ausente ou inválida para o líquido "${item.ingredientName}". Conversão para massa bloqueada.`;
      dataErrors.push(err);
      missingFactors.push({
        ingredientName: item.ingredientName,
        missingProperties: [
          'Densidade ausente ou inválida para conversão de volume (L/ml) em massa (g)',
        ],
      });
      continue;
    }

    const { grams, error, isPending } = normalizeMassInGrams(item.quantity, item.unit, density);

    if (error || isPending || grams <= 0) {
      const err = `Quantidade ou conversão inválida para "${item.ingredientName}": ${
        error || 'Massa menor ou igual a zero.'
      }`;
      dataErrors.push(err);
      missingFactors.push({
        ingredientName: item.ingredientName,
        missingProperties: [error || 'Conversão pendente'],
      });
      continue;
    }

    totalMassG += grams;

    const itemCost = calculateItemCost(
      item.quantity,
      item.unit,
      item.baseUnit,
      finiteOrZero(item.costPerUnit),
      density
    );
    costTotal += itemCost;

    const missing: string[] = [];

    if (prof.data_status === 'MISSING') {
      missing.push('Propriedades físico-químicas marcadas como ausentes');
    }

    const fatPctVal = finiteOrZero(prof.fat_pct);
    const msnfPctVal = finiteOrZero(prof.msnf_pct);
    const lactosePctVal = finiteOrZero(prof.lactose_pct);
    const sucrosePctVal = finiteOrZero(prof.sucrose_pct);
    const otherSugarsPctVal = finiteOrZero(prof.other_sugars_pct);
    const waterPctVal = finiteOrZero(prof.water_pct);
    const totalSolidsPctVal = finiteOrZero(prof.total_solids_pct);

    const fatG = grams * (fatPctVal / 100);
    const msnfG = grams * (msnfPctVal / 100);
    const lactoseG = grams * (lactosePctVal / 100);
    const sucroseG = grams * (sucrosePctVal / 100);
    const otherSugarsG = grams * (otherSugarsPctVal / 100);
    const waterG = grams * (waterPctVal / 100);

    let solidsG = grams * (totalSolidsPctVal / 100);
    if (solidsG === 0 && (fatG > 0 || msnfG > 0 || sucroseG > 0 || otherSugarsG > 0)) {
      solidsG = fatG + msnfG + sucroseG + otherSugarsG;
    }

    totalFatG += fatG;
    totalMsnfG += msnfG;
    totalLactoseG += lactoseG;
    totalSucroseG += sucroseG;
    totalOtherSugarsG += otherSugarsG;
    totalSolidsG += solidsG;
    totalWaterG += waterG;

    const rawPod = finiteOrUndefined(prof.pod_factor);
    const rawPac = finiteOrUndefined(prof.pac_factor);
    const podFactor = rawPod ?? 0;
    const pacFactor = rawPac ?? 0;

    if (otherSugarsG > 0 && rawPac === undefined && rawPod === undefined && prof.data_status !== 'CONFIRMED') {
      missing.push('Fatores POD/PAC não especificados para outros açúcares');
    }

    if (missing.length > 0) {
      missingFactors.push({
        ingredientName: item.ingredientName,
        missingProperties: missing,
      });
    }

    // CÁLCULO FÍSICO DE POD E PAC
    if (prof.effective_pac_mode === 'DIRECT_FACTOR') {
      weightedPodSum += grams * podFactor;
      weightedPacSum += grams * pacFactor;
    } else {
      const lactosePodFactor = 0.16;
      const otherPodFactor = rawPod !== undefined ? rawPod : 1.00;
      const ingredientPod =
        sucroseG * 1.00 + lactoseG * lactosePodFactor + otherSugarsG * otherPodFactor;
      weightedPodSum += ingredientPod;

      // PAC da lactose em solução equivale a 1.00 (mesma massa molar da sacarose: 342,3 g/mol)
      const lactosePacFactor = 1.00;
      const otherPacFactor = rawPac !== undefined ? rawPac : 1.00;
      const ingredientPac =
        sucroseG * 1.00 + lactoseG * lactosePacFactor + otherSugarsG * otherPacFactor;
      weightedPacSum += ingredientPac;
    }
  }

  const totalSugarG = totalSucroseG + totalOtherSugarsG;

  const fatPct = totalMassG > 0 ? (totalFatG / totalMassG) * 100 : 0;
  const msnfPct = totalMassG > 0 ? (totalMsnfG / totalMassG) * 100 : 0;
  const sugarPct = totalMassG > 0 ? (totalSugarG / totalMassG) * 100 : 0;
  const totalSolidsPct = totalMassG > 0 ? (totalSolidsG / totalMassG) * 100 : 0;
  const waterPct = totalMassG > 0 ? (totalWaterG / totalMassG) * 100 : 0;

  const pod = totalMassG > 0 ? (100 / totalMassG) * weightedPodSum : 0;
  const pac = totalMassG > 0 ? (100 / totalMassG) * weightedPacSum : 0;

  const costPerKg = totalMassG > 0 ? costTotal / (totalMassG / 1000) : 0;

  const hasDataError = dataErrors.length > 0;
  const hasPendingFactors = missingFactors.length > 0 || hasDataError;
  const isCalculationComplete = !hasDataError;
  const isBalanced =
    isCalculationComplete &&
    Number.isFinite(targetWeightG) &&
    Math.abs(totalMassG - targetWeightG) <= 5 &&
    !hasPendingFactors;

  return {
    totalMassG: Number(totalMassG.toFixed(3)),
    totalFatG: Number(totalFatG.toFixed(3)),
    fatPct: Number(fatPct.toFixed(2)),
    totalMsnfG: Number(totalMsnfG.toFixed(3)),
    msnfPct: Number(msnfPct.toFixed(2)),
    totalSugarG: Number(totalSugarG.toFixed(3)),
    sugarPct: Number(sugarPct.toFixed(2)),
    totalSolidsG: Number(totalSolidsG.toFixed(3)),
    totalSolidsPct: Number(totalSolidsPct.toFixed(2)),
    waterPct: Number(waterPct.toFixed(2)),
    pod: Number(pod.toFixed(2)),
    pac: Number(pac.toFixed(2)),
    costTotal: Number(costTotal.toFixed(2)),
    costPerKg: Number(costPerKg.toFixed(2)),
    missingFactors,
    isBalanced,
    isProductionEligible: isBalanced && !hasPendingFactors && !hasDataError,
    hasPendingFactors,
    hasDataError,
    dataErrors,
    isCalculationComplete,
  };
}

/**
 * Calcula dinamicamente a quantidade do ingrediente de fechamento (Água ou Leite).
 */
export function calculateClosingIngredient(
  items: FormulationIngredientItem[],
  targetWeightG: number,
  closingIngredientId: string
): {
  closingQuantity: number;
  closingGrams: number;
  updatedItems: FormulationIngredientItem[];
  error?: string;
} {
  if (!Number.isFinite(targetWeightG) || targetWeightG <= 0) {
    return {
      closingQuantity: 0,
      closingGrams: 0,
      updatedItems: items,
      error: 'Peso-alvo da batelada deve ser maior que zero.',
    };
  }

  const closingItemIndex = items.findIndex((i) => i.ingredientId === closingIngredientId);
  if (closingItemIndex === -1) {
    return {
      closingQuantity: 0,
      closingGrams: 0,
      updatedItems: items,
      error: 'Ingrediente de fechamento não encontrado na receita.',
    };
  }

  const closingItem = items[closingItemIndex];
  const closingProfile = extractTechnicalProfile(closingItem.profile);
  const isLiquid = closingItem.unit === 'L' || closingItem.unit === 'ml';
  const density = finiteOrUndefined(closingProfile?.density_g_ml);

  if (isLiquid && (!density || density <= 0)) {
    return {
      closingQuantity: 0,
      closingGrams: 0,
      updatedItems: items,
      error: 'O ingrediente de fechamento líquido requer densidade cadastrada válida (g/ml).',
    };
  }

  let sumOtherGrams = 0;
  for (let idx = 0; idx < items.length; idx++) {
    if (idx === closingItemIndex) continue;
    const it = items[idx];
    const itProfile = extractTechnicalProfile(it.profile);
    if (itProfile && itProfile.is_mix_ingredient === false) continue;

    const itLiquid = it.unit === 'L' || it.unit === 'ml';
    const itDensity = finiteOrUndefined(itProfile?.density_g_ml);
    if (itLiquid && (!itDensity || itDensity <= 0)) {
      return {
        closingQuantity: 0,
        closingGrams: 0,
        updatedItems: items,
        error: `O ingrediente "${it.ingredientName}" não possui densidade cadastrada para conversão precisa da massa.`,
      };
    }

    const { grams, error } = normalizeMassInGrams(it.quantity, it.unit, itDensity);
    if (error) {
      return {
        closingQuantity: 0,
        closingGrams: 0,
        updatedItems: items,
        error: `Erro ao normalizar ${it.ingredientName}: ${error}`,
      };
    }
    sumOtherGrams += grams;
  }

  const remainingGrams = targetWeightG - sumOtherGrams;

  if (remainingGrams < 0) {
    return {
      closingQuantity: 0,
      closingGrams: 0,
      updatedItems: items,
      error: `Os ingredientes inseridos (${(sumOtherGrams / 1000).toFixed(
        3
      )} kg) já ultrapassam o peso-alvo (${(targetWeightG / 1000).toFixed(
        3
      )} kg). Reduza os outros insumos.`,
    };
  }

  const closingQuantity = convertGramsToUnit(remainingGrams, closingItem.unit, density);

  const updatedItems = items.map((it, idx) => {
    if (idx === closingItemIndex) {
      return {
        ...it,
        quantity: closingQuantity,
        isClosingIngredient: true,
      };
    }
    return {
      ...it,
      isClosingIngredient: false,
    };
  });

  return {
    closingQuantity,
    closingGrams: remainingGrams,
    updatedItems,
  };
}

/**
 * Diagnóstico comparativo entre os valores calculados da fórmula e as metas desejadas.
 */
export function diagnoseRecipe(
  metrics: FormulationCalculatedMetrics,
  targets: FormulationTargets
): TargetDiagnostic[] {
  const diagnostics: TargetDiagnostic[] = [];
  const dataIncomplete = Boolean(metrics.hasDataError || !metrics.isCalculationComplete);

  const checkParam = (
    parameter: string,
    actual: number,
    targetConfig?: { target: number; tolerance: number }
  ) => {
    if (!targetConfig) return;
    const { target, tolerance } = targetConfig;
    const deviation = Number((actual - target).toFixed(2));
    const isWithinTolerance = !dataIncomplete && Math.abs(deviation) <= tolerance;

    let status: 'OPTIMAL' | 'ACCEPTABLE' | 'OUT_OF_BOUNDS' | 'PENDING' = 'OUT_OF_BOUNDS';

    const hasMissingForParam = metrics.missingFactors.some((f) =>
      f.missingProperties.some((p) => {
        const pLower = p.toLowerCase();
        if (
          parameter.includes('POD') &&
          (pLower.includes('pod') || pLower.includes('ausentes'))
        ) {
          return true;
        }
        if (
          parameter.includes('PAC') &&
          (pLower.includes('pac') || pLower.includes('ausentes'))
        ) {
          return true;
        }
        if (parameter.includes('Gordura') && pLower.includes('gordura')) return true;
        return false;
      })
    );

    if (dataIncomplete || hasMissingForParam) {
      status = 'PENDING';
    } else if (Math.abs(deviation) <= tolerance * 0.5) {
      status = 'OPTIMAL';
    } else if (isWithinTolerance) {
      status = 'ACCEPTABLE';
    }

    diagnostics.push({
      parameter,
      target,
      actual,
      deviation,
      tolerance,
      isWithinTolerance,
      status,
    });
  };

  // Verificação da Massa Alvo
  const massDeviation = Number(((metrics.totalMassG - targets.targetWeightG) / 1000).toFixed(3));
  const massWithinTolerance =
    !dataIncomplete && Math.abs(metrics.totalMassG - targets.targetWeightG) <= 5;
  diagnostics.push({
    parameter: 'Massa Total (kg)',
    target: Number((targets.targetWeightG / 1000).toFixed(3)),
    actual: Number((metrics.totalMassG / 1000).toFixed(3)),
    deviation: massDeviation,
    tolerance: 0.005,
    isWithinTolerance: massWithinTolerance,
    status: dataIncomplete ? 'PENDING' : massWithinTolerance ? 'OPTIMAL' : 'OUT_OF_BOUNDS',
  });

  checkParam('Gordura (%)', metrics.fatPct, targets.fatPct);
  checkParam('ESDL (%)', metrics.msnfPct, targets.msnfPct);
  checkParam('Açúcares (%)', metrics.sugarPct, targets.sugarPct);
  checkParam('Sólidos Totais (%)', metrics.totalSolidsPct, targets.totalSolidsPct);
  checkParam('POD (Poder Edulcorante)', metrics.pod, targets.pod);
  checkParam('PAC (Poder Anticongelante)', metrics.pac, targets.pac);

  return diagnostics;
}

/**
 * Cálculos rigorosos de precificação financeira.
 */
export function calculatePricingMetrics(cost: number, price: number): PricingMetrics {
  const validCost = Math.max(0, finiteOrZero(cost));
  const validPrice = Math.max(0, finiteOrZero(price));

  const profit = validPrice - validCost;
  const multiplier = validCost > 0 ? Number((validPrice / validCost).toFixed(2)) : 0;
  const markupPct = validCost > 0 ? Number(((profit / validCost) * 100).toFixed(1)) : 0;
  const marginPct = validPrice > 0 ? Number(((profit / validPrice) * 100).toFixed(1)) : 0;

  return {
    cost: Number(validCost.toFixed(2)),
    price: Number(validPrice.toFixed(2)),
    multiplier,
    markupPct,
    marginPct,
    profit: Number(profit.toFixed(2)),
  };
}

/**
 * Formatação inequívoca de quantidade e estoque em português brasileiro.
 */
export function formatPtBrStock(
  quantity: number,
  unit: string,
  forceDecimals: boolean = false
): string {
  const num = Number(quantity || 0);
  const safe = Number.isFinite(num) ? num : 0;
  const formatted = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: forceDecimals ? 3 : safe % 1 === 0 ? 0 : 3,
    maximumFractionDigits: 3,
  }).format(safe);

  return `${formatted} ${unit}`;
}
