import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  orderService,
  ProductRow,
  CategoryRow,
  ContainerRow,
  PricingRuleRow,
  TerminalRow,
  SaleItemPayload,
  PaymentPayload,
  FinalizeSaleResult,
} from '../services/orderService';
import {
  cashRegisterService,
  CashRegisterSessionRow,
} from '../services/cashRegisterService';
import { useAuth } from '../contexts/AuthContext';
import { calculateScoopPricing, calculateWeightPricing } from '../lib/posPricing';

export interface CartItemUI {
  id: string;
  productId: string;
  productName: string;
  saleType: 'UNIT' | 'WEIGHT' | 'SCOOP';
  unitPrice: number;
  unitCompositePrice: number;
  quantity: number;
  containerId?: string | null;
  containerName?: string | null;
  containerPrice?: number;
  tareWeight?: number;
  grossWeight?: number;
  netWeight?: number;
  selectedFlavors?: string[];
  toppings?: string[];
  notes?: string;
  subtotal: number;
}

export function usePOS() {
  const { user } = useAuth();

  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [containers, setContainers] = useState<ContainerRow[]>([]);
  const [pricingRules, setPricingRules] = useState<PricingRuleRow[]>([]);
  const [terminals, setTerminals] = useState<TerminalRow[]>([]);
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<CartItemUI[]>([]);
  const [discount, setDiscountState] = useState<number>(0);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(true);
  const [isProcessingSale, setIsProcessingSale] = useState(false);
  const [activeTerminalId, setActiveTerminalId] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<CashRegisterSessionRow | null>(null);
  const [lastSaleResult, setLastSaleResult] = useState<FinalizeSaleResult | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const initializedDefaultsRef = useRef(false);
  const isSubmittingRef = useRef(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  const activeCashierId = user?.id ?? null;
  const operatorName = user?.name ?? 'Operador';

  const activeTerminal = useMemo(
    () => terminals.find((t) => t.id === activeTerminalId) ?? null,
    [terminals, activeTerminalId]
  );
  const activeTerminalCode = activeTerminal?.code ?? 'CAIXA-01';

  const checkActiveSession = useCallback(async (terminalId: string | null) => {
    if (!terminalId) {
      setActiveSession(null);
      return;
    }
    try {
      const session = await cashRegisterService.getCurrentSession(terminalId);
      setActiveSession(session);
    } catch (err) {
      console.error('Erro ao verificar sessão de caixa:', err);
    }
  }, []);

  const loadCatalog = useCallback(async () => {
    try {
      setIsLoadingCatalog(true);
      setCatalogError(null);
      const [cats, prods, conts, loadedTerminals, rules] = await Promise.all([
        orderService.getCategories(),
        orderService.getProducts(),
        orderService.getContainers(),
        orderService.getTerminals(),
        orderService.getPricingRules(),
      ]);

      setCategories(cats);
      setProducts(prods);
      setContainers(conts);
      setTerminals(loadedTerminals);
      setPricingRules(rules);

      if (!initializedDefaultsRef.current && loadedTerminals.length > 0) {
        initializedDefaultsRef.current = true;
        setActiveTerminalId(loadedTerminals[0].id);
      }
    } catch (err: any) {
      console.error('Falha ao carregar catálogo PDV:', err);
      setCatalogError(err.message || 'Erro ao conectar com catálogo do Supabase');
    } finally {
      setIsLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    if (activeTerminalId) {
      void checkActiveSession(activeTerminalId);
    } else {
      setActiveSession(null);
    }
  }, [activeTerminalId, checkActiveSession]);

  const availableFlavors = useMemo(
    () => products.filter((p) => p.is_flavor === true),
    [products]
  );

  const scoopContainers = useMemo(
    () => containers.filter((c) => c.sale_type === 'SCOOP'),
    [containers]
  );

  const weightContainers = useMemo(
    () => containers.filter((c) => c.sale_type === 'WEIGHT'),
    [containers]
  );

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchesCategory = activeCategoryId ? p.category_id === activeCategoryId : true;
      const matchesSearch =
        searchQuery.trim() === '' ||
        p.name.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [products, activeCategoryId, searchQuery]);

  const setDiscount = useCallback((value: number) => {
    idempotencyKeyRef.current = null;
    setDiscountState(Number.isFinite(value) && value >= 0 ? Number(value.toFixed(2)) : 0);
  }, []);

  const addUnitProduct = useCallback((product: ProductRow) => {
    idempotencyKeyRef.current = null;
    const tempId = `unit-${product.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const unitPrice = Number(product.price);

    setCart((prev) => {
      const existingIndex = prev.findIndex(
        (item) => item.productId === product.id && item.saleType === 'UNIT'
      );
      if (existingIndex >= 0) {
        const updated = [...prev];
        const item = updated[existingIndex];
        const newQty = item.quantity + 1;
        updated[existingIndex] = {
          ...item,
          quantity: newQty,
          subtotal: Number((item.unitCompositePrice * newQty).toFixed(2)),
        };
        return updated;
      }

      return [
        ...prev,
        {
          id: tempId,
          productId: product.id,
          productName: product.name,
          saleType: 'UNIT',
          unitPrice,
          unitCompositePrice: unitPrice,
          quantity: 1,
          subtotal: unitPrice,
        },
      ];
    });
  }, []);

  const addScoopItem = useCallback(
    (
      baseProduct: ProductRow,
      container: ContainerRow,
      selectedFlavors: string[],
      notes?: string
    ) => {
      idempotencyKeyRef.current = null;
      const tempId = `scoop-${container.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const pricing = calculateScoopPricing({
        baseProduct,
        container,
        selectedFlavors,
        availableFlavors,
        pricingRules,
      });

      const cleanNotes = notes?.trim() || undefined;

      const newItem: CartItemUI = {
        id: tempId,
        productId: baseProduct.id,
        productName: `${container.name} (${pricing.scoopCount} ${pricing.scoopCount > 1 ? 'bolas' : 'bola'})`,
        saleType: 'SCOOP',
        unitPrice: Number(baseProduct.price),
        unitCompositePrice: pricing.unitCompositePrice,
        quantity: 1,
        containerId: container.id,
        containerName: container.name,
        containerPrice: pricing.containerPrice,
        selectedFlavors,
        notes: cleanNotes,
        subtotal: pricing.unitCompositePrice,
      };

      setCart((prev) => [...prev, newItem]);
    },
    [availableFlavors, pricingRules]
  );

  const addWeightItem = useCallback(
    (
      product: ProductRow,
      container: ContainerRow,
      grossWeightKg: number,
      notes?: string
    ) => {
      idempotencyKeyRef.current = null;
      const tempId = `weight-${product.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const pricing = calculateWeightPricing({
        product,
        container,
        grossWeightKg,
      });

      const cleanNotes = notes?.trim() || undefined;

      const newItem: CartItemUI = {
        id: tempId,
        productId: product.id,
        productName: `${product.name} [${container.name}]`,
        saleType: 'WEIGHT',
        unitPrice: pricing.pricePerKg,
        unitCompositePrice: pricing.subtotal,
        quantity: 1,
        containerId: container.id,
        containerName: container.name,
        containerPrice: pricing.containerPrice,
        tareWeight: pricing.tareWeightKg,
        grossWeight: grossWeightKg,
        netWeight: pricing.netWeightKg,
        notes: cleanNotes,
        subtotal: pricing.subtotal,
      };

      setCart((prev) => [...prev, newItem]);
    },
    []
  );

  const updateItemQuantity = useCallback((cartItemId: string, delta: number) => {
    idempotencyKeyRef.current = null;
    setCart((prev) =>
      prev.map((item) => {
        if (item.id !== cartItemId) return item;
        if (item.saleType === 'WEIGHT') return item;
        const newQty = Math.max(1, item.quantity + delta);
        const subtotal = Number((item.unitCompositePrice * newQty).toFixed(2));
        return {
          ...item,
          quantity: newQty,
          subtotal,
        };
      })
    );
  }, []);

  const removeCartItem = useCallback((cartItemId: string) => {
    idempotencyKeyRef.current = null;
    setCart((prev) => prev.filter((item) => item.id !== cartItemId));
  }, []);

  const clearCart = useCallback(() => {
    idempotencyKeyRef.current = null;
    setCart([]);
    setDiscountState(0);
    setLastSaleResult(null);
  }, []);

  const subtotal = useMemo(
    () => Number(cart.reduce((acc, item) => acc + item.subtotal, 0).toFixed(2)),
    [cart]
  );

  const total = useMemo(
    () => Math.max(0, Number((subtotal - discount).toFixed(2))),
    [subtotal, discount]
  );

  const finalizeSale = useCallback(
    async (payments: PaymentPayload[]): Promise<FinalizeSaleResult> => {
      if (isSubmittingRef.current) {
        throw new Error('Uma venda já está sendo processada. Aguarde.');
      }
      if (cart.length === 0) {
        throw new Error('O carrinho está vazio.');
      }
      if (!activeSession?.id) {
        throw new Error('Abra o caixa antes de finalizar vendas.');
      }
      if (!activeTerminalId) {
        throw new Error('Nenhum terminal selecionado.');
      }

      isSubmittingRef.current = true;
      setIsProcessingSale(true);

      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? `pos-${crypto.randomUUID()}`
            : `pos-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;
      }

      try {
        const itemsPayload: SaleItemPayload[] = cart.map((item) => ({
          product_id: item.productId,
          quantity: item.quantity,
          sale_type: item.saleType,
          container_id: item.containerId || null,
          gross_weight: item.grossWeight || null,
          tare_weight: item.tareWeight || null,
          net_weight: item.netWeight || null,
          options: item.selectedFlavors
            ? { flavors: item.selectedFlavors, notes: item.notes }
            : null,
          notes: item.notes || null,
        }));

        const payload = {
          session_id: activeSession.id,
          terminal_id: activeTerminalId,
          employee_id: activeCashierId,
          customer_id: null,
          discount,
          idempotency_key: idempotencyKeyRef.current,
          items: itemsPayload,
          payments,
        };

        const result = await orderService.finalizeSale(payload);
        idempotencyKeyRef.current = null;
        setLastSaleResult(result);
        setCart([]);
        setDiscountState(0);
        return result;
      } catch (err: any) {
        console.error('Erro ao finalizar venda no PDV:', err);
        throw err;
      } finally {
        isSubmittingRef.current = false;
        setIsProcessingSale(false);
      }
    },
    [cart, discount, activeTerminalId, activeCashierId, activeSession]
  );

  return {
    categories,
    products,
    containers,
    pricingRules,
    terminals,
    scoopContainers,
    weightContainers,
    availableFlavors,
    activeCategoryId,
    setActiveCategoryId,
    searchQuery,
    setSearchQuery,
    filteredProducts,
    cart,
    subtotal,
    discount,
    setDiscount,
    total,
    addUnitProduct,
    addScoopItem,
    addWeightItem,
    updateItemQuantity,
    removeCartItem,
    clearCart,
    finalizeSale,
    isLoadingCatalog,
    isProcessingSale,
    catalogError,
    activeTerminalId,
    setActiveTerminalId,
    activeTerminalCode,
    activeCashierId,
    operatorName,
    activeSession,
    refreshSession: () => checkActiveSession(activeTerminalId),
    lastSaleResult,
    refreshCatalog: loadCatalog,
  };
}
