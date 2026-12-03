import React, { useState, useEffect } from 'react';
import { productionService, ProductionBatchRow } from '../services/productionService';
import { useAuth } from '../contexts/AuthContext';

interface CompleteBatchModalProps {
  isOpen: boolean;
  batch: ProductionBatchRow | null;
  onClose: () => void;
  onCompleted: () => void;
}

const CompleteBatchModal: React.FC<CompleteBatchModalProps> = ({
  isOpen,
  batch,
  onClose,
  onCompleted,
}) => {
  const { user } = useAuth();
  const hasLinkedProduct = Boolean(batch?.product_id || batch?.recipes?.product_id);

  const [producedQuantity, setProducedQuantity] = useState<number>(batch?.planned_quantity || 5);
  const [lossQuantity, setLossQuantity] = useState<number>(0);
  const [tubsCount, setTubsCount] = useState<number>(hasLinkedProduct ? 1 : 0);
  const [notes, setNotes] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && batch) {
      const plannedQty = Number(batch.planned_quantity || 5);
      const canCreateTubs = Boolean(batch.product_id || batch.recipes?.product_id);
      setProducedQuantity(plannedQty);
      setLossQuantity(0);
      setTubsCount(canCreateTubs ? Math.max(1, Math.round(plannedQty / 5)) : 0);
      setNotes('');
      setError(null);
    }
  }, [isOpen, batch]);

  if (!isOpen || !batch) return null;

  const planned = Number(batch.planned_quantity || 1);
  const safeProduced = Number.isFinite(producedQuantity) ? producedQuantity : 0;
  const safeLoss = Number.isFinite(lossQuantity) ? lossQuantity : 0;
  const safeTubs = hasLinkedProduct && Number.isFinite(tubsCount) ? Math.max(0, tubsCount) : 0;

  const efficiency = planned > 0 ? ((safeProduced / planned) * 100).toFixed(1) : '100';
  const weightPerTub = safeTubs > 0 ? (safeProduced / safeTubs).toFixed(2) : '0';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(safeProduced) || safeProduced <= 0) {
      setError('A quantidade produzida deve ser maior que zero.');
      return;
    }
    if (!Number.isFinite(safeLoss) || safeLoss < 0) {
      setError('A perda não pode ser negativa.');
      return;
    }
    if (safeTubs < 0 || safeTubs > 20) {
      setError('A quantidade de cubas deve estar entre 0 e 20.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      await productionService.completeBatchWithTubs({
        batchId: batch.id,
        batchCode: batch.batch_code,
        recipeId: batch.recipe_id,
        productId: batch.product_id || batch.recipes?.product_id || null,
        producedQuantity: safeProduced,
        lossQuantity: safeLoss,
        employeeId: user?.id || null,
        tubsCount: hasLinkedProduct ? safeTubs : 0,
        notes: notes.trim() || `Produção concluída por ${user?.name || 'Operador'}`,
      });

      onCompleted();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Falha ao concluir lote.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
    >
      <div className="relative w-full max-w-xl rounded-3xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-6 sm:p-8 shadow-2xl">
        <div className="flex items-center justify-between pb-4 border-b border-gray-100 dark:border-white/5">
          <div className="flex items-center gap-3">
            <div className="size-11 rounded-2xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <span className="material-symbols-outlined text-2xl">check_circle</span>
            </div>
            <div>
              <h3 className="text-xl font-bold text-gray-900 dark:text-white font-display">
                Concluir Ordem de Produção
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 font-mono">
                {batch.batch_code} • {batch.recipes?.name || 'Gelato Artesanal'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="size-8 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/5 transition-colors disabled:opacity-40"
          >
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>

        {error && (
          <div className="mt-4 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/30 flex items-center gap-2 text-red-600 dark:text-red-400 text-xs">
            <span className="material-symbols-outlined text-base">error</span>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          {/* Métricas de Pesagem */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-2xl bg-gray-50 dark:bg-black/20 border border-gray-200 dark:border-white/10">
              <span className="text-[11px] text-gray-500 font-semibold block">
                Volume Planejado
              </span>
              <span className="text-lg font-black text-gray-700 dark:text-gray-300 font-mono">
                {planned} kg
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-800/30">
              <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold block">
                Rendimento Efetivo
              </span>
              <span className="text-lg font-black text-emerald-600 dark:text-emerald-400 font-mono">
                {efficiency}%
              </span>
            </div>

            <div className="col-span-2 sm:col-span-1 p-3 rounded-2xl bg-gray-50 dark:bg-black/20 border border-gray-200 dark:border-white/10">
              <span className="text-[11px] text-gray-500 font-semibold block">
                Peso Médio / Cuba
              </span>
              <span className="text-lg font-black text-gray-900 dark:text-white font-mono">
                {safeTubs > 0 ? `${weightPerTub} kg` : '—'}
              </span>
            </div>
          </div>

          {/* Inputs de Pesagem Real e Perdas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Peso Real Produzido (kg) *
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.05"
                  min="0.1"
                  value={Number.isFinite(producedQuantity) ? producedQuantity : ''}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    setProducedQuantity(Number.isFinite(v) ? v : 0);
                  }}
                  className="w-full h-11 pl-3 pr-10 rounded-xl bg-gray-50 dark:bg-black/20 border border-gray-200 dark:border-white/10 text-sm font-bold text-gray-900 dark:text-white focus:ring-2 focus:ring-primary outline-none"
                  required
                />
                <span className="absolute right-3 top-3 text-xs font-bold text-gray-400">KG</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Perdas / Descarte na Produtora (kg)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={Number.isFinite(lossQuantity) ? lossQuantity : ''}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    setLossQuantity(Number.isFinite(v) ? Math.max(0, v) : 0);
                  }}
                  className="w-full h-11 pl-3 pr-10 rounded-xl bg-gray-50 dark:bg-black/20 border border-gray-200 dark:border-white/10 text-sm font-bold text-gray-900 dark:text-white focus:ring-2 focus:ring-primary outline-none"
                />
                <span className="absolute right-3 top-3 text-xs font-bold text-gray-400">KG</span>
              </div>
            </div>
          </div>

          {/* Geração de Cubas */}
          {hasLinkedProduct ? (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20">
              <div className="flex items-center gap-2 mb-2">
                <span className="material-symbols-outlined text-amber-600 dark:text-amber-400 text-lg">
                  shelves
                </span>
                <h4 className="text-xs font-bold text-gray-900 dark:text-white">
                  Entrada Automática em Estoque (Cubas)
                </h4>
              </div>

              <p className="text-xs text-gray-600 dark:text-gray-400 mb-3">
                Informe quantas cubas serão geradas e armazenadas na câmara fria (0 para não gerar
                cubas):
              </p>

              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min="0"
                  max="20"
                  value={safeTubs}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    setTubsCount(Number.isFinite(v) ? Math.min(20, Math.max(0, v)) : 0);
                  }}
                  className="w-24 h-11 px-3 text-center font-bold text-base rounded-xl bg-white dark:bg-surface-dark border border-gray-300 dark:border-white/10 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-primary"
                />
                <span className="text-xs text-gray-600 dark:text-gray-400 font-medium">
                  {safeTubs > 0
                    ? `cuba(s) de aproximadamente ${weightPerTub} kg cada`
                    : 'Nenhuma cuba será gerada automaticamente'}
                </span>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-gray-50 dark:bg-black/20 border border-gray-200 dark:border-white/10 text-xs text-gray-600 dark:text-gray-400">
              <strong className="text-gray-900 dark:text-white block mb-0.5">
                Fórmula base sem produto de venda vinculado
              </strong>
              A baixa de ingredientes será executada normalmente no estoque, porém cubas de balcão só
              são geradas automaticamente quando a fórmula estiver vinculada a um produto/sabor.
            </div>
          )}

          {/* Observações */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
              Observações do Fechamento
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex: Textura e overrun excelentes, cubas enviadas à câmara 2."
              className="w-full h-11 px-3 rounded-xl bg-gray-50 dark:bg-black/20 border border-gray-200 dark:border-white/10 text-xs text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-gray-100 dark:border-white/5 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2.5 rounded-xl border border-gray-200 dark:border-white/10 text-xs font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors disabled:opacity-40"
            >
              Cancelar
            </button>

            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold transition-all disabled:opacity-50 flex items-center gap-2 shadow-md"
            >
              {loading ? (
                <span className="size-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              ) : (
                <>
                  <span className="material-symbols-outlined text-base">verified</span>
                  Finalizar e Abater Estoque
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CompleteBatchModal;
