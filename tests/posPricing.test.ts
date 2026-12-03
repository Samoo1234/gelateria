import { describe, it, expect } from 'vitest';
import {
  parseBRLCurrency,
  formatBRL,
  toCents,
  calculateScoopPricing,
  calculateWeightPricing,
} from '../lib/posPricing';
import type { ContainerRow, PricingRuleRow, ProductRow } from '../services/orderService';

const makeProduct = (overrides: Partial<ProductRow> = {}): ProductRow => ({
  id: 'prod-1',
  name: 'Sorvete Teste',
  price: 10,
  sale_type: 'SCOOP',
  is_active: true,
  is_flavor: true,
  is_premium: false,
  premium_surcharge: 0,
  category_id: null,
  description: null,
  image_url: null,
  stock_trackable: false,
  created_at: null,
  updated_at: null,
  ...overrides,
});

const makeContainer = (overrides: Partial<ContainerRow> = {}): ContainerRow => ({
  id: 'cont-1',
  name: 'Cascão Artesanal',
  sale_type: 'SCOOP',
  price: 3.5,
  tare_weight: 0.025,
  scoop_capacity: 3,
  is_active: true,
  created_at: null,
  updated_at: null,
  ...overrides,
});

const makeRule = (overrides: Partial<PricingRuleRow> = {}): PricingRuleRow => ({
  id: 'rule-1',
  sale_type: 'SCOOP',
  scoop_count: 2,
  base_price: 17,
  priority: 10,
  is_active: true,
  container_id: null,
  product_id: null,
  ...overrides,
});

describe('posPricing', () => {
  describe('parseBRLCurrency & formatBRL & toCents', () => {
    it('parses pt-BR strings strictly including thousands and decimals', () => {
      expect(parseBRLCurrency('12,50')).toBe(12.5);
      expect(parseBRLCurrency('R$ 1.250,90')).toBe(1250.9);
      expect(parseBRLCurrency('1.200')).toBe(1200);
      expect(parseBRLCurrency('15.75')).toBe(15.75);
      expect(parseBRLCurrency('0')).toBe(0);
    });

    it('rejects empty, negative, or malformed currency strings', () => {
      expect(parseBRLCurrency('')).toBeNull();
      expect(parseBRLCurrency('   ')).toBeNull();
      expect(parseBRLCurrency('-10,00')).toBeNull();
      expect(parseBRLCurrency('12,345')).toBeNull();
      expect(parseBRLCurrency('abc')).toBeNull();
    });

    it('formats BRL and converts to integer cents without float drift', () => {
      expect(formatBRL(12.5)).toBe('12,50');
      expect(toCents(19.99)).toBe(1999);
      expect(toCents(0.1 + 0.2)).toBe(30);
    });
  });

  describe('calculateScoopPricing', () => {
    it('applies progressive pricing rule, container fee, and premium flavor surcharges', () => {
      const baseProduct = makeProduct({ id: 'base-1', price: 10 });
      const container = makeContainer({ id: 'cont-1', price: 3.5 });
      const availableFlavors = [
        makeProduct({ id: 'f1', name: 'Baunilha', is_premium: false, premium_surcharge: 0 }),
        makeProduct({ id: 'f2', name: 'Pistache', is_premium: true, premium_surcharge: 4 }),
      ];
      const pricingRules = [
        makeRule({ id: 'r1', scoop_count: 2, base_price: 17, priority: 5 }),
        makeRule({
          id: 'r2',
          scoop_count: 2,
          base_price: 16,
          priority: 20,
          container_id: 'cont-1',
        }),
      ];

      const result = calculateScoopPricing({
        baseProduct,
        container,
        selectedFlavors: ['Baunilha', 'Pistache'],
        availableFlavors,
        pricingRules,
      });

      expect(result.scoopCount).toBe(2);
      expect(result.basePrice).toBe(16);
      expect(result.containerPrice).toBe(3.5);
      expect(result.premiumTotal).toBe(4);
      expect(result.unitCompositePrice).toBe(23.5);
    });

    it('falls back to unit baseProduct price * scoopCount when no rule matches', () => {
      const result = calculateScoopPricing({
        baseProduct: makeProduct({ price: 9.5 }),
        container: null,
        selectedFlavors: ['Chocolate', 'Morango'],
        availableFlavors: [],
        pricingRules: [],
      });

      expect(result.basePrice).toBe(19);
      expect(result.unitCompositePrice).toBe(19);
    });
  });

  describe('calculateWeightPricing', () => {
    it('subtracts container tare weight and adds container price cleanly', () => {
      const product = makeProduct({ id: 'w1', sale_type: 'WEIGHT', price: 80 });
      const container = makeContainer({ id: 'c-pot', tare_weight: 0.03, price: 2 });

      const result = calculateWeightPricing({
        product,
        container,
        grossWeightKg: 0.28,
      });

      expect(result.tareWeightKg).toBe(0.03);
      expect(result.netWeightKg).toBe(0.25);
      expect(result.subtotal).toBe(22);
    });

    it('returns zero netWeight and zero subtotal when gross weight <= tare', () => {
      const product = makeProduct({ id: 'w1', sale_type: 'WEIGHT', price: 80 });
      const container = makeContainer({ id: 'c-pot', tare_weight: 0.05, price: 2 });

      const result = calculateWeightPricing({
        product,
        container,
        grossWeightKg: 0.04,
      });

      expect(result.netWeightKg).toBe(0);
      expect(result.subtotal).toBe(0);
    });
  });
});
