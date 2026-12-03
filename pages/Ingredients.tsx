import React, { useState, useEffect, useMemo } from 'react';
import Layout from '../components/Layout';
import {
  getIngredients,
  createIngredient,
  updateIngredient,
  deleteIngredient,
  IngredientWithCategory,
} from '../services/ingredientService';
import { ingredientTechnicalService } from '../services/ingredientTechnicalService';
import { formatPtBrStock, parsePtBrNumber } from '../services/formulationEngine';
import { useAuth } from '../contexts/AuthContext';
import { IngredientTechnicalProfile, DataStatus } from '../types';
import {
  Search,
  Plus,
  Edit,
  Trash2,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  X,
  FlaskConical,
} from 'lucide-react';

interface IngredientWithProfile extends IngredientWithCategory {
  profile?: IngredientTechnicalProfile | null;
}

const Ingredients: React.FC = () => {
  const { hasRole } = useAuth();
  const canManageIngredients = hasRole(['Administrador', 'Gerente', 'Produção']);

  const [ingredients, setIngredients] = useState<IngredientWithProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [showModal, setShowModal] = useState(false);
  const [editingIngredient, setEditingIngredient] = useState<IngredientWithProfile | null>(null);
  const [modalTab, setModalTab] = useState<'BASIC' | 'TECHNICAL'>('BASIC');

  // Basic Form fields
  const [name, setName] = useState('');
  const [costPerUnit, setCostPerUnit] = useState('');
  const [currentStock, setCurrentStock] = useState('');
  const [minStock, setMinStock] = useState('');
  const [unit, setUnit] = useState('kg');

  // Technical Profile fields
  const [isMixIngredient, setIsMixIngredient] = useState(true);
  const [waterPct, setWaterPct] = useState('0');
  const [totalSolidsPct, setTotalSolidsPct] = useState('100');
  const [fatPct, setFatPct] = useState('0');
  const [msnfPct, setMsnfPct] = useState('0');
  const [lactosePct, setLactosePct] = useState('0');
  const [sucrosePct, setSucrosePct] = useState('0');
  const [otherSugarsPct, setOtherSugarsPct] = useState('0');
  const [podFactor, setPodFactor] = useState('0');
  const [pacFactor, setPacFactor] = useState('0');
  const [densityGPerMl, setDensityGPerMl] = useState('');
  const [dataStatus, setDataStatus] = useState<DataStatus>('ESTIMATED');
  const [source, setSource] = useState('');
  const [techNotes, setTechNotes] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [notification, setNotification] = useState<{
    text: string;
    type: 'success' | 'error';
  } | null>(null);

  const loadData = async () => {
    try {
      setIsLoading(true);
      const [data, profiles] = await Promise.all([
        getIngredients(),
        ingredientTechnicalService.getAllProfiles(),
      ]);

      const profileMap = new Map<string, IngredientTechnicalProfile>();
      profiles.forEach((p) => profileMap.set(p.ingredient_id, p));

      const merged = (data || []).map((ing) => ({
        ...ing,
        profile: profileMap.get(ing.id) || null,
      }));

      setIngredients(merged);
    } catch (err: any) {
      console.error('Erro ao carregar ingredientes:', err);
      setNotification({
        text: err.message || 'Erro ao carregar insumos do servidor.',
        type: 'error',
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>();
    ingredients.forEach((i) => {
      if (i.category_name) set.add(i.category_name);
    });
    return ['all', ...Array.from(set)];
  }, [ingredients]);

  const filteredIngredients = useMemo(() => {
    return ingredients.filter((ing) => {
      const matchesSearch =
        ing.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (ing.supplier_name && ing.supplier_name.toLowerCase().includes(searchTerm.toLowerCase()));
      const matchesCategory =
        selectedCategory === 'all' || ing.category_name === selectedCategory;
      return matchesSearch && matchesCategory;
    });
  }, [ingredients, searchTerm, selectedCategory]);

  const handleOpenAdd = () => {
    setEditingIngredient(null);
    setModalTab('BASIC');
    setModalError(null);
    setName('');
    setCostPerUnit('');
    setCurrentStock('0');
    setMinStock('5');
    setUnit('kg');

    setIsMixIngredient(true);
    setWaterPct('0');
    setTotalSolidsPct('100');
    setFatPct('0');
    setMsnfPct('0');
    setLactosePct('0');
    setSucrosePct('0');
    setOtherSugarsPct('0');
    setPodFactor('0');
    setPacFactor('0');
    setDensityGPerMl('');
    setDataStatus('ESTIMATED');
    setSource('');
    setTechNotes('');

    setShowModal(true);
  };

  const handleOpenEdit = (ingredient: IngredientWithProfile) => {
    setEditingIngredient(ingredient);
    setModalTab('BASIC');
    setModalError(null);
    setName(ingredient.name);
    setCostPerUnit(Number(ingredient.cost_per_unit || 0).toString().replace('.', ','));
    setCurrentStock(Number(ingredient.current_stock || 0).toString().replace('.', ','));
    setMinStock(Number(ingredient.min_stock || 0).toString().replace('.', ','));
    setUnit(ingredient.unit || 'kg');

    const prof = ingredient.profile;
    if (prof) {
      setIsMixIngredient(prof.is_mix_ingredient);
      setWaterPct(prof.water_pct.toString().replace('.', ','));
      setTotalSolidsPct(prof.total_solids_pct.toString().replace('.', ','));
      setFatPct(prof.fat_pct.toString().replace('.', ','));
      setMsnfPct(prof.msnf_pct.toString().replace('.', ','));
      setLactosePct(prof.lactose_pct.toString().replace('.', ','));
      setSucrosePct(prof.sucrose_pct.toString().replace('.', ','));
      setOtherSugarsPct(prof.other_sugars_pct.toString().replace('.', ','));
      setPodFactor(prof.pod_factor.toString().replace('.', ','));
      setPacFactor(prof.pac_factor.toString().replace('.', ','));
      setDensityGPerMl(
        prof.density_g_ml != null ? prof.density_g_ml.toString().replace('.', ',') : ''
      );
      setDataStatus(prof.data_status);
      setSource(prof.source || '');
      setTechNotes(prof.notes || '');
    } else {
      const isPkg =
        ingredient.unit === 'un' ||
        ingredient.name.toLowerCase().includes('copo') ||
        ingredient.name.toLowerCase().includes('casquinha') ||
        ingredient.name.toLowerCase().includes('colher');
      setIsMixIngredient(!isPkg);
      setWaterPct('0');
      setTotalSolidsPct('100');
      setFatPct('0');
      setMsnfPct('0');
      setLactosePct('0');
      setSucrosePct('0');
      setOtherSugarsPct('0');
      setPodFactor('0');
      setPacFactor('0');
      setDensityGPerMl(ingredient.unit === 'L' || ingredient.unit === 'ml' ? '1,000' : '');
      setDataStatus('ESTIMATED');
      setSource('');
      setTechNotes('');
    }

    setShowModal(true);
  };

  const parsePercentageField = (label: string, raw: string): number => {
    const cleaned = raw.trim() === '' ? '0' : raw;
    const parsed = parsePtBrNumber(cleaned);
    if (parsed === null || parsed < 0 || parsed > 100) {
      throw new Error(`${label} deve ser um percentual válido entre 0 e 100.`);
    }
    return parsed;
  };

  const parseNonNegativeField = (
    label: string,
    raw: string,
    allowEmptyAsZero: boolean = true
  ): number => {
    if (raw.trim() === '') {
      if (allowEmptyAsZero) return 0;
      throw new Error(`${label} é obrigatório.`);
    }
    const parsed = parsePtBrNumber(raw);
    if (parsed === null || parsed < 0) {
      throw new Error(`${label} inválido ou negativo.`);
    }
    return parsed;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageIngredients) return;

    try {
      setIsSubmitting(true);
      setModalError(null);

      if (!name.trim()) {
        throw new Error('Informe o nome do ingrediente.');
      }

      const cost = parseNonNegativeField('Custo Unitário', costPerUnit, false);
      const stock = parseNonNegativeField('Estoque Atual', currentStock, true);
      const min = parseNonNegativeField('Estoque Mínimo', minStock, true);

      const waterVal = isMixIngredient ? parsePercentageField('Água %', waterPct) : 0;
      const solidsVal = isMixIngredient
        ? parsePercentageField('Sólidos Totais %', totalSolidsPct)
        : 0;
      const fatVal = isMixIngredient ? parsePercentageField('Gordura %', fatPct) : 0;
      const msnfVal = isMixIngredient ? parsePercentageField('ESDL %', msnfPct) : 0;
      const lactoseVal = isMixIngredient ? parsePercentageField('Lactose %', lactosePct) : 0;
      const sucroseVal = isMixIngredient ? parsePercentageField('Sacarose %', sucrosePct) : 0;
      const otherSugarsVal = isMixIngredient
        ? parsePercentageField('Outros Açúcares %', otherSugarsPct)
        : 0;
      const podVal = isMixIngredient ? parseNonNegativeField('Fator POD', podFactor, true) : 0;
      const pacVal = isMixIngredient ? parseNonNegativeField('Fator PAC', pacFactor, true) : 0;

      let densityVal: number | null = null;
      if (isMixIngredient && densityGPerMl.trim() !== '') {
        const parsedDensity = parsePtBrNumber(densityGPerMl);
        if (parsedDensity === null || parsedDensity <= 0) {
          throw new Error('Densidade (g/ml) deve ser um número positivo maior que zero.');
        }
        densityVal = parsedDensity;
      }

      if (isMixIngredient && (unit === 'L' || unit === 'ml') && densityVal === null) {
        throw new Error(
          'Insumos líquidos do mix (L ou ml) exigem densidade válida (> 0 g/ml) na Ficha Técnica.'
        );
      }

      let savedIngId = editingIngredient?.id;

      if (editingIngredient) {
        await updateIngredient(editingIngredient.id, {
          name: name.trim(),
          cost_per_unit: cost,
          current_stock: stock,
          min_stock: min,
          unit,
          last_updated: new Date().toISOString(),
        });
      } else {
        const created = await createIngredient({
          name: name.trim(),
          cost_per_unit: cost,
          current_stock: stock,
          min_stock: min,
          unit,
          is_active: true,
        });
        savedIngId = created?.id;
      }

      if (savedIngId) {
        await ingredientTechnicalService.saveProfile({
          ingredient_id: savedIngId,
          is_mix_ingredient: isMixIngredient,
          water_pct: waterVal,
          total_solids_pct: solidsVal,
          fat_pct: fatVal,
          msnf_pct: msnfVal,
          lactose_pct: lactoseVal,
          sucrose_pct: sucroseVal,
          other_sugars_pct: otherSugarsVal,
          pod_factor: podVal,
          pac_factor: pacVal,
          density_g_ml: densityVal,
          data_status: dataStatus,
          source: source.trim() || null,
          notes: techNotes.trim() || null,
        });
      }

      setNotification({
        text: editingIngredient
          ? 'Ingrediente atualizado com sucesso!'
          : 'Novo ingrediente cadastrado com sucesso!',
        type: 'success',
      });
      setShowModal(false);
      await loadData();
    } catch (err: any) {
      setModalError(err.message || 'Erro ao salvar ingrediente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteClick = async (id: string, ingName: string) => {
    if (!canManageIngredients) return;
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }

    try {
      setConfirmDeleteId(null);
      await deleteIngredient(id);
      setNotification({
        text: `Ingrediente "${ingName}" desativado com sucesso.`,
        type: 'success',
      });
      await loadData();
    } catch (err: any) {
      setNotification({ text: err.message || 'Erro ao desativar ingrediente.', type: 'error' });
    }
  };

  return (
    <Layout>
      <div className="p-6 md:p-8 h-full space-y-6 max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex flex-wrap justify-between items-center gap-4">
          <div>
            <h1 className="text-gray-900 dark:text-white text-3xl font-black font-display tracking-tight">
              Ingredientes & Matérias-Primas
            </h1>
            <p className="text-gray-600 dark:text-gray-400 text-sm">
              Gerencie insumos, custos, unidades e fichas técnicas físico-químicas de formulação
              (POD/PAC).
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadData()}
              className="flex items-center gap-2 px-4 h-10 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-surface-dark hover:bg-gray-50 dark:hover:bg-gray-800 text-sm font-bold transition-all"
            >
              <RefreshCw className={`size-4 ${isLoading ? 'animate-spin text-primary' : ''}`} />
              <span>Atualizar</span>
            </button>

            {canManageIngredients && (
              <button
                type="button"
                onClick={handleOpenAdd}
                className="flex items-center gap-2 px-5 h-10 rounded-xl bg-primary text-[#0d1b14] hover:bg-opacity-90 text-sm font-black transition-all shadow-sm"
              >
                <Plus className="size-4" />
                <span>Novo Ingrediente</span>
              </button>
            )}
          </div>
        </div>

        {/* Notificação */}
        {notification && (
          <div
            className={`flex items-center gap-2 p-3.5 rounded-xl text-xs font-bold ${
              notification.type === 'error'
                ? 'bg-red-50 text-red-700 border border-red-200 dark:bg-red-900/30 dark:text-red-300'
                : 'bg-green-50 text-green-800 border border-green-200 dark:bg-green-900/30 dark:text-green-300'
            }`}
          >
            {notification.type === 'error' ? (
              <AlertCircle className="size-4 shrink-0" />
            ) : (
              <CheckCircle2 className="size-4 shrink-0" />
            )}
            <span>{notification.text}</span>
          </div>
        )}

        {/* Filtros & Busca */}
        <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar por nome ou fornecedor..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-surface-dark text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 transition-all ${
                  selectedCategory === cat
                    ? 'bg-primary text-[#0d1b14] shadow-sm'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                }`}
              >
                {cat === 'all' ? 'Todos' : cat}
              </button>
            ))}
          </div>
        </div>

        {/* Tabela de Ingredientes */}
        <div className="bg-white dark:bg-surface-dark rounded-2xl border border-gray-200 dark:border-gray-800 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 dark:bg-surface-dark/90 text-xs font-bold text-gray-500 uppercase border-b border-gray-200 dark:border-gray-800">
                <tr>
                  <th className="px-6 py-4">Insumo</th>
                  <th className="px-6 py-4">Perfil Técnico</th>
                  <th className="px-6 py-4">Unidade</th>
                  <th className="px-6 py-4">Custo Unitário</th>
                  <th className="px-6 py-4">Estoque Atual</th>
                  <th className="px-6 py-4">Estoque Mínimo</th>
                  {canManageIngredients && <th className="px-6 py-4 text-right">Ações</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800/60 font-medium">
                {filteredIngredients.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canManageIngredients ? 7 : 6}
                      className="px-6 py-12 text-center text-gray-400"
                    >
                      Nenhum ingrediente encontrado com os filtros aplicados.
                    </td>
                  </tr>
                ) : (
                  filteredIngredients.map((ing) => {
                    const prof = ing.profile;
                    const isMix = prof ? prof.is_mix_ingredient : ing.unit !== 'un';
                    const isConfirmingDelete = confirmDeleteId === ing.id;

                    return (
                      <tr key={ing.id} className="hover:bg-gray-50/50 dark:hover:bg-gray-800/30">
                        <td className="px-6 py-4">
                          <p className="font-bold text-gray-900 dark:text-white">{ing.name}</p>
                          <p className="text-xs text-gray-500">
                            {ing.category_name || 'Sem categoria'}
                            {ing.supplier_name ? ` • ${ing.supplier_name}` : ''}
                          </p>
                        </td>

                        <td className="px-6 py-4">
                          {!isMix ? (
                            <span className="text-[11px] px-2 py-0.5 rounded-md bg-gray-100 dark:bg-white/10 text-gray-600 dark:text-gray-400 font-medium">
                              Embalagem / Descartável
                            </span>
                          ) : prof ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-mono">
                                  ST: {prof.total_solids_pct}%
                                </span>
                                {prof.fat_pct > 0 && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 font-mono">
                                    Gord: {prof.fat_pct}%
                                  </span>
                                )}
                                {(prof.pod_factor > 0 || prof.pac_factor > 0) && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-50 dark:bg-cyan-900/30 text-cyan-700 dark:text-cyan-300 font-mono">
                                    POD {prof.pod_factor} | PAC {prof.pac_factor}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-gray-400 flex items-center gap-1">
                                <span
                                  className={`inline-block size-1.5 rounded-full ${
                                    prof.data_status === 'CONFIRMED'
                                      ? 'bg-emerald-500'
                                      : 'bg-amber-400'
                                  }`}
                                ></span>
                                {prof.data_status === 'CONFIRMED' ? 'Homologado' : 'Estimado'}
                                {prof.source && ` • ${prof.source}`}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[11px] text-amber-500 flex items-center gap-1">
                              <AlertCircle className="size-3" /> Ficha pendente
                            </span>
                          )}
                        </td>

                        <td className="px-6 py-4 font-bold text-gray-700 dark:text-gray-300 font-mono">
                          {ing.unit}
                        </td>

                        <td className="px-6 py-4 font-extrabold text-primary font-mono">
                          R$ {Number(ing.cost_per_unit || 0).toFixed(2).replace('.', ',')} /{' '}
                          {ing.unit}
                        </td>

                        <td className="px-6 py-4 font-black font-mono text-gray-900 dark:text-white">
                          {formatPtBrStock(ing.current_stock ?? 0, ing.unit)}
                        </td>

                        <td className="px-6 py-4 text-gray-500 font-mono">
                          {formatPtBrStock(ing.min_stock ?? 0, ing.unit)}
                        </td>

                        {canManageIngredients && (
                          <td className="px-6 py-4 text-right">
                            <div className="flex justify-end items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(ing)}
                                className="p-1.5 text-gray-500 hover:text-primary rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                                title="Editar e Ficha Técnica"
                              >
                                <Edit className="size-4" />
                              </button>

                              {isConfirmingDelete ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteClick(ing.id, ing.name)}
                                    className="px-2 py-1 rounded bg-red-600 text-white text-[11px] font-bold hover:bg-red-700"
                                  >
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1 rounded bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 text-[11px] font-bold"
                                  >
                                    Não
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteClick(ing.id, ing.name)}
                                  className="p-1.5 text-red-400 hover:text-red-600 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                                  title="Desativar"
                                >
                                  <Trash2 className="size-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Modal Unificada: Cadastro Geral + Ficha Técnica */}
        {showModal && canManageIngredients && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto"
          >
            <div className="relative w-full max-w-2xl rounded-3xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-6 sm:p-8 shadow-2xl my-8 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-4 border-b border-gray-100 dark:border-white/5">
                <div>
                  <h3 className="text-xl font-bold text-gray-900 dark:text-white font-display">
                    {editingIngredient
                      ? `Editar: ${editingIngredient.name}`
                      : 'Cadastrar Novo Insumo'}
                  </h3>
                  <p className="text-xs text-gray-500">
                    Configuração de custos, estoque e parâmetros de mix
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="size-8 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/5"
                >
                  <X className="size-5" />
                </button>
              </div>

              {modalError && (
                <div className="mt-4 flex items-center gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-bold">
                  <AlertCircle className="size-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              {/* Abas da Modal */}
              <div className="flex gap-2 my-4 p-1 bg-gray-100 dark:bg-black/20 rounded-xl">
                <button
                  type="button"
                  onClick={() => setModalTab('BASIC')}
                  className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${
                    modalTab === 'BASIC'
                      ? 'bg-white dark:bg-surface-dark text-gray-900 dark:text-white shadow-sm'
                      : 'text-gray-500 hover:text-gray-900'
                  }`}
                >
                  Cadastro Básico & Estoque
                </button>
                <button
                  type="button"
                  onClick={() => setModalTab('TECHNICAL')}
                  className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                    modalTab === 'TECHNICAL'
                      ? 'bg-white dark:bg-surface-dark text-primary shadow-sm'
                      : 'text-gray-500 hover:text-gray-900'
                  }`}
                >
                  <FlaskConical className="size-3.5" />
                  Ficha Técnica (POD / PAC / Sólidos)
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {modalTab === 'BASIC' ? (
                  <>
                    <div>
                      <label className="block text-xs font-bold uppercase text-gray-500 mb-1.5">
                        Nome do Ingrediente *
                      </label>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                        placeholder="Ex: Leite Integral"
                        className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold focus:ring-2 focus:ring-primary outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold uppercase text-gray-500 mb-1.5">
                          Custo Unitário (R$) *
                        </label>
                        <input
                          type="text"
                          value={costPerUnit}
                          onChange={(e) => setCostPerUnit(e.target.value)}
                          required
                          placeholder="Ex: 5,50"
                          className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold font-mono focus:ring-2 focus:ring-primary outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold uppercase text-gray-500 mb-1.5">
                          Unidade de Medida
                        </label>
                        <select
                          value={unit}
                          onChange={(e) => setUnit(e.target.value)}
                          className="w-full px-3 py-2.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold outline-none"
                        >
                          <option value="kg">Quilo (kg)</option>
                          <option value="g">Grama (g)</option>
                          <option value="L">Litro (L)</option>
                          <option value="ml">Mililitro (ml)</option>
                          <option value="un">Unidade (un)</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold uppercase text-gray-500 mb-1.5">
                          Estoque Atual
                        </label>
                        <input
                          type="text"
                          value={currentStock}
                          onChange={(e) => setCurrentStock(e.target.value)}
                          placeholder="0"
                          className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-mono outline-none"
                        />
                        <span className="text-[10px] text-gray-400">
                          Ex: 50 para cinquenta unidades/litros
                        </span>
                      </div>

                      <div>
                        <label className="block text-xs font-bold uppercase text-gray-500 mb-1.5">
                          Estoque Mínimo
                        </label>
                        <input
                          type="text"
                          value={minStock}
                          onChange={(e) => setMinStock(e.target.value)}
                          placeholder="5"
                          className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-mono outline-none"
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="space-y-4">
                    <div className="p-3 rounded-xl bg-gray-50 dark:bg-black/20 border border-gray-200 dark:border-white/5 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-gray-900 dark:text-white">
                          Insumo de Formulação do Mix
                        </p>
                        <p className="text-[11px] text-gray-500">
                          Desmarque se for embalagem ou descartável de atendimento
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={isMixIngredient}
                        onChange={(e) => setIsMixIngredient(e.target.checked)}
                        className="size-5 rounded text-primary focus:ring-primary"
                      />
                    </div>

                    {isMixIngredient ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-gray-500 mb-1">
                              Água %
                            </label>
                            <input
                              type="text"
                              value={waterPct}
                              onChange={(e) => setWaterPct(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-mono"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-gray-500 mb-1">
                              Sólidos Totais %
                            </label>
                            <input
                              type="text"
                              value={totalSolidsPct}
                              onChange={(e) => setTotalSolidsPct(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-mono"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-gray-500 mb-1">
                              Gordura %
                            </label>
                            <input
                              type="text"
                              value={fatPct}
                              onChange={(e) => setFatPct(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-mono"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-gray-500 mb-1">
                              ESDL % (Leite)
                            </label>
                            <input
                              type="text"
                              value={msnfPct}
                              onChange={(e) => setMsnfPct(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-mono"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-gray-500 mb-1">
                              Sacarose %
                            </label>
                            <input
                              type="text"
                              value={sucrosePct}
                              onChange={(e) => setSucrosePct(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-mono"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-gray-500 mb-1">
                              Outros Açúcares %
                            </label>
                            <input
                              type="text"
                              value={otherSugarsPct}
                              onChange={(e) => setOtherSugarsPct(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-mono"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-gray-500 mb-1">
                              Lactose % (no ESDL)
                            </label>
                            <input
                              type="text"
                              value={lactosePct}
                              onChange={(e) => setLactosePct(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-mono"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-gray-500 mb-1">
                              Densidade (g/ml){unit === 'L' || unit === 'ml' ? ' *' : ''}
                            </label>
                            <input
                              type="text"
                              value={densityGPerMl}
                              onChange={(e) => setDensityGPerMl(e.target.value)}
                              placeholder={
                                unit === 'L' || unit === 'ml' ? 'Ex: 1,030' : 'Opcional'
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-mono"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-gray-500 mb-1">
                              Fator POD
                            </label>
                            <input
                              type="text"
                              value={podFactor}
                              onChange={(e) => setPodFactor(e.target.value)}
                              placeholder="1,00"
                              className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-mono"
                            />
                            <span className="text-[9px] text-gray-400">Sacarose = 1.0</span>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-gray-500 mb-1">
                              Fator PAC
                            </label>
                            <input
                              type="text"
                              value={pacFactor}
                              onChange={(e) => setPacFactor(e.target.value)}
                              placeholder="1,00"
                              className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-mono"
                            />
                            <span className="text-[9px] text-gray-400">Sacarose = 1.0</span>
                          </div>

                          <div className="col-span-2">
                            <label className="block text-[11px] font-bold text-gray-500 mb-1">
                              Confiabilidade do Dado
                            </label>
                            <select
                              value={dataStatus}
                              onChange={(e) => setDataStatus(e.target.value as DataStatus)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-bold"
                            >
                              <option value="CONFIRMED">
                                Homologado (Laudo/Ficha Técnica Oficial)
                              </option>
                              <option value="ESTIMATED">
                                Estimado (Literatura/Média Geral)
                              </option>
                              <option value="MISSING">Pendente de Validação</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-gray-500 mb-1">
                            Fonte / Fabricante
                          </label>
                          <input
                            type="text"
                            value={source}
                            onChange={(e) => setSource(e.target.value)}
                            placeholder="Ex: Tabela TACO, Nestlé Professional, Laudo 2026"
                            className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="p-6 text-center text-xs text-gray-500 bg-gray-50 dark:bg-black/20 rounded-2xl">
                        Este item está classificado como embalagem ou acessório de atendimento. Não
                        são requeridos parâmetros físico-químicos de mix.
                      </div>
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-3 pt-4 border-t border-gray-100 dark:border-gray-800">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    disabled={isSubmitting}
                    className="px-5 py-2.5 rounded-xl font-bold text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-6 py-2.5 rounded-xl font-black text-sm bg-primary text-[#0d1b14] hover:bg-opacity-90 disabled:opacity-50"
                  >
                    {isSubmitting ? 'Salvando...' : 'Salvar Insumo'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
};

export default Ingredients;
