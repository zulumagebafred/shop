import React, { useMemo, useState } from 'react';
import { Download, FileText, MapPin, Package, Phone, X } from 'lucide-react';
import { formatPrice } from '../config/siteConfig';
import { PosSale, ShopCustomer } from '../types/fragrance';
import {
  STATEMENT_PERIOD_LABELS,
  StatementPeriod,
  buildCustomerStatementRows,
  downloadCustomerStatementPdf,
  filterOrdersByStatementPeriod,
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

  const { rows, metrics } = useMemo(
    () => buildCustomerStatementRows(customer, periodOrders, period),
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
      <div className="bg-white border border-[#E5E5E5] rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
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
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Customer Details & Period Filter */}
          <div className="bg-[#FAFAFB] border border-[#E5E5E5] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 text-xs text-[#525252]">
              <p className="text-sm font-bold text-[#0A0A0A]">{customer.fullName}</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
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

          {/* Simple Statement List + Bottom Total */}
          {rows.length === 0 ? (
            <div className="border border-dashed border-[#D4D4D4] rounded-2xl p-8 text-center space-y-1.5">
              <Package className="w-6 h-6 mx-auto text-[#737373]" />
              <p className="text-xs font-bold text-[#0A0A0A]">
                No purchases recorded for {STATEMENT_PERIOD_LABELS[period].toLowerCase()}
              </p>
              <p className="text-[11px] text-[#525252] max-w-md mx-auto">
                Purchases linked to this customer will appear here as a clean list by date.
              </p>
            </div>
          ) : (
            <div className="border border-[#E5E5E5] rounded-2xl overflow-hidden bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F4F4F5] border-b border-[#E5E5E5] text-[10px] font-bold uppercase tracking-wider text-[#525252]">
                      <th className="py-2.5 px-4 whitespace-nowrap w-28">Date</th>
                      <th className="py-2.5 px-3">Item</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap w-16">Qty</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap w-28">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F0F0]">
                    {rows.map((row, idx) => (
                      <tr
                        key={row.id}
                        className={
                          row.isPriorHistory
                            ? 'bg-[#FFFBEB]'
                            : idx % 2 === 1
                              ? 'bg-[#FAFAFB]'
                              : 'bg-white'
                        }
                      >
                        <td className="py-2.5 px-4 whitespace-nowrap text-[#525252] tabular-nums">
                          {row.dateLabel}
                        </td>
                        <td
                          className={`py-2.5 px-3 ${
                            row.isPriorHistory
                              ? 'italic text-[#92400E]'
                              : 'font-medium text-[#0A0A0A]'
                          }`}
                        >
                          {row.description}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#525252] tabular-nums">
                          {row.quantity !== null ? row.quantity : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold text-[#0A0A0A] tabular-nums whitespace-nowrap">
                          {formatPrice(row.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#0A0A0A] text-white">
                      <td colSpan={3} className="py-3.5 px-4">
                        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                          <span className="text-xs font-bold uppercase tracking-wider text-[#FACC15]">
                            Total
                          </span>
                          <span className="text-[11px] text-[#D4D4D4]">
                            {metrics.statementOrderCount} order
                            {metrics.statementOrderCount === 1 ? '' : 's'}
                            {metrics.totalUnitsOrdered > 0
                              ? ` · ${metrics.totalUnitsOrdered} item${metrics.totalUnitsOrdered === 1 ? '' : 's'}`
                              : ''}
                            {metrics.cancelledOrders.length > 0
                              ? ` · ${metrics.cancelledOrders.length} cancelled excluded`
                              : ''}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right text-base font-bold tabular-nums whitespace-nowrap">
                        {formatPrice(metrics.statementTotalSpend)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#E5E5E5] bg-[#FAFAFA] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-[#525252] inline-flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-[#737373]" />
            <span>Clean A4 PDF statement with dates, items, and total at the bottom.</span>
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
