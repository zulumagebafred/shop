import React from 'react';
import { ArrowLeft, FileText, MapPin, MessageCircle, RotateCcw, ShieldCheck, Truck } from 'lucide-react';
import { formatPrice, siteConfig } from '../config/siteConfig';
import { AppPage, DRIVER_DELIVERY_FEE } from '../types/fragrance';
import { createWhatsAppUrl, openExternalUrl } from '../utils/whatsapp';

export type PolicyPageKey =
  | 'privacy-policy'
  | 'return-policy'
  | 'shipping-policy'
  | 'terms-of-service';

interface PolicyPageProps {
  policy: PolicyPageKey;
  onNavigate: (page: AppPage) => void;
}

interface PolicySection {
  heading: string;
  body: string[];
}

interface PolicyDocument {
  key: PolicyPageKey;
  label: string;
  kicker: string;
  title: string;
  summary: string;
  lastUpdated: string;
  icon: React.FC<{ className?: string }>;
  sections: PolicySection[];
}

const POLICIES: Record<PolicyPageKey, PolicyDocument> = {
  'privacy-policy': {
    key: 'privacy-policy',
    label: 'Privacy Policy',
    kicker: 'Data & Customer Trust',
    title: 'Privacy Policy',
    summary:
      'How AuraHut Co. collects, protects, and uses your contact details when shopping online or visiting our Manzini and Mbabane boutiques.',
    lastUpdated: 'December 2026',
    icon: ShieldCheck,
    sections: [
      {
        heading: '1. Information We Collect',
        body: [
          'When you place an order through our website, WhatsApp concierge, or at our Manzini and Mbabane store counters, we may collect your name, WhatsApp or phone number, preferred branch, delivery town or street address, and fragrance preferences.',
          'We do not collect or store raw payment card numbers on our servers. Card payments, mobile money (MoMo), or cash transactions are handled through verified payment partners or in person at our stores.',
        ],
      },
      {
        heading: '2. How We Use Your Information',
        body: [
          'Your details are used to confirm product availability, prepare orders and custom decants, coordinate driver or Post Office deliveries across Eswatini, and send thank-you receipts after a purchase.',
          'With your permission, we may occasionally message you via WhatsApp regarding restocks, new Arabian fragrance arrivals, or seasonal specials. You may opt out at any time by replying STOP or letting our team know.',
        ],
      },
      {
        heading: '3. Sharing & Referral Attribution',
        body: [
          'AuraHut Co. never sells, rents, or trades your personal contact information to third parties. Order delivery details are shared only with trusted dispatch drivers or Post Office courier services needed to deliver your parcel.',
          'When you apply an influencer referral code or promo coupon, only the code usage and order summary are recorded for discount verification and partner commission reconciliation.',
        ],
      },
      {
        heading: '4. Data Security & Your Rights',
        body: [
          'Customer and store records are protected with role-restricted cloud authentication. You may request to view, update, or remove your saved customer name and WhatsApp contact details at any time by contacting our Manzini or Mbabane branch.',
        ],
      },
    ],
  },
  'return-policy': {
    key: 'return-policy',
    label: 'Return Policy',
    kicker: 'Returns & Exchanges',
    title: 'Return & Exchange Policy',
    summary:
      'Clear guidelines for inspecting your fragrances upon pickup or delivery, exchanges on sealed bottles, and non-returnable custom decants.',
    lastUpdated: 'December 2026',
    icon: RotateCcw,
    sections: [
      {
        heading: '1. Inspection on Collection or Delivery',
        body: [
          'Please inspect your bottle, atomiser, or gift hamper immediately upon collection at our Manzini or Mbabane store, or upon receiving your parcel via driver or Post Office.',
          'If an item arrives damaged, leaking, or incorrect, notify us via WhatsApp within 24 hours with a clear photo of the parcel and bottle so we can resolve it promptly.',
        ],
      },
      {
        heading: '2. Sealed Full Bottles (7-Day Exchange Window)',
        body: [
          'Factory-sealed, unopened full-size perfumes in their original undamaged packaging may be exchanged or credited within 7 calendar days of purchase with valid proof of purchase.',
          'Returned bottles must have intact cellophane wrapping (where originally sealed), zero sprays used, and untouched atomisers.',
        ],
      },
      {
        heading: '3. Custom Decants & Unboxed Fragrances',
        body: [
          'Because 5ml, 10ml, 22ml, and custom travel decants are hand-filled fresh to order from authentic bottles, opened or custom-poured decants cannot be returned or exchanged for change of mind or scent preference.',
          'Original unboxed flacons and special clearance items are final sale unless verified defective or incorrectly supplied.',
        ],
      },
      {
        heading: '4. How to Request a Return or Exchange',
        body: [
          'Bring the item and your receipt or WhatsApp order confirmation to either our Manzini (Liqaga Center) or Mbabane (Swazi Centre / Piccadilly Complex) branch, or message our WhatsApp support line to arrange an inspection.',
        ],
      },
    ],
  },
  'shipping-policy': {
    key: 'shipping-policy',
    label: 'Shipping Policy',
    kicker: 'Eswatini Fulfilment',
    title: 'Shipping & Delivery Policy',
    summary:
      'Store pickup in Manzini and Mbabane, local driver delivery, and nationwide Post Office parcel dispatch across all regions of Eswatini.',
    lastUpdated: 'December 2026',
    icon: Truck,
    sections: [
      {
        heading: '1. Store Pickup — Manzini & Mbabane (Free)',
        body: [
          'Reserve online or via WhatsApp and collect at no extra charge from AuraHut Co. Manzini or AuraHut Co. Mbabane during trading hours (Mon–Fri 8am–5pm, Saturday 8am–3pm).',
          'Orders confirmed before 2:00 PM are typically ready for same-day pickup once stock at your chosen branch is confirmed.',
        ],
      },
      {
        heading: '2. Local Driver Delivery',
        body: [
          `Local driver delivery within Manzini and Mbabane town centres and surrounding corridors is available at a flat fee of ${formatPrice(DRIVER_DELIVERY_FEE)} per order.`,
          'Drivers contact you directly by phone or WhatsApp prior to arrival at your home, office, or agreed drop-off point.',
        ],
      },
      {
        heading: '3. Nationwide Post Office Parcel Dispatch',
        body: [
          'We dispatch securely padded parcels to towns across Hhohho, Manzini, Shiselweni, and Lubombo via Eswatini Post Office. Standard dispatch occurs within 1–2 business days after order and payment confirmation.',
          'Tracking details and collection branch notices are shared directly on WhatsApp as soon as your parcel is booked.',
        ],
      },
      {
        heading: '4. Order Verification & Delays',
        body: [
          'High-demand specials or inter-branch stock transfers between Manzini and Mbabane may add 1 business day to dispatch. Our team keeps you informed on WhatsApp every step of the way.',
        ],
      },
    ],
  },
  'terms-of-service': {
    key: 'terms-of-service',
    label: 'Terms of Service',
    kicker: 'Storefront Terms',
    title: 'Terms of Service',
    summary:
      'Terms governing browsing, ordering authentic Arabian perfumes, decants, promotions, and partner codes with AuraHut Co. Eswatini.',
    lastUpdated: 'December 2026',
    icon: FileText,
    sections: [
      {
        heading: '1. Authenticity & Product Descriptions',
        body: [
          'All fragrances sold by AuraHut Co. are 100% authentic scents sourced from reputable Arabian and international fragrance houses. Travel decants (such as 5ml, 10ml, and 22ml sprays) are rebottled directly by AuraHut Co. from genuine original bottles.',
          'Items marked Unboxed are authentic original house bottles sold without outer retail cardboard packaging.',
        ],
      },
      {
        heading: '2. Pricing, Specials & Stock Availability',
        body: [
          `All catalogue prices are displayed in ${siteConfig.currency.label} and are subject to in-store branch stock levels in Manzini and Mbabane. Promotional specials, weekly 5ml packs, and coupon discounts apply only while active and while stock lasts.`,
          'Inuka member stock prices apply strictly to eligible Inuka products upon verification of a valid Inuka member code.',
        ],
      },
      {
        heading: '3. Orders & Payment Confirmation',
        body: [
          'Submitting a cart or WhatsApp inquiry does not bind an order until stock availability is confirmed by our store team and payment (cash, MoMo, or card) is received or agreed upon for collection.',
          'We reserve the right to limit quantities or cancel duplicate/abusive promo or referral code applications.',
        ],
      },
      {
        heading: '4. Intellectual Property & Contact',
        body: [
          'All AuraHut Co. branding, curated bundle names, and website content belong to AuraHut Co. Third-party fragrance house names and trademarks belong to their respective owners and are used solely to identify authentic scents.',
        ],
      },
    ],
  },
};

const POLICY_ORDER: PolicyPageKey[] = [
  'privacy-policy',
  'return-policy',
  'shipping-policy',
  'terms-of-service',
];

export const PolicyPage: React.FC<PolicyPageProps> = ({ policy, onNavigate }) => {
  const doc = POLICIES[policy] ?? POLICIES['privacy-policy'];
  const ActiveIcon = doc.icon;

  const handleWhatsAppSupport = () => {
    const url = createWhatsAppUrl(
      `Hello AuraHut Co., I have a question regarding your ${doc.title}.`
    );
    if (url) {
      openExternalUrl(url);
    } else {
      onNavigate('stores');
    }
  };

  return (
    <div className="bg-white text-[#0A0A0A]">
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-16 sm:py-16 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#0A0A0A] hover:opacity-65 transition-opacity"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Storefront</span>
          </button>

          <span className="text-[11px] font-medium text-[#666666] tabular-nums">
            Last updated: {doc.lastUpdated}
          </span>
        </div>

        {/* Policy Switcher Tabs */}
        <nav
          aria-label="Store policies"
          className="flex flex-wrap items-center gap-2 border-b border-[#E5E5E5] pb-5"
        >
          {POLICY_ORDER.map((key) => {
            const item = POLICIES[key];
            const active = key === doc.key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onNavigate(key)}
                className={`px-4 py-2 rounded-full text-xs font-semibold tracking-wide transition-colors border ${
                  active
                    ? 'bg-[#0A0A0A] text-[#FACC15] border-[#0A0A0A]'
                    : 'bg-[#F6F6F7] text-[#404040] border-[#E5E5E5] hover:border-[#0A0A0A] hover:text-[#0A0A0A]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Header Card */}
        <header className="rounded-3xl bg-[#0A0A0A] text-white p-6 sm:p-10 space-y-4">
          <div className="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-[#FACC15] font-semibold">
            <ActiveIcon className="w-4 h-4 shrink-0" />
            <span>{doc.kicker}</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white">
            {doc.title}
          </h1>
          <p className="text-sm sm:text-base text-white/75 leading-relaxed max-w-3xl">
            {doc.summary}
          </p>
        </header>

        {/* Policy Sections */}
        <div className="space-y-5">
          {doc.sections.map((section) => (
            <article
              key={section.heading}
              className="rounded-2xl border border-[#E5E5E5] bg-[#FAFAFB] p-6 sm:p-7 space-y-3"
            >
              <h2 className="text-lg sm:text-xl font-bold text-[#0A0A0A]">
                {section.heading}
              </h2>
              <div className="space-y-2.5 text-sm sm:text-[15px] text-[#404040] leading-relaxed">
                {section.body.map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))}
              </div>
            </article>
          ))}
        </div>

        {/* Store & Support Contact Card */}
        <div className="rounded-2xl border border-[#E5E5E5] bg-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <h3 className="text-base sm:text-lg font-bold text-[#0A0A0A]">
              Questions about this policy?
            </h3>
            <p className="text-xs sm:text-sm text-[#525252]">
              Reach our Manzini or Mbabane store team directly for quick assistance.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleWhatsAppSupport}
              className="px-5 py-2.5 rounded-full bg-[#0A0A0A] text-white hover:bg-[#262626] transition-colors text-xs font-semibold uppercase tracking-wider inline-flex items-center gap-2"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#FACC15]" />
              <span>Message on WhatsApp</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('stores')}
              className="px-5 py-2.5 rounded-full border border-[#D4D4D4] text-[#0A0A0A] hover:border-[#0A0A0A] transition-colors text-xs font-semibold uppercase tracking-wider inline-flex items-center gap-2"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Our Stores</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
