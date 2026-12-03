import React, { useState, useEffect, useCallback } from 'react';
import { ContainerRow, ProductRow } from '../services/orderService';
import { scaleManager, ScaleReading } from '../services/scale';
import { calculateWeightPricing, formatBRL } from '../lib/posPricing';
import { X, Check, Scale, Usb, Delete, AlertCircle } from 'lucide-react';

interface WeightSelectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: ProductRow;
  availableContainers: ContainerRow[];
  onConfirm: (container: ContainerRow, grossWeightKg: number, notes?: string) => void;
}

export const WeightSelectionModal: React.FC<WeightSelectionModalProps> = ({
  isOpen,
  onClose,
  product,
  availableContainers,
  onConfirm,
}) => {
  const [selectedContainer, setSelectedContainer] = useState<ContainerRow | null>(
    availableContainers[0] || null
  );

  const [isSerialConnected, setIsSerialConnected] = useState(() =>
    scaleManager.isSerialActive()
  );
  const [isConnectingSerial, setIsConnectingSerial] = useState(false);

  const [weightInput, setWeightInput] = useState<string>('0');
  const [grossWeightKg, setGrossWeightKg] = useState<number>(0);
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    setSelectedContainer(availableContainers[0] || null);
    setNotes('');
    setErrorMsg(null);
    setIsSerialConnected(scaleManager.isSerialActive());

    if (!scaleManager.isSerialActive()) {
      setWeightInput('0');
      setGrossWeightKg(0);
      scaleManager.getManualAdapter().reset();
    }

    const unsubWeight = scaleManager.onWeightChange((reading: ScaleReading) => {
      setGrossWeightKg(reading.weightKg);
      setWeightInput(Math.round(reading.weightKg * 1000).toString());
    });

    const unsubAdapter = scaleManager.onAdapterChange(() => {
      setIsSerialConnected(scaleManager.isSerialActive());
    });

    return () => {
      unsubWeight();
      unsubAdapter();
    };
  }, [isOpen, availableContainers]);

  const handleKeyClick = useCallback(
    (key: string) => {
      if (isSerialConnected) return;
      setErrorMsg(null);

      setWeightInput((prev) => {
        let next = prev;
        if (key === 'CLEAR') {
          next = '0';
        } else if (key === 'BACK') {
          next = prev.length > 1 ? prev.slice(0, -1) : '0';
        } else if (prev === '0') {
          next = key;
        } else if (prev.length < 5) {
          next = prev + key;
        }

        const grams = parseInt(next, 10) || 0;
        const kg = grams / 1000;
        setGrossWeightKg(kg);
        scaleManager.getManualAdapter().setManualWeight(kg);
        return next;
      });
    },
    [isSerialConnected]
  );

  const handleQuickWeightGrams = (grams: number) => {
    if (isSerialConnected) return;
    setErrorMsg(null);
    setWeightInput(grams.toString());
    const kg = grams / 1000;
    setGrossWeightKg(kg);
    scaleManager.getManualAdapter().setManualWeight(kg);
  };

  const pricing = calculateWeightPricing({
    product,
    container: selectedContainer,
    grossWeightKg,
  });

  const { tareWeightKg, netWeightKg, containerPrice, pricePerKg, subtotal: calculatedSubtotal } =
    pricing;

  const handleConfirm = useCallback(() => {
    if (!selectedContainer) {
      setErrorMsg('Selecione um recipiente para desconto de tara.');
      return;
    }
    if (grossWeightKg <= 0) {
      setErrorMsg('Informe o peso do produto.');
      return;
    }
    if (grossWeightKg <= tareWeightKg) {
      setErrorMsg('O peso bruto deve ser maior que a tara do recipiente.');
      return;
    }

    onConfirm(selectedContainer, grossWeightKg, notes.trim() || undefined);
    onClose();
  }, [selectedContainer, grossWeightKg, tareWeightKg, notes, onConfirm, onClose]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePhysicalKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT') {
        return;
      }

      if (!isSerialConnected && /^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handleKeyClick(e.key);
      } else if (!isSerialConnected && e.key === 'Backspace') {
        e.preventDefault();
        handleKeyClick('BACK');
      } else if (e.key === 'Enter' && netWeightKg > 0) {
        e.preventDefault();
        handleConfirm();
      }
    };

    window.addEventListener('keydown', handlePhysicalKeyDown);
    return () => window.removeEventListener('keydown', handlePhysicalKeyDown);
  }, [isOpen, isSerialConnected, netWeightKg, handleKeyClick, handleConfirm]);

  if (!isOpen) return null;

  const handleToggleSerial = async () => {
    setErrorMsg(null);
    if (isSerialConnected) {
      setIsConnectingSerial(true);
      try {
        await scaleManager.getSerialAdapter().disconnect();
      } catch (err: any) {
        setErrorMsg(err.message || 'Erro ao desconectar balança serial.');
      } finally {
        scaleManager.useManual();
        setIsSerialConnected(scaleManager.isSerialActive());
        setIsConnectingSerial(false);
      }
    } else {
      setIsConnectingSerial(true);
      try {
        const adapter = await scaleManager.useSerial();
        const connected = adapter.id === 'web-serial-scale';
        setIsSerialConnected(connected);
        if (!connected) {
          setErrorMsg('Não foi possível conectar à balança serial. Usando entrada manual.');
        }
      } catch (err: any) {
        setErrorMsg(err.message || 'Erro ao conectar balança serial.');
        setIsSerialConnected(false);
      } finally {
        setIsConnectingSerial(false);
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="weight-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200"
    >
      <div className="flex flex-col w-full max-w-3xl max-h-[95vh] bg-surface-light dark:bg-background-dark border border-primary/20 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-primary/20 bg-primary/10">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center size-10 rounded-xl bg-primary/20 text-primary">
              <Scale className="size-6" />
            </div>
            <div>
              <h3
                id="weight-modal-title"
                className="text-xl font-bold text-[#0d1b14] dark:text-surface-light"
              >
                Pesagem & Tara Automática
              </h3>
              <p className="text-xs text-text-muted">
                Produto: <strong>{product.name}</strong> • R$ {formatBRL(pricePerKg)} / kg
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleSerial}
              disabled={isConnectingSerial}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                isSerialConnected
                  ? 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 border-green-400'
                  : 'bg-surface-light dark:bg-surface-dark text-text-muted border-primary/20 hover:border-primary'
              }`}
            >
              <Usb className="size-4" />
              <span>
                {isConnectingSerial
                  ? 'Conectando...'
                  : isSerialConnected
                  ? 'Balança Conectada'
                  : 'Conectar Balança Serial'}
              </span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="flex items-center justify-center size-10 rounded-full bg-surface-light/80 dark:bg-surface-dark/80 hover:bg-red-100 dark:hover:bg-red-900/30 text-text-muted hover:text-red-500 transition-colors"
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <div className="flex items-center gap-3 p-3.5 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-bold">
              <AlertCircle className="size-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* 1. Seleção do Recipiente */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-text-muted">
                1. Recipiente / Embalagem (Tara Automática)
              </span>
              {selectedContainer && (
                <span className="text-xs font-bold text-caramel">
                  Tara: {(tareWeightKg * 1000).toFixed(0)}g descontada
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {availableContainers.map((c) => {
                const isSelected = selectedContainer?.id === c.id;
                const taraGrams = (Number(c.tare_weight) * 1000).toFixed(0);
                const cPrice = Number(c.price || 0);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setSelectedContainer(c);
                    }}
                    className={`flex flex-col p-3 rounded-xl border-2 text-left transition-all cursor-pointer min-h-[68px] active:scale-95 ${
                      isSelected
                        ? 'border-primary bg-primary/15 shadow-sm'
                        : 'border-primary/10 hover:border-primary/40 bg-surface-light dark:bg-surface-dark'
                    }`}
                  >
                    <span className="font-bold text-xs text-[#0d1b14] dark:text-surface-light line-clamp-1">
                      {c.name}
                    </span>
                    <div className="mt-auto pt-1 flex items-center justify-between text-[11px] text-text-muted">
                      <span>
                        Tara: <strong className="text-caramel">{taraGrams}g</strong>
                      </span>
                      {cPrice > 0 && (
                        <span className="text-primary font-bold">+R$ {formatBRL(cPrice)}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Display de Balança Digital */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-4 rounded-2xl bg-gradient-to-r from-primary/10 via-primary/5 to-surface-light dark:to-surface-dark border border-primary/30">
            {/* Peso Bruto */}
            <div className="flex flex-col items-center justify-center p-3 rounded-xl bg-surface-light dark:bg-surface-dark/90 border border-primary/20">
              <span className="text-xs font-bold uppercase tracking-wider text-text-muted mb-1">
                Peso Bruto
              </span>
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-black text-[#0d1b14] dark:text-surface-light">
                  {grossWeightKg.toFixed(3)}
                </span>
                <span className="text-sm font-bold text-text-muted">kg</span>
              </div>
              <span className="text-[11px] text-text-muted">
                {(grossWeightKg * 1000).toFixed(0)} gramas
              </span>
            </div>

            {/* Tara Abatida */}
            <div className="flex flex-col items-center justify-center p-3 rounded-xl bg-surface-light dark:bg-surface-dark/90 border border-primary/20">
              <span className="text-xs font-bold uppercase tracking-wider text-caramel mb-1">
                Tara Abatida (-)
              </span>
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-black text-caramel">
                  {tareWeightKg.toFixed(3)}
                </span>
                <span className="text-sm font-bold text-caramel">kg</span>
              </div>
              <span className="text-[11px] text-text-muted">
                {(tareWeightKg * 1000).toFixed(0)} gramas
              </span>
            </div>

            {/* Peso Líquido & Subtotal */}
            <div className="flex flex-col items-center justify-center p-3 rounded-xl bg-primary/20 border-2 border-primary">
              <span className="text-xs font-black uppercase tracking-wider text-primary mb-1">
                Peso Líquido (=)
              </span>
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-black text-[#0d1b14] dark:text-surface-light">
                  {netWeightKg.toFixed(3)}
                </span>
                <span className="text-sm font-bold text-text-muted">kg</span>
              </div>
              <div className="mt-1 font-extrabold text-base text-primary">
                Subtotal: R$ {formatBRL(calculatedSubtotal)}
              </div>
              {containerPrice > 0 && (
                <span className="text-[11px] text-text-muted">
                  Inclui +R$ {formatBRL(containerPrice)} (recipiente)
                </span>
              )}
            </div>
          </div>

          {/* 3. Teclado Virtual Touch para Entrada Rápida de Peso */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-text-muted">
                Digitação Rápida (Gramas) ou Atalhos
              </span>
              {isSerialConnected && (
                <span className="text-xs text-green-600 dark:text-green-400 font-bold">
                  Recebendo dados da balança serial continuamente...
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {[200, 300, 400, 500, 750, 1000].map((grams) => (
                <button
                  key={grams}
                  type="button"
                  onClick={() => handleQuickWeightGrams(grams)}
                  disabled={isSerialConnected}
                  className="px-3 py-2 rounded-xl border border-primary/20 bg-surface-light dark:bg-surface-dark hover:bg-primary/20 text-xs font-extrabold text-[#0d1b14] dark:text-surface-light shrink-0 transition-all cursor-pointer active:scale-95 disabled:opacity-40"
                >
                  {grams >= 1000 ? `${grams / 1000}kg` : `${grams}g`}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 max-w-sm mx-auto pt-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'CLEAR', '0', 'BACK'].map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleKeyClick(k)}
                  disabled={isSerialConnected}
                  className={`h-12 rounded-xl font-black text-lg flex items-center justify-center transition-all cursor-pointer active:scale-95 disabled:opacity-40 ${
                    k === 'CLEAR'
                      ? 'bg-red-100 dark:bg-red-900/30 text-red-600 text-xs font-bold'
                      : k === 'BACK'
                      ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-700'
                      : 'bg-surface-light dark:bg-surface-dark border border-primary/20 text-[#0d1b14] dark:text-surface-light hover:bg-primary/20 shadow-sm'
                  }`}
                >
                  {k === 'BACK' ? <Delete className="size-5" /> : k}
                </button>
              ))}
            </div>
          </div>

          {/* Observações */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">
              Observações do Item
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex: Pote para viagem, com tampa reforçada..."
              className="w-full px-4 py-2.5 rounded-xl border border-primary/20 bg-surface-light dark:bg-surface-dark text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-primary/20 bg-primary/5">
          <div>
            <span className="text-xs text-text-muted block">Total Líquido do Item</span>
            <span className="text-2xl font-black text-primary">
              R$ {formatBRL(calculatedSubtotal)}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-3 rounded-xl font-bold text-sm bg-surface-light dark:bg-surface-dark border border-primary/20 hover:bg-primary/10 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={netWeightKg <= 0 || !selectedContainer}
              className="flex items-center gap-2 px-6 py-3 rounded-xl font-extrabold text-sm bg-primary text-[#0d1b14] hover:bg-opacity-90 disabled:opacity-40 disabled:cursor-not-allowed shadow-md transition-transform active:scale-95"
            >
              <Check className="size-4" />
              Lançar no Pedido
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
