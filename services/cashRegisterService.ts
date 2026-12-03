import { supabase } from '../lib/supabase';
import { Database } from '../lib/database.types';

export type CashRegisterSessionRow = Database['public']['Tables']['cash_register_sessions']['Row'];
export type CashMovementRow = Database['public']['Tables']['cash_movements']['Row'];
export type CashMovementInputType = 'sangria' | 'suprimento' | 'BLEED' | 'SUPPLY';

export interface SessionSummary {
  session: CashRegisterSessionRow;
  initialAmount: number;
  totalSalesMoney: number;
  totalSalesCard: number;
  totalSalesPix: number;
  totalSalesOther: number;
  totalSangrias: number;
  totalSuprimentos: number;
  expectedCashInDrawer: number;
}

export const cashRegisterService = {
  /**
   * Obtém a sessão de caixa atualmente aberta para um terminal específico.
   */
  async getCurrentSession(terminalId: string): Promise<CashRegisterSessionRow | null> {
    const { data, error } = await supabase
      .from('cash_register_sessions')
      .select('*')
      .eq('terminal_id', terminalId)
      .eq('status', 'OPEN')
      .order('opened_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error('Erro ao buscar sessão ativa de caixa:', error);
      throw error;
    }

    return data;
  },

  /**
   * Abre uma nova sessão de caixa de forma atômica via RPC.
   */
  async openSession(
    terminalId: string,
    _employeeId: string,
    initialAmount: number,
    notes?: string
  ): Promise<CashRegisterSessionRow> {
    const { data, error } = await supabase.rpc('open_cash_session', {
      p_terminal_id: terminalId,
      p_initial_amount: Number(initialAmount.toFixed(2)),
      p_notes: notes?.trim() || undefined,
    });

    if (error) {
      console.error('Erro ao abrir caixa:', error);
      throw new Error(error.message || 'Falha ao registrar abertura de caixa.');
    }

    return data as unknown as CashRegisterSessionRow;
  },

  /**
   * Registra movimentação de dinheiro no caixa (sangria ou suprimento) via RPC atômica.
   */
  async addCashMovement(
    sessionId: string,
    _employeeId: string | null,
    movementType: CashMovementInputType,
    amount: number,
    reason: string
  ): Promise<CashMovementRow> {
    if (!reason || reason.trim() === '') {
      throw new Error('A justificativa da movimentação é obrigatória.');
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('O valor da movimentação deve ser maior que zero.');
    }

    const normalizedType =
      movementType === 'sangria' || movementType === 'BLEED' ? 'BLEED' : 'SUPPLY';

    const { data, error } = await supabase.rpc('add_cash_movement', {
      p_session_id: sessionId,
      p_movement_type: normalizedType,
      p_amount: Number(amount.toFixed(2)),
      p_reason: reason.trim(),
    });

    if (error) {
      console.error('Erro ao registrar sangria/suprimento:', error);
      throw new Error(error.message || 'Falha ao registrar movimentação.');
    }

    return data as unknown as CashMovementRow;
  },

  /**
   * Obtém o resumo financeiro agregado da sessão diretamente do PostgreSQL.
   */
  async getSessionSummary(sessionId: string): Promise<SessionSummary> {
    const { data, error } = await supabase.rpc('get_cash_session_summary', {
      p_session_id: sessionId,
    });

    if (error || !data) {
      console.error('Erro ao carregar resumo da sessão de caixa:', error);
      throw new Error(error?.message || 'Falha ao carregar resumo da sessão de caixa.');
    }

    const raw = data as Record<string, any>;
    return {
      session: raw.session as CashRegisterSessionRow,
      initialAmount: Number(raw.initialAmount ?? 0),
      totalSalesMoney: Number(raw.totalSalesMoney ?? 0),
      totalSalesCard: Number(raw.totalSalesCard ?? 0),
      totalSalesPix: Number(raw.totalSalesPix ?? 0),
      totalSalesOther: Number(raw.totalSalesOther ?? 0),
      totalSangrias: Number(raw.totalSangrias ?? 0),
      totalSuprimentos: Number(raw.totalSuprimentos ?? 0),
      expectedCashInDrawer: Number(raw.expectedCashInDrawer ?? 0),
    };
  },

  /**
   * Encerra a sessão de caixa atomicamente via RPC no PostgreSQL.
   */
  async closeSession(
    sessionId: string,
    closingActualAmount: number,
    notes?: string
  ): Promise<CashRegisterSessionRow> {
    const { data, error } = await supabase.rpc('close_cash_session', {
      p_session_id: sessionId,
      p_closing_actual_amount: Number(closingActualAmount.toFixed(2)),
      p_notes: notes?.trim() || undefined,
    });

    if (error) {
      console.error('Erro ao fechar caixa:', error);
      throw new Error(error.message || 'Falha ao encerrar sessão de caixa.');
    }

    return data as unknown as CashRegisterSessionRow;
  },
};
