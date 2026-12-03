import React, { useState, useEffect, useCallback } from 'react';
import Layout from '../components/Layout';
import {
  reportService,
  SalesReportSummary,
  TopProductMetric,
  PaymentBreakdown,
  RecentOrderSummary,
} from '../services/reportService';
import { downloadCsv } from '../lib/csvExport';
import {
  Calendar,
  CreditCard,
  ShoppingBag,
  RefreshCw,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';

function getTodayBRT(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

function getMonthStartBRT(): string {
  const today = getTodayBRT();
  return `${today.slice(0, 8)}01`;
}

function getDaysAgoBRT(days: number): string {
  const now = new Date();
  const target = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(target);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

const Reports: React.FC = () => {
  const [startDate, setStartDate] = useState<string>(() => getMonthStartBRT());
  const [endDate, setEndDate] = useState<string>(() => getTodayBRT());

  const [summary, setSummary] = useState<SalesReportSummary>({
    todaySalesTotal: 0,
    todayOrdersCount: 0,
    averageTicket: 0,
    totalProductsSold: 0,
    monthSalesTotal: 0,
    periodSalesTotal: 0,
    periodOrdersCount: 0,
    periodAverageTicket: 0,
    periodProductsSold: 0,
    startDate: getMonthStartBRT(),
    endDate: getTodayBRT(),
  });
  const [topProducts, setTopProducts] = useState<TopProductMetric[]>([]);
  const [payments, setPayments] = useState<PaymentBreakdown[]>([]);
  const [recentOrders, setRecentOrders] = useState<RecentOrderSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; type: 'error' | 'success' } | null>(null);

  const loadReportData = useCallback(async (customStart?: string, customEnd?: string) => {
    const effectiveStart = customStart ?? startDate;
    const effectiveEnd = customEnd ?? endDate;

    try {
      setIsLoading(true);
      setStatusMsg(null);
      const report = await reportService.getSalesReport({
        startDate: effectiveStart,
        endDate: effectiveEnd,
        topLimit: 10,
        recentLimit: 25,
      });

      setSummary(report.summary);
      setTopProducts(report.topProducts);
      setPayments(report.paymentBreakdown);
      setRecentOrders(report.recentOrders);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao gerar relatórios.';
      setStatusMsg({ text: msg, type: 'error' });
      console.error('Erro ao gerar relatórios:', err);
    } finally {
      setIsLoading(false);
    }
  }, [startDate, endDate]);

  useEffect(() => {
    void loadReportData();
  }, [loadReportData]);

  const applyPreset = (preset: 'today' | '7days' | 'month') => {
    const today = getTodayBRT();
    const newStart =
      preset === 'today' ? today : preset === '7days' ? getDaysAgoBRT(6) : getMonthStartBRT();
    setStartDate(newStart);
    setEndDate(today);
    void loadReportData(newStart, today);
  };

  const handleExportCSV = async () => {
    try {
      setIsExporting(true);
      setStatusMsg(null);
      const allOrders = await reportService.getOrdersForExport(startDate, endDate);

      if (allOrders.length === 0) {
        setStatusMsg({ text: 'Nenhum pedido encontrado no período para exportar.', type: 'error' });
        return;
      }

      const headers = ['Pedido', 'Data e Hora (BRT)', 'Operador', 'Terminal', 'Pagamento', 'Itens', 'Total (R$)'];
      const rows = allOrders.map((o) => [
        o.orderNumber,
        new Date(o.orderDate).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
        o.employeeName || 'Operador',
        o.terminalCode || 'PDV',
        o.paymentMethod || 'OUTRO',
        o.itemCount,
        o.total.toFixed(2).replace('.', ','),
      ]);

      downloadCsv(`relatorio-vendas-${startDate}-a-${endDate}.csv`, headers, rows);
      setStatusMsg({
        text: `Exportação concluída: ${allOrders.length} pedidos exportados com segurança.`,
        type: 'success',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao exportar CSV.';
      setStatusMsg({ text: msg, type: 'error' });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <Layout>
      <div className="p-6 md:p-8 h-full space-y-6 max-w-7xl mx-auto overflow-y-auto">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black text-gray-900 dark:text-white tracking-tight">
              Relatórios & Análise Comercial
            </h1>
            <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">
              Desempenho de vendas, auditoria de pagamentos e ranking de faturamento por período.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => void loadReportData()}
              disabled={isLoading}
              className="flex items-center gap-2 px-4 h-10 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-surface-dark hover:bg-gray-50 dark:hover:bg-gray-800 text-sm font-bold transition-all shadow-sm cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`size-4 ${isLoading ? 'animate-spin text-primary' : ''}`} />
              <span>Atualizar</span>
            </button>

            <button
              onClick={() => void handleExportCSV()}
              disabled={isExporting || isLoading}
              className="flex items-center gap-2 px-5 h-10 rounded-xl bg-primary text-[#0d1b14] hover:bg-opacity-90 text-sm font-black transition-all shadow-sm cursor-pointer active:scale-95 disabled:opacity-50"
            >
              <FileSpreadsheet className="size-4" />
              <span>{isExporting ? 'Exportando...' : 'Exportar CSV'}</span>
            </button>
          </div>
        </div>

        {/* Filtro de Período */}
        <div className="p-4 rounded-2xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-gray-800 shadow-sm flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1">
                Data Inicial
              </label>
              <input
                type="date"
                value={startDate}
                max={endDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-surface-dark text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1">
                Data Final
              </label>
              <input
                type="date"
                value={endDate}
                min={startDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-surface-dark text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-primary focus:outline-none"
              />
            </div>

            <button
              onClick={() => void loadReportData()}
              disabled={isLoading}
              className="flex items-center gap-2 px-4 h-10 rounded-xl bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-xs font-bold hover:opacity-90 cursor-pointer"
            >
              <Calendar className="size-3.5" />
              <span>Aplicar</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => applyPreset('today')}
              className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() => applyPreset('7days')}
              className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"
            >
              7 dias
            </button>
            <button
              type="button"
              onClick={() => applyPreset('month')}
              className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"
            >
              Mês Atual
            </button>
          </div>
        </div>

        {/* Feedback Banner */}
        {statusMsg && (
          <div
            className={`flex items-center gap-2.5 p-3.5 rounded-xl text-xs font-bold border ${
              statusMsg.type === 'error'
                ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800'
                : 'bg-green-50 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-300 dark:border-green-800'
            }`}
          >
            {statusMsg.type === 'error' ? (
              <AlertCircle className="size-4 shrink-0" />
            ) : (
              <CheckCircle2 className="size-4 shrink-0" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        {/* Resumo de Desempenho (100% consistente com o período filtrado) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-gray-800 shadow-sm">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-400">
              Faturamento do Período
            </span>
            <span className="text-3xl font-black text-primary block mt-2">
              R$ {summary.periodSalesTotal.toFixed(2).replace('.', ',')}
            </span>
            <span className="text-xs text-gray-400 mt-1 block">
              De {startDate.split('-').reverse().join('/')} até {endDate.split('-').reverse().join('/')}
            </span>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-gray-800 shadow-sm">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-400">
              Pedidos no Período
            </span>
            <span className="text-3xl font-black text-gray-900 dark:text-white block mt-2">
              {summary.periodOrdersCount}
            </span>
            <span className="text-xs text-gray-400 mt-1 block">
              {summary.periodProductsSold} itens vendidos (cancelados excluídos)
            </span>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-gray-800 shadow-sm">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-400">
              Ticket Médio do Período
            </span>
            <span className="text-3xl font-black text-green-600 dark:text-green-400 block mt-2">
              R$ {summary.periodAverageTicket.toFixed(2).replace('.', ',')}
            </span>
            <span className="text-xs text-gray-400 mt-1 block">
              Receita média por pedido concluído
            </span>
          </div>
        </div>

        {/* Relatório por Forma de Pagamento e Ranking */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-6 rounded-2xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-gray-800 shadow-sm">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
              <CreditCard className="size-5 text-primary" />
              <span>Recebimento Líquido por Pagamento</span>
            </h3>

            {payments.length === 0 ? (
              <div className="py-8 text-center text-gray-400 text-sm">
                Nenhum pagamento registrado no período.
              </div>
            ) : (
              <div className="space-y-3">
                {payments.map((p) => (
                  <div
                    key={p.method}
                    className="flex items-center justify-between p-3.5 rounded-xl border border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/20"
                  >
                    <div>
                      <span className="font-bold text-sm text-gray-900 dark:text-white block">
                        {p.method}
                      </span>
                      <span className="text-xs text-gray-400">
                        {p.count} transações ({p.percentage}%)
                      </span>
                    </div>
                    <span className="font-extrabold text-base text-primary">
                      R$ {p.totalAmount.toFixed(2).replace('.', ',')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Ranking Top Produtos */}
          <div className="p-6 rounded-2xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-gray-800 shadow-sm">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
              <ShoppingBag className="size-5 text-primary" />
              <span>Top Produtos e Sabores Vendidos</span>
            </h3>

            {topProducts.length === 0 ? (
              <div className="py-8 text-center text-gray-400 text-sm">
                Nenhum produto computado no período.
              </div>
            ) : (
              <div className="space-y-3">
                {topProducts.map((p, idx) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between p-3 rounded-xl border border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/20"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="size-6 rounded-md bg-primary/20 text-primary font-black text-xs flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <div>
                        <span className="font-bold text-sm text-gray-900 dark:text-white block">
                          {p.name}
                        </span>
                        <span className="text-xs text-gray-400">
                          {p.totalQuantity} unidades
                        </span>
                      </div>
                    </div>
                    <span className="font-black text-sm text-gray-900 dark:text-white">
                      R$ {p.totalRevenue.toFixed(2).replace('.', ',')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Tabela de Pedidos do Período */}
        <div className="bg-white dark:bg-surface-dark rounded-2xl border border-gray-200 dark:border-gray-800 overflow-hidden shadow-sm">
          <div className="p-5 border-b border-gray-100 dark:border-gray-800 flex justify-between items-center">
            <h3 className="font-bold text-base text-gray-900 dark:text-white">
              Últimos Pedidos do Período
            </h3>
            <span className="text-xs font-semibold text-gray-400">
              {recentOrders.length} exibidos (use "Exportar CSV" para baixar todos do período)
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 dark:bg-surface-dark/90 text-xs font-bold text-gray-500 uppercase border-b border-gray-100 dark:border-gray-800">
                <tr>
                  <th className="px-6 py-4">Número do Pedido</th>
                  <th className="px-6 py-4">Data e Hora</th>
                  <th className="px-6 py-4">Operador de Caixa</th>
                  <th className="px-6 py-4">Terminal</th>
                  <th className="px-6 py-4 text-right">Valor Final</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800 font-medium">
                {recentOrders.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-gray-400">
                      Nenhum pedido registrado no período selecionado.
                    </td>
                  </tr>
                ) : (
                  recentOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-gray-50/50 dark:hover:bg-gray-800/30">
                      <td className="px-6 py-4 font-black text-gray-900 dark:text-white">
                        {o.orderNumber}
                      </td>
                      <td className="px-6 py-4 text-xs text-gray-500">
                        {new Date(o.orderDate).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}
                      </td>
                      <td className="px-6 py-4 text-gray-700 dark:text-gray-300">
                        {o.employeeName}
                      </td>
                      <td className="px-6 py-4 text-xs">
                        <span className="px-2 py-0.5 rounded bg-primary/20 text-primary font-bold">
                          {o.terminalCode}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right font-black text-primary">
                        R$ {o.total.toFixed(2).replace('.', ',')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Layout>
  );
};

export default Reports;
