import { siteConfig } from '../config/siteConfig';
import { PosPaymentMethod, PosSale, ShopCustomer } from '../types/fragrance';
import {
  formatCustomerBranchLabel,
  formatWhatsAppDisplay,
  normalizeWhatsAppDigits,
} from './whatsapp';

export type StatementPeriod = 'all' | '30d' | '90d' | 'ytd';

export const STATEMENT_PERIOD_LABELS: Record<StatementPeriod, string> = {
  all: 'All Time',
  '30d': 'Last 30 Days',
  '90d': 'Last 90 Days',
  ytd: 'Year to Date',
};

const PAYMENT_METHOD_LABELS: Record<PosPaymentMethod, string> = {
  cash: 'Cash',
  momo: 'MTN MoMo',
  card: 'Card',
  eft: 'Bank EFT',
};

export function formatPaymentMethodLabel(method: PosPaymentMethod): string {
  return PAYMENT_METHOD_LABELS[method] ?? method.toUpperCase();
}

function formatMoneyPdf(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${siteConfig.currency.symbol}${safe.toLocaleString('en-ZA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatStatementDate(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleDateString('en-ZA', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Matches all POS / online orders belonging to a specific ShopCustomer by:
 * 1. Exact customerId link
 * 2. Normalized WhatsApp / phone digits (last 8 digits or exact)
 * 3. Exact Inuka member ID (when phone does not conflict)
 * 4. Exact customer name fallback (only on legacy sales without ID/phone)
 */
export function getCustomerMatchedOrders(
  customer: ShopCustomer,
  allSales: readonly PosSale[]
): PosSale[] {
  const custId = customer.id;
  const custDigits = normalizeWhatsAppDigits(customer.whatsappNumber);
  const custLast8 = custDigits.length >= 8 ? custDigits.slice(-8) : '';
  const custInuka = (customer.inukaId ?? '').trim().toLowerCase();
  const custName = customer.fullName.trim().toLowerCase();

  return allSales
    .filter((sale) => {
      if (sale.customerId && sale.customerId === custId) return true;

      const saleDigits = normalizeWhatsAppDigits(sale.customerPhone ?? '');
      if (custDigits && saleDigits) {
        if (saleDigits === custDigits) return true;
        if (custLast8 && saleDigits.length >= 8 && saleDigits.slice(-8) === custLast8) {
          return true;
        }
        // Conflicting phone numbers -> do not match on name/inuka
        return false;
      }

      const saleInuka = (sale.inukaMemberCode ?? '').trim().toLowerCase();
      if (custInuka && saleInuka && custInuka === saleInuka) return true;

      if (!saleDigits && custName.length >= 3) {
        const normalizedCustName = custName.replace(/\s+/g, ' ');
        const saleName = (sale.customerName ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
        if (saleName && saleName === normalizedCustName) return true;
      }

      return false;
    })
    .sort((a, b) => a.createdAtMs - b.createdAtMs);
}

export function filterOrdersByStatementPeriod(
  orders: readonly PosSale[],
  period: StatementPeriod,
  nowMs = Date.now()
): PosSale[] {
  if (period === 'all') return [...orders];
  if (period === '30d') {
    const cutoff = nowMs - 30 * 86400000;
    return orders.filter((o) => o.createdAtMs >= cutoff);
  }
  if (period === '90d') {
    const cutoff = nowMs - 90 * 86400000;
    return orders.filter((o) => o.createdAtMs >= cutoff);
  }
  const startOfYear = new Date(new Date(nowMs).getFullYear(), 0, 1).getTime();
  return orders.filter((o) => o.createdAtMs >= startOfYear);
}

export interface CustomerStatementMetrics {
  completedOrders: PosSale[];
  cancelledOrders: PosSale[];
  itemizedSpend: number;
  itemizedOrderCount: number;
  totalUnitsOrdered: number;
  priorHistoricalSpend: number;
  priorHistoricalOrderCount: number;
  statementTotalSpend: number;
  statementOrderCount: number;
  averageOrderValue: number;
}

export interface StatementLineRow {
  id: string;
  dateMs: number | null;
  dateLabel: string;
  description: string;
  quantity: number | null;
  amount: number;
  isPriorHistory?: boolean;
}

export function computeCustomerStatementMetrics(
  customer: ShopCustomer,
  periodOrders: readonly PosSale[],
  period: StatementPeriod
): CustomerStatementMetrics {
  const completedOrders = periodOrders.filter((o) => o.status !== 'cancelled');
  const cancelledOrders = periodOrders.filter((o) => o.status === 'cancelled');

  const itemizedSpend = completedOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
  const itemizedOrderCount = completedOrders.length;
  const totalUnitsOrdered = completedOrders.reduce(
    (sum, o) => sum + o.items.reduce((itemSum, it) => itemSum + Math.max(1, it.quantity || 1), 0),
    0
  );

  // For All-Time statements, reconcile imported/legacy historical purchases recorded on the customer profile
  const priorHistoricalSpend =
    period === 'all' ? Math.max(0, Math.round(((customer.totalSpent || 0) - itemizedSpend) * 100) / 100) : 0;
  const priorHistoricalOrderCount =
    period === 'all' ? Math.max(0, (customer.totalPurchases || 0) - itemizedOrderCount) : 0;

  const statementTotalSpend =
    period === 'all' ? Math.max(customer.totalSpent || 0, itemizedSpend) : itemizedSpend;
  const statementOrderCount =
    period === 'all' ? Math.max(customer.totalPurchases || 0, itemizedOrderCount) : itemizedOrderCount;
  const averageOrderValue =
    statementOrderCount > 0 ? statementTotalSpend / statementOrderCount : 0;

  return {
    completedOrders,
    cancelledOrders,
    itemizedSpend,
    itemizedOrderCount,
    totalUnitsOrdered,
    priorHistoricalSpend,
    priorHistoricalOrderCount,
    statementTotalSpend,
    statementOrderCount,
    averageOrderValue,
  };
}

/**
 * Produces a clean, flat, chronological list of purchases (Date, Item, Qty, Amount)
 * so the statement reads as an easy list leading to a single Total at the bottom.
 */
export function buildCustomerStatementRows(
  customer: ShopCustomer,
  periodOrders: readonly PosSale[],
  period: StatementPeriod
): {
  rows: StatementLineRow[];
  metrics: CustomerStatementMetrics;
} {
  const metrics = computeCustomerStatementMetrics(customer, periodOrders, period);
  const rows: StatementLineRow[] = [];

  if (
    period === 'all' &&
    (metrics.priorHistoricalSpend > 0.01 || metrics.priorHistoricalOrderCount > 0)
  ) {
    const priorNote = [
      metrics.priorHistoricalOrderCount > 0
        ? `Previous purchases (${metrics.priorHistoricalOrderCount} order${metrics.priorHistoricalOrderCount === 1 ? '' : 's'})`
        : 'Previous balance before itemized receipts',
      customer.lastPurchasedPerfume && metrics.completedOrders.length === 0
        ? `— ${customer.lastPurchasedPerfume}`
        : '',
    ]
      .filter(Boolean)
      .join(' ');

    rows.push({
      id: 'prior-history',
      dateMs: null,
      dateLabel: 'Earlier',
      description: priorNote,
      quantity: null,
      amount: metrics.priorHistoricalSpend,
      isPriorHistory: true,
    });
  }

  const chronologicalOrders = [...metrics.completedOrders].sort(
    (a, b) => a.createdAtMs - b.createdAtMs
  );

  for (const order of chronologicalOrders) {
    const dateLabel = formatStatementDate(order.createdAtMs);
    const items =
      order.items && order.items.length > 0
        ? order.items
        : [
            {
              productId: '',
              productName: 'Fragrance Purchase',
              size: '',
              quantity: 1,
              unitPrice: order.totalAmount,
              lineTotal: order.totalAmount,
            },
          ];

    let orderItemsSum = 0;
    items.forEach((item, idx) => {
      const baseName = (item.productName || 'Fragrance').trim();
      const sizeText = (item.size || '').trim();
      const hasSizeInName =
        sizeText.length > 0 && baseName.toLowerCase().includes(sizeText.toLowerCase());
      const description =
        sizeText && !hasSizeInName ? `${baseName} (${sizeText})` : baseName;
      const lineAmount = Number.isFinite(item.lineTotal)
        ? item.lineTotal
        : (item.unitPrice || 0) * Math.max(1, item.quantity || 1);
      orderItemsSum += lineAmount;

      rows.push({
        id: `${order.id}-${idx}`,
        dateMs: order.createdAtMs,
        dateLabel,
        description,
        quantity: Math.max(1, item.quantity || 1),
        amount: lineAmount,
      });
    });

    // If an order discount/adjustment makes the receipt total differ from line sums, show it cleanly
    const diff = Math.round(((order.totalAmount || 0) - orderItemsSum) * 100) / 100;
    if (Math.abs(diff) >= 0.01) {
      rows.push({
        id: `${order.id}-adj`,
        dateMs: order.createdAtMs,
        dateLabel,
        description:
          diff < 0
            ? order.discountCode
              ? `Discount (${order.discountCode})`
              : 'Order Discount'
            : 'Order Adjustment',
        quantity: null,
        amount: diff,
      });
    }
  }

  return { rows, metrics };
}

async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch('/assets/aistudio/aurahut_logo_a0bd1434.jpg');
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function sanitizeFileSlug(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'customer';
}

export async function downloadCustomerStatementPdf(options: {
  customer: ShopCustomer;
  orders: readonly PosSale[];
  period: StatementPeriod;
}): Promise<string> {
  const { customer, orders, period } = options;
  const { jsPDF } = await import('jspdf');

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const generatedAt = Date.now();
  const statementRef = `ST-${customer.id.slice(-6).toUpperCase()}-${new Date(generatedAt)
    .toISOString()
    .slice(0, 10)
    .replace(/-/g, '')}`;

  const { rows, metrics } = buildCustomerStatementRows(customer, orders, period);
  const logoDataUrl = await loadLogoDataUrl();

  // Simple 4-column table geometry: Date | Item | Qty | Amount
  const colDateX = margin + 3;
  const colItemX = margin + 32;
  const colItemW = 104;
  const colQtyX = margin + 150;
  const colAmountX = pageWidth - margin - 3;

  const drawTableHeader = (startY: number): number => {
    doc.setFillColor(244, 244, 245);
    doc.setDrawColor(229, 229, 229);
    doc.rect(margin, startY, contentWidth, 8, 'FD');
    doc.setTextColor(82, 82, 82);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.text('DATE', colDateX, startY + 5.3);
    doc.text('ITEM', colItemX, startY + 5.3);
    doc.text('QTY', colQtyX, startY + 5.3, { align: 'right' });
    doc.text('AMOUNT', colAmountX, startY + 5.3, { align: 'right' });
    return startY + 8;
  };

  const ensureSpace = (neededHeight: number, currentY: number, repeatHeader = false): number => {
    if (currentY + neededHeight <= pageHeight - 18) {
      return currentY;
    }
    doc.addPage();
    doc.setFillColor(10, 10, 10);
    doc.rect(0, 0, pageWidth, 12, 'F');
    doc.setTextColor(250, 204, 21);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(`${siteConfig.brandName} · CUSTOMER STATEMENT`, margin, 7.8);
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'normal');
    doc.text(`${customer.fullName} · ${statementRef}`, pageWidth - margin, 7.8, { align: 'right' });
    return repeatHeader ? drawTableHeader(18) : 18;
  };

  // --- TOP BRAND HEADER ---
  doc.setFillColor(10, 10, 10);
  doc.rect(0, 0, pageWidth, 30, 'F');
  doc.setFillColor(250, 204, 21);
  doc.rect(0, 30, pageWidth, 1.3, 'F');

  let brandTextX = margin;
  if (logoDataUrl) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(margin, 5.5, 19, 19, 2.5, 2.5, 'F');
      doc.addImage(logoDataUrl, 'JPEG', margin + 0.7, 6.2, 17.6, 17.6);
      brandTextX = margin + 23;
    } catch {
      brandTextX = margin;
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(siteConfig.brandName, brandTextX, 13.5);

  doc.setTextColor(212, 212, 212);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text('Manzini (+268 7841 1335)  |  Mbabane (+268 7953 4936)', brandTextX, 19.5);

  doc.setTextColor(250, 204, 21);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text('CUSTOMER STATEMENT', pageWidth - margin, 13, { align: 'right' });

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(
    `${STATEMENT_PERIOD_LABELS[period]}  ·  Issued ${formatStatementDate(generatedAt)}`,
    pageWidth - margin,
    19.2,
    { align: 'right' }
  );

  // --- COMPACT CUSTOMER INFO BAR ---
  let y = 37;
  doc.setFillColor(248, 248, 249);
  doc.setDrawColor(229, 229, 229);
  doc.roundedRect(margin, y, contentWidth, 18, 2, 2, 'FD');

  doc.setTextColor(10, 10, 10);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(customer.fullName || 'Valued Customer', margin + 4, y + 7.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(82, 82, 82);
  const leftDetails = [
    customer.whatsappNumber ? formatWhatsAppDisplay(customer.whatsappNumber) : '',
    formatCustomerBranchLabel(customer.preferredBranch),
    customer.location || '',
  ]
    .filter(Boolean)
    .join('  ·  ');
  doc.text(leftDetails || 'Customer Account', margin + 4, y + 13.5);

  doc.setFontSize(7.8);
  doc.setTextColor(115, 115, 115);
  doc.text(`Ref: ${statementRef}`, pageWidth - margin - 4, y + 7.2, { align: 'right' });
  if (customer.inukaId) {
    doc.text(`Inuka ID: ${customer.inukaId}`, pageWidth - margin - 4, y + 13.5, { align: 'right' });
  }

  y += 24;

  // --- SIMPLE PURCHASE LIST TABLE ---
  if (rows.length === 0) {
    doc.setFillColor(250, 250, 251);
    doc.setDrawColor(229, 229, 229);
    doc.roundedRect(margin, y, contentWidth, 18, 2, 2, 'FD');
    doc.setTextColor(82, 82, 82);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.text(
      `No purchases recorded for ${STATEMENT_PERIOD_LABELS[period]}.`,
      margin + 5,
      y + 10.5
    );
    y += 23;
  } else {
    y = drawTableHeader(y);

    rows.forEach((row, index) => {
      const descLines = doc.splitTextToSize(row.description, colItemW) as string[];
      const rowH = Math.max(7.2, descLines.length * 4.2 + 3);
      y = ensureSpace(rowH + 2, y, true);

      // Subtle zebra stripe for easy scanning
      if (row.isPriorHistory) {
        doc.setFillColor(255, 251, 235);
        doc.rect(margin, y, contentWidth, rowH, 'F');
      } else if (index % 2 === 1) {
        doc.setFillColor(250, 250, 251);
        doc.rect(margin, y, contentWidth, rowH, 'F');
      }

      doc.setDrawColor(238, 238, 238);
      doc.line(margin, y + rowH, pageWidth - margin, y + rowH);

      const textBaseline = y + 4.9;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.3);
      doc.setTextColor(82, 82, 82);
      doc.text(row.dateLabel, colDateX, textBaseline);

      doc.setFont('helvetica', row.isPriorHistory ? 'italic' : 'normal');
      doc.setTextColor(10, 10, 10);
      doc.text(descLines, colItemX, textBaseline);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(82, 82, 82);
      doc.text(row.quantity !== null ? `${row.quantity}` : '—', colQtyX, textBaseline, {
        align: 'right',
      });

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(10, 10, 10);
      doc.text(formatMoneyPdf(row.amount), colAmountX, textBaseline, { align: 'right' });

      y += rowH;
    });

    y += 4;
  }

  // --- TOTAL AT THE BOTTOM ---
  y = ensureSpace(20, y, false);
  doc.setFillColor(10, 10, 10);
  doc.roundedRect(margin, y, contentWidth, 14, 2, 2, 'F');

  doc.setTextColor(250, 204, 21);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('TOTAL', margin + 5, y + 6.4);

  doc.setTextColor(212, 212, 212);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  const summaryMeta = [
    `${metrics.statementOrderCount} order${metrics.statementOrderCount === 1 ? '' : 's'}`,
    metrics.totalUnitsOrdered > 0
      ? `${metrics.totalUnitsOrdered} item${metrics.totalUnitsOrdered === 1 ? '' : 's'}`
      : '',
    metrics.cancelledOrders.length > 0
      ? `${metrics.cancelledOrders.length} cancelled excluded`
      : '',
  ]
    .filter(Boolean)
    .join('  ·  ');
  doc.text(summaryMeta, margin + 5, y + 11.1);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(formatMoneyPdf(metrics.statementTotalSpend), pageWidth - margin - 5, y + 9.2, {
    align: 'right',
  });

  // --- PAGE FOOTERS ---
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(229, 229, 229);
    doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);
    doc.setTextColor(115, 115, 115);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.text(
      `Thank you for shopping with ${siteConfig.brandName} — Manzini & Mbabane, Eswatini`,
      margin,
      pageHeight - 7.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 7.5, {
      align: 'right',
    });
  }

  const dateStamp = new Date(generatedAt).toISOString().slice(0, 10);
  const fileName = `AuraHut-Statement-${sanitizeFileSlug(customer.fullName)}-${dateStamp}.pdf`;
  doc.save(fileName);
  return fileName;
}
