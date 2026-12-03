import { supabase } from '../lib/supabase';

function serializeSettingValue(value: unknown): { value: string; data_type: string } {
  if (typeof value === 'boolean') {
    return { value: value ? 'true' : 'false', data_type: 'boolean' };
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return { value: String(value), data_type: 'number' };
  }
  if (typeof value === 'object' && value !== null) {
    return { value: JSON.stringify(value), data_type: 'json' };
  }
  return { value: value === null || value === undefined ? '' : String(value), data_type: 'string' };
}

function parseSettingValue(rawValue: string | null, dataType: string | null): unknown {
  if (dataType === 'number') {
    const num = parseFloat(rawValue || '0');
    return Number.isFinite(num) ? num : 0;
  }
  if (dataType === 'boolean') {
    return rawValue === 'true';
  }
  if (dataType === 'json') {
    try {
      return JSON.parse(rawValue || '{}');
    } catch {
      return {};
    }
  }
  return rawValue ?? '';
}

export async function getSettings(): Promise<Record<string, any>> {
  const { data, error } = await supabase
    .from('settings')
    .select('key, value, data_type')
    .order('key');

  if (error) throw new Error(error.message || 'Falha ao carregar configurações.');

  const settingsObj: Record<string, any> = {};
  (data || []).forEach((setting) => {
    settingsObj[setting.key] = parseSettingValue(setting.value, setting.data_type);
  });

  return settingsObj;
}

export async function getSetting(key: string): Promise<any> {
  const { data, error } = await supabase
    .from('settings')
    .select('value, data_type')
    .eq('key', key)
    .maybeSingle();

  if (error) throw new Error(error.message || 'Falha ao carregar configuração.');
  if (!data) return null;

  return parseSettingValue(data.value, data.data_type);
}

export async function updateSetting(key: string, value: unknown) {
  const serialized = serializeSettingValue(value);

  const { data, error } = await supabase
    .from('settings')
    .upsert(
      {
        key,
        value: serialized.value,
        data_type: serialized.data_type,
      },
      { onConflict: 'key' }
    )
    .select()
    .single();

  if (error) throw new Error(error.message || 'Falha ao salvar configuração.');
  return data;
}

export async function updateSettings(settings: Record<string, unknown>): Promise<boolean> {
  const rows = Object.entries(settings).map(([key, value]) => {
    const serialized = serializeSettingValue(value);
    return {
      key,
      value: serialized.value,
      data_type: serialized.data_type,
    };
  });

  if (rows.length === 0) return true;

  const { error } = await supabase
    .from('settings')
    .upsert(rows, { onConflict: 'key' });

  if (error) throw new Error(error.message || 'Falha ao salvar configurações.');
  return true;
}
