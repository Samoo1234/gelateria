import { auditService } from '../auditService';

export interface ReceiptData {
  storeName?: string;
  storeAddress?: string;
  storeCnpj?: string;
  orderId?: string;
  orderNumber: string;
  createdAt: string;
  operatorName?: string;
  employeeId?: string | null;
  terminalCode?: string;
  items: {
    name: string;
    saleType: 'UNIT' | 'WEIGHT' | 'SCOOP';
    quantity: number;
    unitPrice: number;
    subtotal: number;
    containerName?: string;
    grossWeight?: number;
    tareWeight?: number;
    netWeight?: number;
    flavors?: string[];
    toppings?: string[];
    notes?: string;
  }[];
  subtotal: number;
  discount: number;
  total: number;
  payments: {
    method: string;
    amount: number;
    change?: number;
  }[];
  isReprint?: boolean;
}

export interface ReceiptPrinterAdapter {
  printReceipt(data: ReceiptData, widthMm?: 58 | 80): Promise<boolean>;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMoney(value: unknown): string {
  const num = Number(value ?? 0);
  return (Number.isFinite(num) ? num : 0).toFixed(2).replace('.', ',');
}

export class BrowserPrintAdapter implements ReceiptPrinterAdapter {
  async printReceipt(data: ReceiptData, widthMm: 58 | 80 = 80): Promise<boolean> {
    let printIframe: HTMLIFrameElement | null = null;
    try {
      const receiptHtml = this.generateReceiptHtml(data, widthMm);

      printIframe = document.createElement('iframe');
      printIframe.style.position = 'fixed';
      printIframe.style.right = '0';
      printIframe.style.bottom = '0';
      printIframe.style.width = '0';
      printIframe.style.height = '0';
      printIframe.style.border = '0';

      document.body.appendChild(printIframe);

      const frameWin = printIframe.contentWindow;
      const frameDoc = frameWin?.document;
      if (!frameWin || !frameDoc) {
        if (printIframe.parentNode) {
          printIframe.parentNode.removeChild(printIframe);
        }
        return false;
      }

      frameDoc.open();
      frameDoc.write(receiptHtml);
      frameDoc.close();

      await new Promise<void>((resolve) => {
        let cleaned = false;
        let fallbackTimer: number | undefined;
        let startTimer: number | undefined;

        const cleanup = () => {
          if (cleaned) return;
          cleaned = true;
          if (startTimer !== undefined) window.clearTimeout(startTimer);
          if (fallbackTimer !== undefined) window.clearTimeout(fallbackTimer);
          try {
            frameWin.removeEventListener('afterprint', cleanup);
          } catch {}
          if (printIframe && printIframe.parentNode) {
            printIframe.parentNode.removeChild(printIframe);
          }
          resolve();
        };

        try {
          frameWin.addEventListener('afterprint', cleanup, { once: true });
        } catch {}

        fallbackTimer = window.setTimeout(cleanup, 4000);
        startTimer = window.setTimeout(() => {
          try {
            frameWin.focus();
            frameWin.print();
          } catch (printErr) {
            console.error('Erro ao disparar diálogo de impressão:', printErr);
            cleanup();
          }
        }, 250);
      });

      if (data.isReprint) {
        await auditService.recordAuditLog(
          'RECEIPT_REPRINT',
          'orders',
          data.orderId || data.orderNumber,
          { order_number: data.orderNumber, width: `${widthMm}mm` },
          data.employeeId || null
        );
      }

      return true;
    } catch (err) {
      console.error('Falha ao imprimir comprovante:', err);
      if (printIframe && printIframe.parentNode) {
        printIframe.parentNode.removeChild(printIframe);
      }
      return false;
    }
  }

  generateReceiptHtml(data: ReceiptData, widthMm: 58 | 80): string {
    const pageWidth = widthMm === 58 ? '48mm' : '72mm';
    const fontScale = widthMm === 58 ? '10px' : '12px';

    const itemsHtml = data.items
      .map((item) => {
        const subLines: string[] = [];

        if (item.saleType === 'WEIGHT') {
          subLines.push(
            `<div class="sub-line">Líq: ${Number(item.netWeight || 0).toFixed(3)}kg (Bruto: ${Number(item.grossWeight || 0).toFixed(3)}kg / Tara: ${Number(item.tareWeight || 0).toFixed(3)}kg) x R$ ${formatMoney(item.unitPrice)}/kg</div>`
          );
        }

        if (item.containerName && !item.name.includes(item.containerName)) {
          subLines.push(`<div class="sub-line">Recipiente: ${escapeHtml(item.containerName)}</div>`);
        }

        if (item.saleType === 'SCOOP' && item.flavors && item.flavors.length > 0) {
          subLines.push(
            `<div class="sub-line">Sabores: ${item.flavors.map((f) => escapeHtml(f)).join(', ')}</div>`
          );
        }

        if (item.toppings && item.toppings.length > 0) {
          subLines.push(
            `<div class="sub-line">Adicionais: ${item.toppings.map((t) => escapeHtml(t)).join(', ')}</div>`
          );
        }

        if (item.notes && item.notes.trim() !== '') {
          subLines.push(`<div class="sub-line">Obs: ${escapeHtml(item.notes.trim())}</div>`);
        }

        return `
          <div class="item-row">
            <div class="item-name">${Number(item.quantity || 1)}x ${escapeHtml(item.name)}</div>
            <div class="item-price">R$ ${formatMoney(item.subtotal)}</div>
          </div>
          ${subLines.join('')}
        `;
      })
      .join('');

    const paymentsHtml = data.payments
      .map(
        (p) => `
          <div class="summary-row">
            <span>${escapeHtml(p.method)}:</span>
            <span>R$ ${formatMoney(p.amount)}</span>
          </div>
          ${
            p.change && Number(p.change) > 0
              ? `
            <div class="summary-row">
              <span>Troco:</span>
              <span>R$ ${formatMoney(p.change)}</span>
            </div>
          `
              : ''
          }
        `
      )
      .join('');

    const parsedDate = new Date(data.createdAt);
    const formattedDate = Number.isNaN(parsedDate.getTime())
      ? escapeHtml(data.createdAt)
      : escapeHtml(parsedDate.toLocaleString('pt-BR'));

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Comprovante - ${escapeHtml(data.orderNumber)}</title>
        <style>
          @page {
            margin: 0;
            size: ${pageWidth} auto;
          }
          body {
            margin: 0;
            padding: 4mm;
            font-family: 'Courier New', Courier, monospace;
            font-size: ${fontScale};
            line-height: 1.25;
            color: #000;
            background: #fff;
            width: ${pageWidth};
          }
          .center { text-align: center; }
          .bold { font-weight: bold; }
          .title { font-size: 1.2em; margin-bottom: 2px; }
          .divider { border-top: 1px dashed #000; margin: 4px 0; }
          .item-row { display: flex; justify-content: space-between; margin-top: 2px; }
          .item-name { flex: 1; word-break: break-word; padding-right: 4px; }
          .item-price { text-align: right; min-width: 55px; font-weight: bold; }
          .sub-line { font-size: 0.85em; color: #333; margin-left: 8px; }
          .summary-row { display: flex; justify-content: space-between; margin: 2px 0; }
          .total-row { display: flex; justify-content: space-between; font-size: 1.25em; font-weight: bold; margin: 4px 0; }
          .reprint-badge { border: 2px solid #000; padding: 2px; text-align: center; font-weight: bold; margin: 4px 0; }
        </style>
      </head>
      <body>
        <div class="center bold title">${escapeHtml(data.storeName || 'GELATO MANAGER')}</div>
        <div class="center">${escapeHtml(data.storeAddress || 'Balcão de Atendimento')}</div>
        ${data.storeCnpj ? `<div class="center">CNPJ: ${escapeHtml(data.storeCnpj)}</div>` : ''}
        <div class="center bold">*** COMPROVANTE NÃO FISCAL ***</div>

        ${data.isReprint ? '<div class="reprint-badge">*** REIMPRESSÃO DE COMPROVANTE ***</div>' : ''}

        <div class="divider"></div>
        <div><strong>Pedido:</strong> ${escapeHtml(data.orderNumber)}</div>
        <div><strong>Data:</strong> ${formattedDate}</div>
        ${data.operatorName ? `<div><strong>Operador:</strong> ${escapeHtml(data.operatorName)}</div>` : ''}
        ${data.terminalCode ? `<div><strong>Terminal:</strong> ${escapeHtml(data.terminalCode)}</div>` : ''}

        <div class="divider"></div>
        <div class="bold center">ITENS DO PEDIDO</div>
        <div class="divider"></div>
        ${itemsHtml}

        <div class="divider"></div>
        <div class="summary-row">
          <span>Subtotal:</span>
          <span>R$ ${formatMoney(data.subtotal)}</span>
        </div>
        ${
          Number(data.discount) > 0
            ? `
          <div class="summary-row">
            <span>Desconto:</span>
            <span>- R$ ${formatMoney(data.discount)}</span>
          </div>
        `
            : ''
        }
        <div class="total-row">
          <span>TOTAL:</span>
          <span>R$ ${formatMoney(data.total)}</span>
        </div>

        <div class="divider"></div>
        <div class="bold center">PAGAMENTO</div>
        ${paymentsHtml}

        <div class="divider"></div>
        <div class="center" style="font-size: 0.85em; margin-top: 6px;">
          Obrigado pela preferência!<br>
          Volte sempre.
        </div>
      </body>
      </html>
    `;
  }
}

export const defaultReceiptPrinter = new BrowserPrintAdapter();
