import React, { useState, useEffect } from 'react';
import Layout from '../components/Layout';
import { getSettings, updateSetting, updateSettings } from '../services/settingsService';
import { orderService } from '../services/orderService';
import { getProductsWithCost } from '../services/productService';
import { getIngredients } from '../services/ingredientService';
import { getRecipes } from '../services/recipeService';
import { AlertCircle, CheckCircle2, Download, Save, ShieldAlert } from 'lucide-react';

interface NotificationPrefs {
  lowStock: boolean;
  dailySummary: boolean;
  cashDivergence: boolean;
}

const DEFAULT_NOTIFICATIONS: NotificationPrefs = {
  lowStock: true,
  dailySummary: true,
  cashDivergence: true,
};

const Settings: React.FC = () => {
  const [darkMode, setDarkMode] = useState(() => {
    return document.documentElement.classList.contains('dark');
  });

  const [storeName, setStoreName] = useState('Sorveteria Gelato');
  const [storeAddress, setStoreAddress] = useState('');
  const [storePhone, setStorePhone] = useState('');
  const [notifications, setNotifications] = useState<NotificationPrefs>(DEFAULT_NOTIFICATIONS);

  const [loading, setLoading] = useState(true);
  const [savingStore, setSavingStore] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [darkMode]);

  useEffect(() => {
    let active = true;
    const loadSettings = async () => {
      try {
        setLoading(true);
        const data = await getSettings();
        if (!active) return;

        if (typeof data.store_name === 'string' && data.store_name) {
          setStoreName(data.store_name);
        }
        if (typeof data.store_address === 'string') {
          setStoreAddress(data.store_address);
        }
        if (typeof data.store_phone === 'string') {
          setStorePhone(data.store_phone);
        }
        if (data.notifications_prefs && typeof data.notifications_prefs === 'object') {
          setNotifications({
            lowStock: Boolean(data.notifications_prefs.lowStock ?? true),
            dailySummary: Boolean(data.notifications_prefs.dailySummary ?? true),
            cashDivergence: Boolean(data.notifications_prefs.cashDivergence ?? true),
          });
        }
      } catch (err) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Erro ao carregar configurações.';
        setFeedback({ text: msg, type: 'error' });
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadSettings();
    return () => {
      active = false;
    };
  }, []);

  const handleNotificationChange = async (key: keyof NotificationPrefs) => {
    const previous = notifications;
    const next: NotificationPrefs = {
      ...notifications,
      [key]: !notifications[key],
    };

    setNotifications(next);
    setFeedback(null);

    try {
      await updateSetting('notifications_prefs', next);
      setFeedback({ text: 'Preferência de notificação salva.', type: 'success' });
    } catch (err) {
      setNotifications(previous);
      const msg = err instanceof Error ? err.message : 'Falha ao salvar preferência de notificação.';
      setFeedback({ text: msg, type: 'error' });
    }
  };

  const handleSaveStoreInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = storeName.trim();
    if (cleanName.length < 2) {
      setFeedback({ text: 'Informe o nome da loja (mínimo 2 caracteres).', type: 'error' });
      return;
    }

    try {
      setSavingStore(true);
      setFeedback(null);
      await updateSettings({
        store_name: cleanName,
        store_address: storeAddress.trim(),
        store_phone: storePhone.trim(),
      });
      setFeedback({ text: 'Dados da loja atualizados com sucesso!', type: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar dados da loja.';
      setFeedback({ text: msg, type: 'error' });
    } finally {
      setSavingStore(false);
    }
  };

  const handleExportBackup = async () => {
    try {
      setExportingBackup(true);
      setFeedback(null);

      const [settings, categories, products, ingredients, recipes] = await Promise.all([
        getSettings(),
        orderService.getCategories(),
        getProductsWithCost(),
        getIngredients(),
        getRecipes(),
      ]);

      const snapshot = {
        exportedAt: new Date().toISOString(),
        version: 'v2.0.0',
        settings,
        catalog: {
          categories,
          products,
          ingredients,
          recipes,
        },
      };

      const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
        type: 'application/json;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `sorveteria-backup-${new Date().toISOString().split('T')[0]}.json`;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1000);

      setFeedback({ text: 'Snapshot JSON exportado com sucesso.', type: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao gerar backup do sistema.';
      setFeedback({ text: msg, type: 'error' });
    } finally {
      setExportingBackup(false);
    }
  };

  return (
    <Layout>
      <div className="p-6 lg:p-10 h-full overflow-y-auto">
        <div className="mx-auto max-w-4xl">
          {/* Header */}
          <header className="mb-8">
            <h1 className="text-4xl font-black leading-tight tracking-tight text-gray-900 dark:text-white mb-2">
              Configurações
            </h1>
            <p className="text-base font-normal leading-normal text-gray-500 dark:text-gray-400">
              Gerencie os dados da loja, preferências operacionais e backup do catálogo.
            </p>
          </header>

          {feedback && (
            <div
              className={`mb-6 flex items-center gap-2.5 p-4 rounded-xl text-sm font-bold border ${
                feedback.type === 'error'
                  ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800'
                  : 'bg-green-50 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-300 dark:border-green-800'
              }`}
            >
              {feedback.type === 'error' ? (
                <AlertCircle className="size-4 shrink-0" />
              ) : (
                <CheckCircle2 className="size-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Settings Sections */}
          <div className="flex flex-col gap-6">
            {/* Dados da Loja */}
            <section className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-surface-dark p-6">
              <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-4">
                Identificação da Loja
              </h2>

              <form onSubmit={handleSaveStoreInfo} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase text-gray-500 mb-1">
                    Nome Fantasia da Loja
                  </label>
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    disabled={loading}
                    required
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white focus:ring-2 focus:ring-primary focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase text-gray-500 mb-1">
                      Endereço (Comprovante)
                    </label>
                    <input
                      type="text"
                      value={storeAddress}
                      onChange={(e) => setStoreAddress(e.target.value)}
                      disabled={loading}
                      placeholder="Ex: Rua das Flores, 123"
                      className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-primary focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase text-gray-500 mb-1">
                      Telefone / WhatsApp
                    </label>
                    <input
                      type="text"
                      value={storePhone}
                      onChange={(e) => setStorePhone(e.target.value)}
                      disabled={loading}
                      placeholder="(00) 00000-0000"
                      className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-primary focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={loading || savingStore}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-[#0d1b14] font-black text-sm hover:bg-opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="size-4" />
                    <span>{savingStore ? 'Salvando...' : 'Salvar Dados da Loja'}</span>
                  </button>
                </div>
              </form>
            </section>

            {/* Aparência */}
            <section className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-surface-dark p-6">
              <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-4">
                Aparência
              </h2>

              <div className="flex items-center justify-between py-3">
                <div className="flex items-center gap-3">
                  <span className="material-symbols-outlined text-gray-600 dark:text-gray-300">
                    dark_mode
                  </span>
                  <div>
                    <p className="text-sm font-medium text-gray-900 dark:text-white">
                      Modo Escuro
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Alternar entre tema claro e escuro (persistido neste terminal)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDarkMode(!darkMode)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                    darkMode ? 'bg-primary' : 'bg-gray-300 dark:bg-gray-600'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      darkMode ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </section>

            {/* Notificações */}
            <section className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-surface-dark p-6">
              <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-4">
                Alertas Operacionais
              </h2>

              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between py-3 border-b border-gray-200 dark:border-gray-700">
                  <div className="flex items-center gap-3">
                    <span className="material-symbols-outlined text-gray-600 dark:text-gray-300">
                      inventory_2
                    </span>
                    <div>
                      <p className="text-sm font-medium text-gray-900 dark:text-white">
                        Alerta de Estoque Baixo
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        Destacar insumos abaixo do estoque mínimo no painel de estoque
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleNotificationChange('lowStock')}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                      notifications.lowStock ? 'bg-primary' : 'bg-gray-300 dark:bg-gray-600'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        notifications.lowStock ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between py-3 border-b border-gray-200 dark:border-gray-700">
                  <div className="flex items-center gap-3">
                    <span className="material-symbols-outlined text-gray-600 dark:text-gray-300">
                      point_of_sale
                    </span>
                    <div>
                      <p className="text-sm font-medium text-gray-900 dark:text-white">
                        Alerta de Divergência no Caixa
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        Sinalizar diferenças no fechamento cego das sessões de PDV
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleNotificationChange('cashDivergence')}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                      notifications.cashDivergence ? 'bg-primary' : 'bg-gray-300 dark:bg-gray-600'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        notifications.cashDivergence ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between py-3">
                  <div className="flex items-center gap-3">
                    <span className="material-symbols-outlined text-gray-600 dark:text-gray-300">
                      summarize
                    </span>
                    <div>
                      <p className="text-sm font-medium text-gray-900 dark:text-white">
                        Resumo Diário de Operação
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        Consolidar resumo de vendas e produção ao encerrar o expediente
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleNotificationChange('dailySummary')}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                      notifications.dailySummary ? 'bg-primary' : 'bg-gray-300 dark:bg-gray-600'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        notifications.dailySummary ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </section>

            {/* Sobre o Sistema */}
            <section className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-surface-dark p-6">
              <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-4">
                Sobre o Sistema
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                <div className="p-3 rounded-lg bg-gray-50 dark:bg-gray-800/40">
                  <p className="text-xs font-bold text-gray-400 uppercase">Loja Ativa</p>
                  <p className="font-bold text-gray-900 dark:text-white mt-1">{storeName}</p>
                </div>
                <div className="p-3 rounded-lg bg-gray-50 dark:bg-gray-800/40">
                  <p className="text-xs font-bold text-gray-400 uppercase">Versão do Sistema</p>
                  <p className="font-bold text-primary mt-1">v2.0.0</p>
                </div>
                <div className="p-3 rounded-lg bg-gray-50 dark:bg-gray-800/40">
                  <p className="text-xs font-bold text-gray-400 uppercase">Fuso Operacional</p>
                  <p className="font-bold text-gray-900 dark:text-white mt-1">America/Sao_Paulo (BRT)</p>
                </div>
              </div>
            </section>

            {/* Backup & Retenção */}
            <section className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-surface-dark p-6 space-y-4">
              <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
                Backup & Retenção de Dados
              </h2>

              <button
                type="button"
                onClick={() => void handleExportBackup()}
                disabled={exportingBackup}
                className="w-full flex items-center gap-3 px-4 py-3 text-left rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Download className="size-5 text-primary shrink-0" />
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-900 dark:text-white">
                    {exportingBackup ? 'Gerando Snapshot JSON...' : 'Fazer Backup do Catálogo e Configurações'}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Baixa um arquivo JSON com configurações, categorias, produtos, insumos e receitas
                  </p>
                </div>
              </button>

              <div className="flex items-start gap-3 p-4 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-300">
                <ShieldAlert className="size-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Política de Retenção Segura</p>
                  <p className="mt-0.5 opacity-90">
                    Para proteger a trilha fiscal e de auditoria, a limpeza ou expurgo de registros históricos é gerenciada diretamente no painel administrativo do Supabase com backups automáticos.
                  </p>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </Layout>
  );
};

export default Settings;
