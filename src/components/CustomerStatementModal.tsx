import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Download,
  FileText,
  MapPin,
  Package,
  Phone,
  ShoppingBag,
  X,
} from 'lucide-react';
import { formatPrice } from '../config/siteConfig';
import { PosSale, ShopCustomer } from '../types/fragrance';
import {
  STATEMENT_PERIOD_LABELS,
  StatementPeriod,
  computeCustomerStatementMetrics,
  downloadCustomerStatementPdf,
  filterOrdersByStatementPeriod,
  formatPaymentMethodLabel,
  getCustomerMatchedOrders,
} from '../utils/customerStatementPdf';
import { formatCustomerBranchLabel, formatWhatsAppDisplay } from '../utils/whatsapp';

interface CustomerStatementModalProps {
  customer: ShopCustomer;
  posSales: readonly PosSale[];
  onClose: () => void;
  onNotify: (title: string, subtitle: string) => void;
}

export const CustomerStatementModal: React.FC<CustomerStatementModalProps> = ({
  customer,
  posSales,
  onClose,
  onNotify,
}) => {
  const [period, setPeriod] = useState<StatementPeriod>('all');
  const [generatingPdf, setGeneratingPdf] = useState(false);

  const allMatchedOrders = useMemo(
    () => getCustomerMatchedOrders(customer, posSales),
    [customer, posSales]
  );

  const periodOrders = useMemo(
    () => filterOrdersByStatementPeriod(allMatchedOrders, period),
    [allMatchedOrders, period]
  );

  const metrics = useMemo(
    () => computeCustomerStatementMetrics(customer, periodOrders, period),
    [customer, periodOrders, period]
  );

  const handleDownloadPdf = async () => {
    setGeneratingPdf(true);
    try {
      const fileName = await downloadCustomerStatementPdf({
        customer,
        orders: periodOrders,
        period,
      });
      onNotify(
        'PDF Statement Downloaded',
        `Saved ${fileName} for ${customer.fullName}.`
      );
    } catch (err) {
      onNotify(
        'PDF Export Failed',
        err instanceof Error ? err.message : 'Unable to generate PDF statement.'
      );
    } finally {
      setGeneratingPdf(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`Customer statement for ${customer.fullName}`}
    >
      <div className="bg-white border border-[#E5E5E5] rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 bg-[#0A0A0A] text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white p-1 flex items-center justify-center overflow-hidden shrink-0">
              <img
                src="/assets/aistudio/aurahut_logo_a0bd1434.jpg"
                alt="AuraHut Co."
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#FACC15]">
                Customer Statement
              </p>
              <h2 className="text-base font-bold truncate">{customer.fullName}</h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={generatingPdf}
              onClick={() => void handleDownloadPdf()}
              className="px-4 py-2 rounded-xl bg-[#FACC15] hover:bg-[#EAB308] text-[#0A0A0A] text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{generatingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close statement"
              className="p-2 rounded-xl text-white/75 hover:text-white hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Customer Details & Period Filter */}
          <div className="bg-[#FAFAFB] border border-[#E5E5E5] rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5 text-xs text-[#525252]">
              <p className="text-sm font-bold text-[#0A0A0A]">{customer.fullName}</p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Phone className="w-3.5 h-3.5 text-[#737373]" />
                  {customer.whatsappNumber
                    ? formatWhatsAppDisplay(customer.whatsappNumber)
                    : 'No phone recorded'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#737373]" />
                  {formatCustomerBranchLabel(customer.preferredBranch)}
                  {customer.location ? ` · ${customer.location}` : ''}
                </span>
                {customer.inukaId && (
                  <span className="font-semibold text-[#0A0A0A]">
                    Inuka ID: {customer.inukaId}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#737373]">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  Member since{' '}
                  {customer.createdAtMs
                    ? new Date(customer.createdAtMs).toLocaleDateString('en-ZA')
                    : '—'}
                </span>
                {customer.lastPurchaseAtMs > 0 && (
                  <span>
                    Last purchase:{' '}
                    {new Date(customer.lastPurchaseAtMs).toLocaleDateString('en-ZA')}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {(['all', '30d', '90d', 'ytd'] as StatementPeriod[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                    period === p
                      ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                      : 'bg-white text-[#525252] border-[#E5E5E5] hover:border-[#0A0A0A]'
                  }`}
                >
                  {STATEMENT_PERIOD_LABELS[p]}
                </button>
              ))}
            </div>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-[#0A0A0A] text-white rounded-2xl p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#FACC15]">
                {period === 'all' ? 'Total Spent' : 'Period Spent'}
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums">
                {formatPrice(metrics.statementTotalSpend)}
              </p>
            </div>
            <div className="bg-white border border-[#E5E5E5] rounded-2xl p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#737373]">
                {period === 'all' ? 'Total Orders' : 'Period Orders'}
              </p>
              <p className="mt-1 text-lg font-bold text-[#0A0A0A] tabular-nums">
                {metrics.statementOrderCount}
              </p>
            </div>
            <div className="bg-white border border-[#E5E5E5] rounded-2xl p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#737373]">
                Items Ordered
              </p>
              <p className="mt-1 text-lg font-bold text-[#0A0A0A] tabular-nums">
                {metrics.totalUnitsOrdered}
              </p>
            </div>
            <div className="bg-white border border-[#E5E5E5] rounded-2xl p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#737373]">
                Avg. Order
              </p>
              <p className="mt-1 text-lg font-bold text-[#0A0A0A] tabular-nums">
                {formatPrice(metrics.averageOrderValue)}
              </p>
            </div>
          </div>

          {/* Itemized Orders */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0A0A0A] inline-flex items-center gap-1.5">
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Itemized Order History ({periodOrders.length})</span>
              </h3>
              <span className="text-[11px] text-[#737373]">
                {STATEMENT_PERIOD_LABELS[period]}
              </span>
            </div>

            {periodOrders.length === 0 ? (
              <div className="border border-dashed border-[#D4D4D4] rounded-2xl p-6 text-center space-y-1.5">
                <Package className="w-6 h-6 mx-auto text-[#737373]" />
                <p className="text-xs font-bold text-[#0A0A0A]">
                  No itemized POS receipts for {STATEMENT_PERIOD_LABELS[period].toLowerCase()}
                </p>
                <p className="text-[11px] text-[#525252] max-w-md mx-auto">
                  {period === 'all' && (customer.totalSpent > 0 || customer.totalPurchases > 0)
                    ? 'This customer has historical spend recorded on their profile (from before itemized POS receipts). It is included in the PDF statement below.'
                    : 'Future POS and online purchases linked to this customer will appear line-by-line here.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {periodOrders.map((order) => {
                  const isCancelled = order.status === 'cancelled';
                  const orderRef = `#${order.id.slice(-6).toUpperCase()}`;
                  return (
                    <div
                      key={order.id}
                      className={`border rounded-2xl overflow-hidden ${
                        isCancelled
                          ? 'border-[#FCA5A5] bg-[#FEF2F2]/40'
                          : 'border-[#E5E5E5] bg-white'
                      }`}
                    >
                      <div className="px-4 py-2.5 bg-[#FAFAFB] border-b border-[#E5E5E5] flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-[#0A0A0A] tabular-nums">
                            {new Date(order.createdAtMs).toLocaleDateString('en-ZA', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                          <span className="font-mono text-[11px] text-[#525252]">{orderRef}</span>
                          <span className="text-[11px] text-[#737373]">
                            ·{' '}
                            {order.branchId === 'mbabane'
                              ? 'Mbabane'
                              : order.branchId === 'mhlaleni'
                                ? 'Mhlaleni (Closed)'
                                : 'Manzini'}{' '}
                            ·{' '}
                            {formatPaymentMethodLabel(order.paymentMethod)} (
                            {order.source === 'online' ? 'Online' : 'In-Store'})
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                              isCancelled
                                ? 'bg-[#FEE2E2] text-[#991B1B]'
                                : order.status === 'pending'
                                  ? 'bg-[#FEF3C7] text-[#92400E]'
                                  : 'bg-[#DCFCE7] text-[#166534]'
                            }`}
                          >
                            {isCancelled ? 'Cancelled' : order.status === 'pending' ? 'Pending' : 'Paid'}
                          </span>
                          <span
                            className={`font-bold tabular-nums ${
                              isCancelled ? 'line-through text-[#737373]' : 'text-[#0A0A0A]'
                            }`}
                          >
                            {formatPrice(order.totalAmount)}
                          </span>
                        </div>
                      </div>

                      <div className="divide-y divide-[#F0F0F0]">
                        {order.items.map((item, idx) => (
                          <div
                            key={`${order.id}-${idx}`}
                            className="px-4 py-2 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-[#0A0A0A] truncate">
                                {item.productName || 'Fragrance'}
                                {item.size ? (
                                  <span className="text-[#525252] font-normal"> · {item.size}</span>
                                ) : null}
                              </p>
                              {item.priceTier === 'inuka-member-stock' && (
                                <span className="text-[10px] font-semibold text-[#A16207]">
                                  Inuka Member Stock Price
                                </span>
                              )}
                            </div>
                            <div className="text-right shrink-0 tabular-nums text-[#525252]">
                              <span>
                                {item.quantity} × {formatPrice(item.unitPrice)}
                              </span>
                              <span className="ml-3 font-semibold text-[#0A0A0A]">
                                {formatPrice(item.lineTotal)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>

                      {order.customerNote && (
                        <div className="px-4 py-2 bg-[#FAFAFA] border-t border-[#F0F0F0] text-[11px] text-[#737373] italic">
                          Note: {order.customerNote}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Historical / Imported Balance Reconciliation */}
            {period === 'all' &&
              (metrics.priorHistoricalSpend > 0.01 || metrics.priorHistoricalOrderCount > 0) && (
                <div className="p-3.5 rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-bold text-[#92400E]">Prior / Imported Account History</p>
                    <p className="text-[11px] text-[#78350F]">
                      {metrics.priorHistoricalOrderCount > 0
                        ? `${metrics.priorHistoricalOrderCount} earlier purchase(s) recorded before itemized POS receipts`
                        : 'Historical spend recorded on customer profile prior to itemized POS receipts'}
                      {customer.lastPurchasedPerfume && periodOrders.length === 0
                        ? ` · Last scent: ${customer.lastPurchasedPerfume}`
                        : ''}
                    </p>
                  </div>
                  <p className="font-bold text-[#0A0A0A] tabular-nums shrink-0">
                    {formatPrice(metrics.priorHistoricalSpend)}
                  </p>
                </div>
              )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#E5E5E5] bg-[#FAFAFA] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-[#525252] inline-flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-[#737373]" />
            <span>Generates a branded A4 PDF with AuraHut Co. letterhead and itemized orders.</span>
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#D4D4D4] text-xs font-semibold text-[#525252] hover:border-[#0A0A0A] hover:text-[#0A0A0A]"
            >
              Close
            </button>
            <button
              type="button"
              disabled={generatingPdf}
              onClick={() => void handleDownloadPdf()}
              className="px-4 py-2 rounded-xl bg-[#0A0A0A] hover:bg-[#262626] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-[#FACC15]" />
              <span>{generatingPdf ? 'Generating PDF...' : 'Download PDF Statement'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
