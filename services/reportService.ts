import { supabase } from '../lib/supabase';

export interface DashboardSummary {
  todaySalesTotal: number;
  todayOrdersCount: number;
  averageTicket: number;
  totalProductsSold: number;
  monthSalesTotal: number;
}

export interface SalesReportSummary extends DashboardSummary {
  periodSalesTotal: number;
  periodOrdersCount: number;
  periodAverageTicket: number;
  periodProductsSold: number;
  startDate: string;
  endDate: string;
}

export interface TopProductMetric {
  id: string;
  name: string;
  totalQuantity: number;
  totalRevenue: number;
}

export interface PaymentBreakdown {
  method: string;
  totalAmount: number;
  count: number;
  percentage: number;
}

export interface RecentOrderSummary {
  id: string;
  orderNumber: string;
  orderDate: string;
  total: number;
  paymentMethod?: string;
  status?: string;
  employeeName?: string;
  terminalCode?: string;
  itemCount: number;
}

export interface SalesReportData {
  summary: SalesReportSummary;
  topProducts: TopProductMetric[];
  paymentBreakdown: PaymentBreakdown[];
  recentOrders: RecentOrderSummary[];
}

export interface SalesReportParams {
  startDate?: string;
  endDate?: string;
  topLimit?: number;
  recentLimit?: number;
}

const PAYMENT_LABELS: Record<string, string> = {
  DINHEIRO: 'Dinheiro',
  PIX: 'PIX',
  CARTAO_DEBITO: 'Cartão de Débito',
  CARTAO_CREDITO: 'Cartão de Crédito',
  VALE_REFEICAO: 'Vale Refeição',
  OUTRO: 'Outro',
};

interface RpcOrderItem {
  id?: string;
  orderNumber?: string;
  total?: number;
  paymentMethod?: string;
  status?: string;
  createdAt?: string;
  employeeName?: string;
  terminalCode?: string;
  itemCount?: number;
}

function mapRecentOrder(o: RpcOrderItem): RecentOrderSummary {
  return {
    id: String(o.id ?? ''),
    orderNumber: String(o.orderNumber ?? ''),
    orderDate: String(o.createdAt ?? ''),
    total: Number(Number(o.total ?? 0).toFixed(2)),
    paymentMethod: o.paymentMethod ?? 'OUTRO',
    status: o.status ?? 'Delivered',
    employeeName: o.employeeName || 'Operador',
    terminalCode: o.terminalCode || 'PDV',
    itemCount: Number(o.itemCount ?? 0),
  };
}

export const reportService = {
  /**
   * Consulta completa agregada em SQL (fuso America/Sao_Paulo, sem cancelados, desconta troco)
   */
  async getSalesReport(params?: SalesReportParams): Promise<SalesReportData> {
    const { data, error } = await supabase.rpc('get_sales_report', {
      p_start_date: params?.startDate || undefined,
      p_end_date: params?.endDate || undefined,
      p_top_limit: params?.topLimit ?? 10,
      p_recent_limit: params?.recentLimit ?? 25,
    });

    if (error) {
      throw new Error(error.message || 'Falha ao carregar relatório de vendas.');
    }

    const payload = (data && typeof data === 'object' ? data : {}) as {
      summary?: Partial<SalesReportSummary>;
      topProducts?: Array<{
        productId?: string;
        productName?: string;
        quantitySold?: number;
        totalRevenue?: number;
      }>;
      paymentBreakdown?: Array<{
        method?: string;
        count?: number;
        total?: number;
        percentage?: number;
      }>;
      recentOrders?: RpcOrderItem[];
    };

    const rawSummary = payload.summary ?? {};
    const summary: SalesReportSummary = {
      todaySalesTotal: Number(Number(rawSummary.todaySalesTotal ?? 0).toFixed(2)),
      todayOrdersCount: Number(rawSummary.todayOrdersCount ?? 0),
      averageTicket: Number(Number(rawSummary.averageTicket ?? 0).toFixed(2)),
      totalProductsSold: Number(rawSummary.totalProductsSold ?? 0),
      monthSalesTotal: Number(Number(rawSummary.monthSalesTotal ?? 0).toFixed(2)),
      periodSalesTotal: Number(Number(rawSummary.periodSalesTotal ?? 0).toFixed(2)),
      periodOrdersCount: Number(rawSummary.periodOrdersCount ?? 0),
      periodAverageTicket: Number(Number(rawSummary.periodAverageTicket ?? 0).toFixed(2)),
      periodProductsSold: Number(rawSummary.periodProductsSold ?? 0),
      startDate: String(rawSummary.startDate ?? ''),
      endDate: String(rawSummary.endDate ?? ''),
    };

    const topProducts: TopProductMetric[] = Array.isArray(payload.topProducts)
      ? payload.topProducts.map((item) => ({
          id: String(item.productId ?? 'unknown'),
          name: String(item.productName ?? 'Produto Removido'),
          totalQuantity: Number(item.quantitySold ?? 0),
          totalRevenue: Number(Number(item.totalRevenue ?? 0).toFixed(2)),
        }))
      : [];

    const paymentBreakdown: PaymentBreakdown[] = Array.isArray(payload.paymentBreakdown)
      ? payload.paymentBreakdown.map((item) => {
          const code = String(item.method ?? 'OUTRO').toUpperCase();
          return {
            method: PAYMENT_LABELS[code] || code,
            totalAmount: Number(Number(item.total ?? 0).toFixed(2)),
            count: Number(item.count ?? 0),
            percentage: Number(item.percentage ?? 0),
          };
        })
      : [];

    const recentOrders: RecentOrderSummary[] = Array.isArray(payload.recentOrders)
      ? payload.recentOrders.map(mapRecentOrder)
      : [];

    return {
      summary,
      topProducts,
      paymentBreakdown,
      recentOrders,
    };
  },

  /**
   * Exporta todos os pedidos válidos do período (até 5000 linhas) para CSV
   */
  async getOrdersForExport(startDate?: string, endDate?: string): Promise<RecentOrderSummary[]> {
    const { data, error } = await supabase.rpc('get_orders_for_export', {
      p_start_date: startDate || undefined,
      p_end_date: endDate || undefined,
    });

    if (error) {
      throw new Error(error.message || 'Falha ao exportar pedidos do período.');
    }

    return Array.isArray(data) ? (data as RpcOrderItem[]).map(mapRecentOrder) : [];
  },

  async getDashboardSummary(): Promise<DashboardSummary> {
    const report = await this.getSalesReport({ topLimit: 5, recentLimit: 10 });
    return report.summary;
  },

  async getTopSellingProducts(limit: number = 5): Promise<TopProductMetric[]> {
    const report = await this.getSalesReport({ topLimit: limit, recentLimit: 1 });
    return report.topProducts;
  },

  async getPaymentBreakdown(): Promise<PaymentBreakdown[]> {
    const report = await this.getSalesReport({ topLimit: 1, recentLimit: 1 });
    return report.paymentBreakdown;
  },

  async getRecentOrders(limit: number = 10): Promise<RecentOrderSummary[]> {
    const report = await this.getSalesReport({ topLimit: 1, recentLimit: limit });
    return report.recentOrders;
  },
};
