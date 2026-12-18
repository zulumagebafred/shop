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

function formatDatePdf(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleDateString('en-ZA', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTimePdf(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  return `${d.toLocaleDateString('en-ZA', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })} ${d.toLocaleTimeString('en-ZA', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })}`;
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
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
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

  const metrics = computeCustomerStatementMetrics(customer, orders, period);
  const logoDataUrl = await loadLogoDataUrl();

  const ensureSpace = (neededHeight: number, currentY: number): number => {
    if (currentY + neededHeight <= pageHeight - 18) {
      return currentY;
    }
    doc.addPage();
    // Subtle continuation header on subsequent pages
    doc.setFillColor(10, 10, 10);
    doc.rect(0, 0, pageWidth, 12, 'F');
    doc.setTextColor(250, 204, 21);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(`${siteConfig.brandName} · CUSTOMER STATEMENT`, margin, 7.8);
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'normal');
    doc.text(`${customer.fullName} · ${statementRef}`, pageWidth - margin, 7.8, { align: 'right' });
    return 19;
  };

  // --- TOP BRAND HEADER ---
  doc.setFillColor(10, 10, 10);
  doc.rect(0, 0, pageWidth, 34, 'F');

  // Gold accent strip
  doc.setFillColor(250, 204, 21);
  doc.rect(0, 34, pageWidth, 1.4, 'F');

  let brandTextX = margin;
  if (logoDataUrl) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(margin, 6, 21, 21, 2.5, 2.5, 'F');
      doc.addImage(logoDataUrl, 'JPEG', margin + 0.8, 6.8, 19.4, 19.4);
      brandTextX = margin + 25;
    } catch {
      brandTextX = margin;
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(siteConfig.brandName, brandTextX, 14.5);

  doc.setTextColor(250, 204, 21);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(siteConfig.tagline.toUpperCase(), brandTextX, 19.5);

  doc.setTextColor(212, 212, 212);
  doc.setFontSize(7.5);
  doc.text('Manzini (+268 7841 1335)  |  Mbabane (+268 7953 4936)  |  Eswatini', brandTextX, 25.5);

  // Right header block
  doc.setTextColor(250, 204, 21);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('CUSTOMER STATEMENT', pageWidth - margin, 13.5, { align: 'right' });

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Ref: ${statementRef}`, pageWidth - margin, 19.2, { align: 'right' });
  doc.text(`Period: ${STATEMENT_PERIOD_LABELS[period]}`, pageWidth - margin, 23.8, {
    align: 'right',
  });
  doc.text(`Issued: ${formatDatePdf(generatedAt)}`, pageWidth - margin, 28.4, {
    align: 'right',
  });

  // --- CUSTOMER PROFILE & ACCOUNT SUMMARY ---
  let y = 42;

  doc.setFillColor(248, 248, 249);
  doc.setDrawColor(229, 229, 229);
  doc.roundedRect(margin, y, contentWidth, 28, 2.5, 2.5, 'FD');

  doc.setTextColor(115, 115, 115);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('STATEMENT FOR', margin + 4, y + 5.5);

  doc.setTextColor(10, 10, 10);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text(customer.fullName || 'Valued Customer', margin + 4, y + 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(64, 64, 64);
  const phoneLine = customer.whatsappNumber
    ? `Phone / WhatsApp: ${formatWhatsAppDisplay(customer.whatsappNumber)}`
    : 'Phone / WhatsApp: Not recorded';
  const branchLocationParts = [
    `Branch: ${formatCustomerBranchLabel(customer.preferredBranch)}`,
    customer.location ? `Location: ${customer.location}` : '',
  ].filter(Boolean);
  doc.text(phoneLine, margin + 4, y + 17.5);
  doc.text(branchLocationParts.join('  ·  '), margin + 4, y + 23);

  // Right side of profile box
  const rightMeta: string[] = [];
  if (customer.inukaId) rightMeta.push(`Inuka ID: ${customer.inukaId}`);
  if (customer.gender) rightMeta.push(`Profile: ${customer.gender}`);
  rightMeta.push(`Member Since: ${formatDatePdf(customer.createdAtMs)}`);
  rightMeta.push(
    `Last Purchase: ${customer.lastPurchaseAtMs ? formatDatePdf(customer.lastPurchaseAtMs) : '—'}`
  );
  if (customer.lastPurchasedPerfume) {
    rightMeta.push(`Latest Scent: ${customer.lastPurchasedPerfume.slice(0, 38)}`);
  }

  let metaY = y + 6.5;
  doc.setFontSize(7.8);
  doc.setTextColor(64, 64, 64);
  for (const line of rightMeta.slice(0, 4)) {
    doc.text(line, pageWidth - margin - 4, metaY, { align: 'right' });
    metaY += 5.2;
  }

  y += 33;

  // --- KPI SUMMARY STRIP ---
  const kpiGap = 3;
  const kpiW = (contentWidth - kpiGap * 3) / 4;
  const kpis = [
    {
      label: period === 'all' ? 'TOTAL SPENT' : 'PERIOD SPENT',
      value: formatMoneyPdf(metrics.statementTotalSpend),
      highlight: true,
    },
    {
      label: period === 'all' ? 'TOTAL ORDERS' : 'PERIOD ORDERS',
      value: `${metrics.statementOrderCount}`,
      highlight: false,
    },
    {
      label: 'ITEMS ORDERED',
      value: `${metrics.totalUnitsOrdered}`,
      highlight: false,
    },
    {
      label: 'AVG. ORDER',
      value: formatMoneyPdf(metrics.averageOrderValue),
      highlight: false,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = margin + idx * (kpiW + kpiGap);
    if (kpi.highlight) {
      doc.setFillColor(10, 10, 10);
      doc.setDrawColor(10, 10, 10);
      doc.roundedRect(x, y, kpiW, 17, 2, 2, 'FD');
      doc.setTextColor(250, 204, 21);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.text(kpi.label, x + 3.5, y + 5.8);
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(10.5);
      doc.text(kpi.value, x + 3.5, y + 12.8);
    } else {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(220, 220, 220);
      doc.roundedRect(x, y, kpiW, 17, 2, 2, 'FD');
      doc.setTextColor(115, 115, 115);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.text(kpi.label, x + 3.5, y + 5.8);
      doc.setTextColor(10, 10, 10);
      doc.setFontSize(10.5);
      doc.text(kpi.value, x + 3.5, y + 12.8);
    }
  });

  y += 23;

  // --- SECTION HEADING: ITEMIZED ORDER HISTORY ---
  doc.setTextColor(10, 10, 10);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`ORDER & PURCHASE HISTORY (${orders.length} itemized)`, margin, y);
  y += 4;

  // Table column geometry
  const colDateX = margin + 2;
  const colDescX = margin + 27;
  const colDescW = 79;
  const colBranchX = margin + 109;
  const colQtyX = margin + 141;
  const colUnitX = margin + 160;
  const colTotalX = pageWidth - margin - 2;

  const drawTableHeader = (startY: number): number => {
    doc.setFillColor(244, 244, 245);
    doc.setDrawColor(229, 229, 229);
    doc.rect(margin, startY, contentWidth, 7.5, 'FD');
    doc.setTextColor(82, 82, 82);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.text('DATE / REF', colDateX, startY + 5);
    doc.text('ITEM / PERFUME ORDERED', colDescX, startY + 5);
    doc.text('BRANCH & PAY', colBranchX, startY + 5);
    doc.text('QTY', colQtyX, startY + 5, { align: 'right' });
    doc.text('UNIT', colUnitX, startY + 5, { align: 'right' });
    doc.text('AMOUNT', colTotalX, startY + 5, { align: 'right' });
    return startY + 7.5;
  };

  if (orders.length === 0) {
    doc.setFillColor(250, 250, 251);
    doc.setDrawColor(229, 229, 229);
    doc.roundedRect(margin, y, contentWidth, 18, 2, 2, 'FD');
    doc.setTextColor(82, 82, 82);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const emptyMsg =
      period === 'all' && (customer.totalSpent > 0 || customer.totalPurchases > 0)
        ? 'No itemized POS receipts recorded yet. Historical spend imported on this customer profile is summarized below.'
        : `No itemized orders found for the selected period (${STATEMENT_PERIOD_LABELS[period]}).`;
    const wrappedEmpty = doc.splitTextToSize(emptyMsg, contentWidth - 10);
    doc.text(wrappedEmpty, margin + 5, y + 7.5);
    y += 22;
  } else {
    y = drawTableHeader(y);

    for (let orderIdx = 0; orderIdx < orders.length; orderIdx += 1) {
      const order = orders[orderIdx];
      const isCancelled = order.status === 'cancelled';
      const orderRef = `#${order.id.slice(-6).toUpperCase()}`;
      const branchLabel =
        order.branchId === 'mbabane'
          ? 'Mbabane'
          : order.branchId === 'mhlaleni'
            ? 'Mhlaleni (Closed)'
            : 'Manzini';
      const branchPay = `${branchLabel} · ${formatPaymentMethodLabel(order.paymentMethod)}`;
      const channelTag = order.source === 'online' ? 'Online' : 'In-Store';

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

      // Pre-calculate order block height so we don't awkwardly orphan a header
      const itemLinesList = items.map((item) => {
        const sizeLabel = item.size ? ` (${item.size})` : '';
        const tierLabel =
          item.priceTier === 'inuka-member-stock' ? ' [Inuka Member]' : '';
        const text = `${item.productName || 'Fragrance'}${sizeLabel}${tierLabel}`;
        return doc.splitTextToSize(text, colDescW) as string[];
      });

      const estimatedHeight =
        6 +
        itemLinesList.reduce((sum, lines) => sum + Math.max(5.2, lines.length * 3.8 + 1.4), 0) +
        (order.customerNote ? 4.5 : 0) +
        5.5;

      const nextY = ensureSpace(Math.min(estimatedHeight, 45), y);
      if (nextY !== y) {
        y = drawTableHeader(nextY);
      }

      // Order sub-header bar
      doc.setFillColor(isCancelled ? 254 : 250, isCancelled ? 242 : 250, isCancelled ? 242 : 251);
      doc.rect(margin, y, contentWidth, 6, 'F');
      doc.setDrawColor(229, 229, 229);
      doc.line(margin, y, pageWidth - margin, y);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(10, 10, 10);
      doc.text(`${formatDateTimePdf(order.createdAtMs)}  ·  ${orderRef}`, colDateX, y + 4.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(82, 82, 82);
      doc.text(`${branchPay} (${channelTag})`, colBranchX, y + 4.2);

      if (isCancelled) {
        doc.setTextColor(185, 28, 28);
        doc.setFont('helvetica', 'bold');
        doc.text('CANCELLED', colTotalX, y + 4.2, { align: 'right' });
      } else if (order.status === 'pending') {
        doc.setTextColor(180, 83, 9);
        doc.setFont('helvetica', 'bold');
        doc.text('PENDING', colTotalX, y + 4.2, { align: 'right' });
      } else {
        doc.setTextColor(21, 128, 61);
        doc.setFont('helvetica', 'bold');
        doc.text('PAID', colTotalX, y + 4.2, { align: 'right' });
      }

      y += 6.2;

      // Render each line item
      items.forEach((item, idx) => {
        const lines = itemLinesList[idx];
        const rowH = Math.max(5.2, lines.length * 3.8 + 1.5);
        const checkedY = ensureSpace(rowH + 6, y);
        if (checkedY !== y) {
          y = drawTableHeader(checkedY);
        }

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        if (isCancelled) {
          doc.setTextColor(150, 150, 150);
        } else {
          doc.setTextColor(23, 23, 23);
        }

        doc.text(lines, colDescX, y + 3.6);
        doc.text(`${item.quantity}`, colQtyX, y + 3.6, { align: 'right' });
        doc.text(formatMoneyPdf(item.unitPrice), colUnitX, y + 3.6, { align: 'right' });
        doc.setFont('helvetica', 'bold');
        doc.text(formatMoneyPdf(item.lineTotal), colTotalX, y + 3.6, { align: 'right' });

        y += rowH;
      });

      // Optional order note
      if (order.customerNote) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7.2);
        doc.setTextColor(115, 115, 115);
        const noteLines = doc.splitTextToSize(`Note: ${order.customerNote}`, colDescW + 40);
        doc.text(noteLines, colDescX, y + 2.8);
        y += noteLines.length * 3.6 + 1;
      }

      // Order subtotal row
      doc.setDrawColor(238, 238, 238);
      doc.line(colDescX, y + 0.5, pageWidth - margin, y + 0.5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(isCancelled ? 150 : 10, isCancelled ? 150 : 10, isCancelled ? 150 : 10);
      doc.text(
        isCancelled ? `Order ${orderRef} Total (Cancelled)` : `Order ${orderRef} Total`,
        colUnitX - 2,
        y + 4.4,
        { align: 'right' }
      );
      doc.text(formatMoneyPdf(order.totalAmount), colTotalX, y + 4.4, { align: 'right' });

      y += 6.5;
    }

    doc.setDrawColor(200, 200, 200);
    doc.line(margin, y, pageWidth - margin, y);
    y += 4;
  }

  // --- HISTORICAL / IMPORTED BALANCE RECONCILIATION (IF ANY) ---
  if (
    period === 'all' &&
    (metrics.priorHistoricalSpend > 0.01 || metrics.priorHistoricalOrderCount > 0)
  ) {
    y = ensureSpace(20, y);
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(253, 230, 138);
    doc.roundedRect(margin, y, contentWidth, 14, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(146, 64, 14);
    doc.text('Prior / Imported Account History', margin + 4, y + 5.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 53, 15);
    const priorDetail = [
      metrics.priorHistoricalOrderCount > 0
        ? `${metrics.priorHistoricalOrderCount} earlier order(s)`
        : 'Historical spend recorded prior to itemized POS tracking',
      customer.lastPurchasedPerfume && orders.length === 0
        ? `Last scent noted: ${customer.lastPurchasedPerfume}`
        : '',
    ]
      .filter(Boolean)
      .join(' · ');
    doc.text(priorDetail, margin + 4, y + 10.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(10, 10, 10);
    doc.text(formatMoneyPdf(metrics.priorHistoricalSpend), pageWidth - margin - 4, y + 8.5, {
      align: 'right',
    });

    y += 18;
  }

  // --- GRAND TOTAL BOX ---
  y = ensureSpace(24, y);
  doc.setFillColor(10, 10, 10);
  doc.roundedRect(margin, y, contentWidth, 16, 2.5, 2.5, 'F');

  doc.setTextColor(250, 204, 21);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(
    period === 'all'
      ? `TOTAL LIFETIME PURCHASES (${metrics.statementOrderCount} ORDERS)`
      : `TOTAL ${STATEMENT_PERIOD_LABELS[period].toUpperCase()} (${metrics.statementOrderCount} ORDERS)`,
    margin + 5,
    y + 6.5
  );

  doc.setTextColor(212, 212, 212);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  doc.text(
    `Includes ${metrics.completedOrders.length} completed itemized receipt(s)` +
      (metrics.cancelledOrders.length > 0
        ? ` · ${metrics.cancelledOrders.length} cancelled order(s) excluded`
        : ''),
    margin + 5,
    y + 11.8
  );

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(formatMoneyPdf(metrics.statementTotalSpend), pageWidth - margin - 5, y + 10.2, {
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
