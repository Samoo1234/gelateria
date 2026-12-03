import { ContainerRow, PricingRuleRow, ProductRow } from '../services/orderService';

/**
 * Parses a BRL currency input string strictly (e.g., "1.200,50", "12,50", "12.50", "1.200").
 * Returns null for empty or invalid/negative strings.
 */
export function parseBRLCurrency(raw: string): number | null {
  const cleaned = raw.replace(/R\$/gi, '').replace(/\s+/g, '').trim();
  if (!cleaned) return null;
  if (cleaned.startsWith('-')) return null;

  let normalized: string;

  if (cleaned.includes(',') && cleaned.includes('.')) {
    // Expect strict pt-BR thousands dot + comma decimal (e.g., 1.200,50)
    if (!/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(cleaned)) {
      return null;
    }
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    if (!/^\d+(,\d{1,2})?$/.test(cleaned)) {
      return null;
    }
    normalized = cleaned.replace(',', '.');
  } else if (cleaned.includes('.')) {
    // Allow "12.5" / "12.50" as decimal, or "1.200" / "1.200.000" as pt-BR thousands
    if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
      normalized = cleaned.replace(/\./g, '');
    } else if (/^\d+\.\d{1,2}$/.test(cleaned)) {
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

  return Number(parsed.toFixed(2));
}

export function formatBRL(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toFixed(2).replace('.', ',');
}

export function toCents(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100);
}

export interface ScoopPricingInput {
  baseProduct: ProductRow;
  container: ContainerRow | null;
  selectedFlavors: string[];
  availableFlavors: ProductRow[];
  pricingRules: PricingRuleRow[];
}

export interface ScoopPricingResult {
  scoopCount: number;
  basePrice: number;
  containerPrice: number;
  premiumTotal: number;
  unitCompositePrice: number;
}

/**
 * Mirrors the server-side pricing logic in PostgreSQL RPC `finalize_sale`.
 */
export function calculateScoopPricing({
  baseProduct,
  container,
  selectedFlavors,
  availableFlavors,
  pricingRules,
}: ScoopPricingInput): ScoopPricingResult {
  const containerPrice = Number(container?.price || 0);
  const scoopCount = selectedFlavors.length;

  if (scoopCount === 0) {
    return {
      scoopCount: 0,
      basePrice: 0,
      containerPrice,
      premiumTotal: 0,
      unitCompositePrice: 0,
    };
  }

  const matchingRule = pricingRules
    .filter(
      (rule) =>
        rule.is_active &&
        rule.sale_type === 'SCOOP' &&
        rule.scoop_count === scoopCount &&
        (rule.container_id === null || rule.container_id === (container?.id ?? null)) &&
        (rule.product_id === null || rule.product_id === baseProduct.id)
    )
    .sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0))[0];

  const basePrice = matchingRule
    ? Number(Number(matchingRule.base_price).toFixed(2))
    : Number((scoopCount * Number(baseProduct.price)).toFixed(2));

  const premiumTotal = selectedFlavors.reduce((acc, flavorKey) => {
    const flavorProd = availableFlavors.find(
      (f) => f.name === flavorKey || f.id === flavorKey
    );
    if (!flavorProd?.is_premium) return acc;
    const surcharge = Number(flavorProd.premium_surcharge || 0);
    return surcharge > 0 ? acc + surcharge : acc;
  }, 0);

  const unitCompositePrice = Number((basePrice + containerPrice + premiumTotal).toFixed(2));

  return {
    scoopCount,
    basePrice,
    containerPrice,
    premiumTotal: Number(premiumTotal.toFixed(2)),
    unitCompositePrice,
  };
}

export interface WeightPricingInput {
  product: ProductRow;
  container: ContainerRow | null;
  grossWeightKg: number;
}

export interface WeightPricingResult {
  tareWeightKg: number;
  netWeightKg: number;
  containerPrice: number;
  pricePerKg: number;
  subtotal: number;
}

/**
 * Mirrors the server-side weight calculation in PostgreSQL RPC `finalize_sale`.
 */
export function calculateWeightPricing({
  product,
  container,
  grossWeightKg,
}: WeightPricingInput): WeightPricingResult {
  const tareWeightKg = Number(container?.tare_weight || 0);
  const safeGross = Number.isFinite(grossWeightKg) && grossWeightKg > 0 ? grossWeightKg : 0;
  const netWeightKg = Math.max(0, Number((safeGross - tareWeightKg).toFixed(3)));
  const containerPrice = Number(container?.price || 0);
  const pricePerKg = Number(product.price);
  const subtotal =
    netWeightKg > 0
      ? Number(((netWeightKg * pricePerKg) + containerPrice).toFixed(2))
      : 0;

  return {
    tareWeightKg,
    netWeightKg,
    containerPrice,
    pricePerKg,
    subtotal,
  };
}
