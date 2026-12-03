import { supabase } from '../lib/supabase';
import type { Json } from '../lib/database.types';

export interface AuditLogItem {
  id: string;
  action: string;
  entity: string;
  entity_id: string | null;
  employee_id?: string | null;
  terminal_code?: string | null;
  details: Json | null;
  created_at: string | null;
  employees?: {
    name: string;
    role?: string | null;
    status?: string | null;
  } | null;
}

export interface AuditFilters {
  startDate?: string;
  endDate?: string;
  action?: string;
  employeeId?: string;
  entity?: string;
  offset?: number;
}

export interface AuditEmployeeOption {
  id: string;
  name: string;
  role: string | null;
  status: string | null;
}

export const auditService = {
  /**
   * Consulta paginada dos logs de auditoria com filtros em fuso BRT (-03:00)
   */
  async getAuditLogsPaged(
    filters?: AuditFilters,
    limit: number = 50,
    offset: number = 0
  ): Promise<{ logs: AuditLogItem[]; totalCount: number }> {
    const safeLimit = Math.min(Math.max(limit, 1), 200);
    const safeOffset = Math.max(filters?.offset ?? offset, 0);

    let query = supabase
      .from('audit_logs')
      .select(
        `
        id,
        action,
        entity,
        entity_id,
        employee_id,
        terminal_code,
        details,
        created_at,
        employees:employee_id(name, role, status)
      `,
        { count: 'exact' }
      )
      .order('created_at', { ascending: false })
      .range(safeOffset, safeOffset + safeLimit - 1);

    if (filters?.action) {
      query = query.eq('action', filters.action);
    }
    if (filters?.employeeId) {
      query = query.eq('employee_id', filters.employeeId);
    }
    if (filters?.entity) {
      query = query.eq('entity', filters.entity);
    }
    if (filters?.startDate) {
      query = query.gte('created_at', `${filters.startDate}T00:00:00-03:00`);
    }
    if (filters?.endDate) {
      query = query.lte('created_at', `${filters.endDate}T23:59:59.999-03:00`);
    }

    const { data, count, error } = await query;

    if (error) {
      throw new Error(error.message || 'Erro ao consultar logs de auditoria.');
    }

    return {
      logs: (data || []) as unknown as AuditLogItem[],
      totalCount: count ?? 0,
    };
  },

  /**
   * Consulta simples dos logs de auditoria (compatibilidade)
   */
  async getAuditLogs(filters?: AuditFilters, limit: number = 100): Promise<AuditLogItem[]> {
    const res = await this.getAuditLogsPaged(filters, limit, filters?.offset ?? 0);
    return res.logs;
  },

  /**
   * Lista TODOS os colaboradores (ativos e inativos) para filtro de auditoria
   */
  async getAllAuditEmployees(): Promise<AuditEmployeeOption[]> {
    const { data, error } = await supabase
      .from('employees')
      .select('id, name, role, status')
      .order('name', { ascending: true });

    if (error) {
      throw new Error(error.message || 'Erro ao carregar colaboradores para auditoria.');
    }

    return (data || []) as AuditEmployeeOption[];
  },

  /**
   * Registra evento manual de auditoria
   */
  async recordAuditLog(
    action: string,
    entity: string,
    entityId: string,
    details: Record<string, unknown>,
    employeeId?: string | null
  ) {
    const { data, error } = await supabase
      .from('audit_logs')
      .insert({
        action,
        entity,
        entity_id: entityId || null,
        details: details as Json,
        employee_id: employeeId || null,
      })
      .select()
      .single();

    if (error) {
      console.error('Erro ao registrar audit log:', error);
      return null;
    }

    return data;
  },

  /**
   * Registra evento de segurança no log de auditoria
   */
  async logSecurityEvent(
    action: string,
    entity: string,
    entityId: string,
    details: Record<string, unknown>,
    employeeId?: string | null
  ) {
    return this.recordAuditLog(action, entity, entityId, details, employeeId);
  },
};
