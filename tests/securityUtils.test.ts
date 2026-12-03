import { describe, it, expect, vi } from 'vitest';
import { sanitizeCsvCell, buildCsvContent } from '../lib/csvExport';

vi.mock('../services/auditService', () => ({
  auditService: {
    recordAuditLog: vi.fn().mockResolvedValue(null),
  },
}));

import { BrowserPrintAdapter } from '../services/printer/ReceiptPrinterAdapter';

describe('securityUtils', () => {
  describe('CSV Export CWE-1236 neutralization', () => {
    it('prefixes formula-injection triggers with single quote and quotes cells', () => {
      expect(sanitizeCsvCell('=CMD|\' /C calc\'!A0')).toBe('"\'=CMD|\' /C calc\'!A0"');
      expect(sanitizeCsvCell('+SUM(A1:A2)')).toBe('"\'+SUM(A1:A2)"');
      expect(sanitizeCsvCell('-1+1')).toBe('"\'-1+1"');
      expect(sanitizeCsvCell('@HYPERLINK("http://evil")')).toBe('"\'@HYPERLINK(""http://evil"")"');
      expect(sanitizeCsvCell('\t=2+2')).toBe('"\'\t=2+2"');
      expect(sanitizeCsvCell('  =1+1')).toBe('"\'  =1+1"');
    });

    it('escapes double quotes and prepends UTF-8 BOM in CSV output', () => {
      const csv = buildCsvContent(['Produto', 'Valor'], [['Sorvete "Especial"', '12,50']]);
      expect(csv.startsWith('\uFEFF')).toBe(true);
      expect(csv).toContain('"Sorvete ""Especial"""');
    });
  });

  describe('BrowserPrintAdapter HTML XSS escaping', () => {
    it('escapes dangerous HTML/script payloads in store, operator, item, and flavor names', () => {
      const adapter = new BrowserPrintAdapter();
      const html = adapter.generateReceiptHtml(
        {
          storeName: '<script>alert("store")</script>',
          storeAddress: 'Rua "A" <img src=x onerror=alert(1)>',
          orderNumber: 'ORD-001',
          createdAt: '2026-12-03T18:00:00.000Z',
          operatorName: '<b>Carlos</b>',
          terminalCode: 'PDV<1>',
          items: [
            {
              name: '<svg onload=alert(2)>Casquinha',
              saleType: 'SCOOP',
              quantity: 1,
              unitPrice: 12,
              subtotal: 12,
              containerName: 'Copo <script>',
              flavors: ['<img src=x onerror=alert(3)>Pistache'],
              toppings: ['"Calda" & <i>Choco</i>'],
              notes: "Sem 'glúten' <script>",
            },
          ],
          subtotal: 12,
          discount: 0,
          total: 12,
          payments: [{ method: 'PIX<x>', amount: 12 }],
        },
        80
      );

      expect(html).not.toContain('<script>');
      expect(html).not.toContain('<svg onload=');
      expect(html).not.toContain('<img src=x');
      expect(html).toContain('&lt;script&gt;alert(&quot;store&quot;)&lt;/script&gt;');
      expect(html).toContain('&lt;svg onload=alert(2)&gt;Casquinha');
      expect(html).toContain('&lt;img src=x onerror=alert(3)&gt;Pistache');
      expect(html).toContain('&#39;glúten&#39;');
    });
  });
});
