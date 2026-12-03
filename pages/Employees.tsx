import React, { useState, useEffect } from 'react';
import Layout from '../components/Layout';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';

interface Employee {
  id: string;
  name: string;
  role: string;
  email: string | null;
  phone: string | null;
  status: 'Active' | 'Inactive' | string;
  notes?: string | null;
}

const Employees: React.FC = () => {
  const { user, logout } = useAuth();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);

  // Form state (PIN é write-only: nunca preenchido a partir do banco)
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState('Caixa');
  const [pinCode, setPinCode] = useState('');
  const [status, setStatus] = useState('Active');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const [isNewModalOpen, setIsNewModalOpen] = useState(false);

  const isCurrentUserAdmin = (user?.role || '').toLowerCase() === 'administrador' || (user?.role || '').toLowerCase() === 'admin';
  const isSelectedAdmin = (selectedEmployee?.role || '').toLowerCase() === 'administrador';
  const canEditSelected = !isSelectedAdmin || isCurrentUserAdmin;

  useEffect(() => {
    loadEmployees();
  }, []);

  const selectEmployee = (emp: Employee) => {
    setSelectedEmployee(emp);
    setName(emp.name || '');
    setEmail(emp.email || '');
    setPhone(emp.phone || '');
    setRole(emp.role || 'Caixa');
    setPinCode('');
    setStatus(emp.status || 'Active');
    setMessage(null);
  };

  const loadEmployees = async (preserveId?: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const { data, error } = await supabase
        .from('employees')
        .select('id, name, role, email, phone, status, notes')
        .order('name', { ascending: true });

      if (error) throw error;
      const list: Employee[] = (data || []).map((row) => ({
        id: row.id,
        name: row.name,
        role: row.role || 'Caixa',
        email: row.email,
        phone: row.phone,
        status: row.status || 'Active',
        notes: row.notes,
      }));
      setEmployees(list);

      const targetId = preserveId || selectedEmployee?.id;
      if (targetId) {
        const refreshed = list.find((e) => e.id === targetId);
        if (refreshed) {
          selectEmployee(refreshed);
          return;
        }
      }
      if (list.length > 0 && !selectedEmployee) {
        selectEmployee(list[0]);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao buscar funcionários.';
      setLoadError(msg);
      console.error('Erro ao buscar funcionários:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmployee || saving) return;

    if (!canEditSelected) {
      setMessage({ text: 'Apenas um Administrador Geral pode editar outro Administrador.', type: 'error' });
      return;
    }

    const cleanName = name.trim();
    if (!cleanName) {
      setMessage({ text: 'O nome completo é obrigatório.', type: 'error' });
      return;
    }

    const cleanPin = pinCode.trim();
    if (cleanPin && !/^\d{4,6}$/.test(cleanPin)) {
      setMessage({ text: 'O novo PIN deve conter entre 4 e 6 dígitos numéricos.', type: 'error' });
      return;
    }

    setSaving(true);
    setMessage(null);
    try {
      const { error } = await supabase.rpc('admin_upsert_employee', {
        p_id: selectedEmployee.id,
        p_name: cleanName,
        p_role: role,
        p_email: email.trim() || undefined,
        p_phone: phone.trim() || undefined,
        p_status: status,
        p_pin: cleanPin || undefined,
      });

      if (error) throw error;

      if (selectedEmployee.id === user?.id && status !== 'Active') {
        await logout();
        return;
      }

      setPinCode('');
      await loadEmployees(selectedEmployee.id);
      setMessage({ text: 'Colaborador atualizado com sucesso!', type: 'success' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar alterações.';
      setMessage({ text: msg, type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateEmployee = async (newEmp: {
    name: string;
    email: string;
    role: string;
    pin: string;
  }) => {
    const { data, error } = await supabase.rpc('admin_upsert_employee', {
      p_name: newEmp.name.trim(),
      p_role: newEmp.role,
      p_email: newEmp.email.trim() || undefined,
      p_status: 'Active',
      p_pin: newEmp.pin.trim(),
    });

    if (error) throw error;

    setIsNewModalOpen(false);
    const createdObj = data as { id?: string } | null;
    await loadEmployees(createdObj?.id);
  };

  const filteredEmployees = employees.filter((emp) =>
    emp.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    emp.role.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <Layout>
      <div className="p-6 lg:p-8 h-full overflow-y-auto">
        <div className="mx-auto max-w-7xl space-y-6">
          {/* Header */}
          <div className="flex flex-wrap justify-between items-center gap-4">
            <div>
              <h1 className="text-3xl font-black text-gray-900 dark:text-white font-display tracking-tight">
                Gestão de Funcionários & Perfis
              </h1>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                Controle de equipe, permissões de acesso e PINs criptografados de autenticação no terminal.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsNewModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-gray-900 dark:text-black text-xs font-bold hover:opacity-90 transition-opacity shadow-sm"
            >
              <span className="material-symbols-outlined text-base">person_add</span>
              Novo Colaborador
            </button>
          </div>

          {loadError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/30 text-xs text-red-700 dark:text-red-300 flex items-center justify-between">
              <span>Erro ao carregar colaboradores: {loadError}</span>
              <button type="button" onClick={() => loadEmployees()} className="underline font-bold">
                Tentar novamente
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Lista Lateral de Funcionários */}
            <div className="lg:col-span-1 space-y-3">
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-2.5 text-gray-400 text-lg">
                  search
                </span>
                <input
                  type="text"
                  placeholder="Buscar colaborador ou cargo..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 text-xs text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-primary shadow-sm"
                />
              </div>

              <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
                {loading ? (
                  <div className="p-8 text-center text-xs text-gray-500">
                    Carregando colaboradores...
                  </div>
                ) : filteredEmployees.length === 0 ? (
                  <div className="p-8 text-center text-xs text-gray-400 bg-white dark:bg-surface-dark rounded-xl border border-gray-200 dark:border-white/10">
                    Nenhum colaborador encontrado.
                  </div>
                ) : (
                  filteredEmployees.map((emp) => {
                    const isSelected = selectedEmployee?.id === emp.id;
                    return (
                      <div
                        key={emp.id}
                        onClick={() => selectEmployee(emp)}
                        className={`p-3.5 rounded-2xl cursor-pointer transition-all border ${
                          isSelected
                            ? 'bg-primary/10 border-primary shadow-sm dark:bg-primary/20'
                            : 'bg-white dark:bg-surface-dark border-gray-200/80 dark:border-white/10 hover:border-gray-300'
                        } flex items-center justify-between`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="size-10 rounded-full bg-primary/20 text-primary font-bold flex items-center justify-center text-sm">
                            {(emp.name?.charAt(0) || '?').toUpperCase()}
                          </div>
                          <div>
                            <p className="text-xs font-bold text-gray-900 dark:text-white">
                              {emp.name}
                            </p>
                            <span className="inline-block text-[10px] font-semibold text-gray-500 dark:text-gray-400">
                              {emp.role}
                            </span>
                          </div>
                        </div>

                        <div className="text-right">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              emp.status === 'Active'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                                : 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                            }`}
                          >
                            {emp.status === 'Active' ? 'Ativo' : 'Inativo'}
                          </span>
                          <span className="block text-[9px] text-gray-400 mt-1 font-mono">
                            PIN: ••••
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Painel de Edição de Detalhes */}
            <div className="lg:col-span-2 bg-white dark:bg-surface-dark p-6 rounded-2xl border border-gray-200/80 dark:border-white/10 shadow-sm">
              {selectedEmployee ? (
                <form onSubmit={handleSave} className="space-y-6">
                  <div className="flex items-center justify-between pb-4 border-b border-gray-100 dark:border-white/5">
                    <div>
                      <h2 className="text-lg font-bold text-gray-900 dark:text-white font-display">
                        Ficha do Colaborador
                      </h2>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        Configuração de acesso e permissões no sistema
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="text-xs font-semibold text-gray-600 dark:text-gray-400">
                        Status:
                      </label>
                      <select
                        value={status}
                        disabled={!canEditSelected || saving}
                        onChange={(e) => setStatus(e.target.value)}
                        className="text-xs font-bold px-2.5 py-1 rounded-lg border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-black/20 text-gray-900 dark:text-white outline-none disabled:opacity-60"
                      >
                        <option value="Active">Ativo</option>
                        <option value="Inactive">Inativo</option>
                      </select>
                    </div>
                  </div>

                  {!canEditSelected && (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/30 text-xs text-amber-800 dark:text-amber-300">
                      Somente um Administrador Geral pode alterar dados ou PIN de outro Administrador.
                    </div>
                  )}

                  {message && (
                    <div
                      className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                        message.type === 'success'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-red-50 text-red-700 border border-red-200'
                      }`}
                    >
                      <span className="material-symbols-outlined text-base">
                        {message.type === 'success' ? 'check_circle' : 'error'}
                      </span>
                      <span>{message.text}</span>
                    </div>
                  )}

                  {/* Informações Básicas */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                        Nome Completo *
                      </label>
                      <input
                        type="text"
                        value={name}
                        disabled={!canEditSelected || saving}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-xl bg-gray-50 dark:bg-black/20 border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-primary font-medium disabled:opacity-60"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                        E-mail
                      </label>
                      <input
                        type="email"
                        value={email}
                        disabled={!canEditSelected || saving}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-xl bg-gray-50 dark:bg-black/20 border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-primary font-medium disabled:opacity-60"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                        Telefone / WhatsApp
                      </label>
                      <input
                        type="text"
                        value={phone}
                        disabled={!canEditSelected || saving}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="(11) 99999-9999"
                        className="w-full px-3 py-2 text-xs rounded-xl bg-gray-50 dark:bg-black/20 border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-primary font-medium disabled:opacity-60"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                        Redefinir PIN (4 a 6 dígitos)
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        autoComplete="new-password"
                        maxLength={6}
                        value={pinCode}
                        disabled={!canEditSelected || saving}
                        onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ''))}
                        placeholder="Deixe em branco para manter o atual"
                        className="w-full px-3 py-2 text-xs rounded-xl bg-gray-50 dark:bg-black/20 border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-primary font-mono font-bold tracking-widest disabled:opacity-60"
                      />
                    </div>
                  </div>

                  {/* Nível de Acesso e Cargo */}
                  <div className="p-4 rounded-2xl bg-gray-50 dark:bg-black/20 border border-gray-200/80 dark:border-white/5 space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-gray-700 dark:text-gray-300">
                      Perfil e Permissões Operacionais
                    </h3>

                    <div>
                      <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
                        Cargo no Sistema
                      </label>
                      <select
                        value={role}
                        disabled={!canEditSelected || saving}
                        onChange={(e) => setRole(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-bold rounded-xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-primary disabled:opacity-60"
                      >
                        <option value="Caixa">Caixa (Frente de Loja, Vendas e Recebimentos)</option>
                        <option value="Produção">Produção (Fábrica, Receitas, Lotes e Insumos)</option>
                        <option value="Gerente">Gerente (Operação completa sem configurações avançadas)</option>
                        {(isCurrentUserAdmin || isSelectedAdmin) && (
                          <option value="Administrador">Administrador Geral (Acesso Irrestrito)</option>
                        )}
                      </select>
                    </div>

                    <div className="pt-2 text-[11px] text-gray-500 space-y-1">
                      {role === 'Caixa' && (
                        <p>✓ Acesso a Frente de Caixa (PDV), Sangria/Suprimento e Consulta de Produtos.</p>
                      )}
                      {role === 'Produção' && (
                        <p>✓ Acesso a Fabricação (PCP), Fichas Técnicas/Receitas, Estoque de Insumos e Cubas.</p>
                      )}
                      {(role === 'Administrador' || role === 'Gerente') && (
                        <p>✓ Acesso gerencial: Relatórios financeiros, Análise de Custos e Auditoria.</p>
                      )}
                    </div>
                  </div>

                  {/* Botões de Ação */}
                  <div className="pt-4 border-t border-gray-100 dark:border-white/5 flex items-center justify-end gap-3">
                    <button
                      type="submit"
                      disabled={saving || !canEditSelected}
                      className="px-6 py-2.5 rounded-xl bg-primary text-gray-900 dark:text-black text-xs font-bold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-2 shadow-sm"
                    >
                      {saving ? (
                        <span className="size-4 animate-spin rounded-full border-2 border-black border-t-transparent" />
                      ) : (
                        <>
                          <span className="material-symbols-outlined text-base">save</span>
                          Salvar Alterações
                        </>
                      )}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="p-12 text-center text-xs text-gray-400">
                  Selecione um colaborador na lista ao lado para gerenciar permissões.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Modal Criar Colaborador */}
      {isNewModalOpen && (
        <CreateEmployeeModal
          isOpen={isNewModalOpen}
          allowAdminRole={isCurrentUserAdmin}
          onClose={() => setIsNewModalOpen(false)}
          onCreate={handleCreateEmployee}
        />
      )}
    </Layout>
  );
};

interface CreateModalProps {
  isOpen: boolean;
  allowAdminRole: boolean;
  onClose: () => void;
  onCreate: (emp: { name: string; email: string; role: string; pin: string }) => Promise<void>;
}

const CreateEmployeeModal: React.FC<CreateModalProps> = ({
  isOpen,
  allowAdminRole,
  onClose,
  onCreate,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('Caixa');
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const cleanName = name.trim();
    const cleanPin = pin.trim();
    if (!cleanName) {
      setModalError('Informe o nome completo do colaborador.');
      return;
    }
    if (!/^\d{4,6}$/.test(cleanPin)) {
      setModalError('Informe um PIN numérico de 4 a 6 dígitos.');
      return;
    }

    setSubmitting(true);
    setModalError(null);
    try {
      await onCreate({ name: cleanName, email, role, pin: cleanPin });
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Erro ao cadastrar colaborador.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
    >
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-6 shadow-2xl">
        <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-white/5 mb-4">
          <h3 className="text-lg font-bold text-gray-900 dark:text-white font-display">
            Novo Colaborador
          </h3>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Fechar modal"
            className="text-gray-400 hover:text-gray-600 disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>

        {modalError && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/30 text-xs text-red-700 dark:text-red-300">
            {modalError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">
              Nome Completo *
            </label>
            <input
              type="text"
              value={name}
              disabled={submitting}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: João Mestre Gelatiere"
              className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-black/20 border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-primary font-medium"
              required
            />
          </div>

          <div>
            <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">
              E-mail
            </label>
            <input
              type="email"
              value={email}
              disabled={submitting}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="joao@gelato.com"
              className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-black/20 border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-primary font-medium"
            />
          </div>

          <div>
            <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">
              Cargo / Perfil de Acesso *
            </label>
            <select
              value={role}
              disabled={submitting}
              onChange={(e) => setRole(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-black/20 border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="Caixa">Caixa (Vendas / PDV)</option>
              <option value="Produção">Produção (Fábrica / Insumos / Lotes)</option>
              <option value="Gerente">Gerente</option>
              {allowAdminRole && (
                <option value="Administrador">Administrador Geral</option>
              )}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">
              Código PIN (4 a 6 dígitos) *
            </label>
            <input
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={6}
              value={pin}
              disabled={submitting}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="••••"
              className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-black/20 border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white font-mono font-bold tracking-widest outline-none focus:ring-2 focus:ring-primary"
              required
            />
          </div>

          <div className="pt-4 border-t border-gray-100 dark:border-white/5 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-gray-200 dark:border-white/10 font-bold text-gray-600 hover:bg-gray-100 dark:hover:bg-white/5 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-primary text-gray-900 font-bold hover:opacity-90 shadow-sm disabled:opacity-50"
            >
              {submitting ? 'Cadastrando...' : 'Cadastrar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default Employees;
