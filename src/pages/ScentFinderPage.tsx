import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { ProductCard } from '../components/ProductCard';
import { useStore } from '../context/StoreContext';
import { BottleSize, FragranceProduct, PriceRangeFilter } from '../types/fragrance';
import { matchesPriceRange } from '../utils/pricing';

interface ScentFinderPageProps {
  onSelectProduct: (product: FragranceProduct) => void;
  onQuickWhatsApp: (product: FragranceProduct) => void;
  onAddToBasket: (product: FragranceProduct, size: BottleSize, quantity: number) => void;
  onExploreShop: () => void;
}

type TargetGender = 'Women' | 'Men' | 'Unisex' | 'All';
type EventType = 'everyday' | 'date-night' | 'wedding-event' | 'weekend-outdoor';
type ScentVibe = 'fresh' | 'sweet' | 'warm' | 'oud' | 'beginner';
type StrengthLevel = 'subtle' | 'balanced' | 'bold';

interface QuizAnswers {
  gender: TargetGender | null;
  event: EventType | null;
  vibe: ScentVibe | null;
  strength: StrengthLevel | null;
  budget: PriceRangeFilter | null;
}

const BUDGET_LABELS: Record<PriceRangeFilter, string> = {
  'under-300': 'Under R300',
  'under-500': 'Under R500',
  'under-800': 'Under R800',
  '800-plus': 'R800+',
  all: 'Any Budget',
};

const EVENT_KEYWORDS: Record<EventType, string[]> = {
  everyday: ['bergamot', 'citrus', 'lavender', 'musk', 'apple', 'fresh', 'clean', 'sage', 'mint', 'neroli'],
  'date-night': ['vanilla', 'amber', 'praline', 'rose', 'tonka', 'saffron', 'cinnamon', 'jasmine', 'honey', 'caramel'],
  'wedding-event': ['oud', 'saffron', 'rose', 'amber', 'incense', 'leather', 'cardamom', 'praline', 'agarwood', 'musk'],
  'weekend-outdoor': ['pineapple', 'lemon', 'bergamot', 'marine', 'aquatic', 'mint', 'plum', 'coconut', 'citrus', 'peach'],
};

const VIBE_KEYWORDS: Record<ScentVibe, string[]> = {
  fresh: ['bergamot', 'lemon', 'citrus', 'mint', 'apple', 'pineapple', 'marine', 'aquatic', 'lavender', 'birch', 'fresh'],
  sweet: ['vanilla', 'praline', 'tonka', 'caramel', 'honey', 'sweet', 'orchid', 'coconut', 'marshmallow', 'sugar', 'strawberry'],
  warm: ['amber', 'saffron', 'cinnamon', 'nutmeg', 'cardamom', 'rose', 'jasmine', 'patchouli', 'spiced', 'dates'],
  oud: ['oud', 'agarwood', 'leather', 'cedar', 'sandalwood', 'smoke', 'tobacco', 'woods', 'vetiver', 'incense'],
  beginner: ['vanilla', 'bergamot', 'musk', 'amber', 'apple', 'rose'],
};

const STRENGTH_KEYWORDS: Record<StrengthLevel, string[]> = {
  subtle: ['musk', 'neroli', 'lavender', 'bergamot', 'peach', 'white', 'soft', 'powdery', 'airy'],
  balanced: ['amber', 'vanilla', 'apple', 'rose', 'jasmine', 'tonka', 'cardamom', 'sage'],
  bold: ['oud', 'agarwood', 'leather', 'saffron', 'smoke', 'tobacco', 'praline', 'cinnamon', 'incense'],
};

const EVENT_LABELS: Record<EventType, string> = {
  everyday: 'Everyday & Office',
  'date-night': 'Date Night & Evening',
  'wedding-event': 'Wedding & Big Event',
  'weekend-outdoor': 'Hot Day & Casual Weekend',
};

const VIBE_LABELS: Record<ScentVibe, string> = {
  fresh: 'Fresh & Crisp',
  sweet: 'Sweet & Creamy',
  warm: 'Warm & Spiced',
  oud: 'Deep Oud & Woods',
  beginner: 'Crowd-Pleasing Bestseller',
};

function scoreProductForQuiz(
  product: FragranceProduct,
  answers: QuizAnswers
): { score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];

  if (product.availability === 'Out of Stock') {
    score -= 100;
  } else if (product.availability === 'In Stock') {
    score += 12;
  }

  // 1. Gender / Category fit
  if (answers.gender && answers.gender !== 'All') {
    if (product.category === answers.gender) {
      score += 40;
    } else if (product.category === 'Unisex') {
      score += 22;
    } else {
      score -= 30;
    }
  } else {
    score += 10;
  }

  const allNotes = [
    ...product.notes.top,
    ...product.notes.heart,
    ...product.notes.base,
  ]
    .join(' ')
    .toLowerCase();
  const searchable = `${allNotes} ${product.description} ${product.name}`.toLowerCase();

  // 2. Event match
  if (answers.event) {
    const matches = EVENT_KEYWORDS[answers.event].filter((kw) => searchable.includes(kw));
    score += matches.length * 9;
    if (matches.length > 0) {
      reasons.push(`Great for ${EVENT_LABELS[answers.event]}`);
    }
  }

  // 3. Vibe match
  if (answers.vibe) {
    const matches = VIBE_KEYWORDS[answers.vibe].filter((kw) => searchable.includes(kw));
    score += matches.length * 11;
    if (answers.vibe === 'beginner' && (product.bestseller || product.featured)) {
      score += 24;
      reasons.push('Easy-to-love bestseller for beginners');
    } else if (matches.length > 0) {
      reasons.push(`Matches your ${VIBE_LABELS[answers.vibe]} taste`);
    }
  }

  // 4. Strength match
  if (answers.strength) {
    const matches = STRENGTH_KEYWORDS[answers.strength].filter((kw) =>
      searchable.includes(kw)
    );
    score += matches.length * 7;
    if (
      answers.strength === 'bold' &&
      product.concentration.toLowerCase().includes('extrait')
    ) {
      score += 12;
    }
  }

  if (product.bestseller) score += 8;
  if (product.featured) score += 5;
  if (product.onSpecial) score += 3;

  // 5. Budget match
  if (answers.budget && answers.budget !== 'all') {
    if (matchesPriceRange(product, answers.budget)) {
      score += 35;
      reasons.push(`Fits your ${BUDGET_LABELS[answers.budget]} budget`);
    } else {
      score -= 45;
    }
  }

  if (reasons.length === 0) {
    reasons.push('Balanced signature blend from our curated house');
  }

  return { score, reasons };
}

export const ScentFinderPage: React.FC<ScentFinderPageProps> = ({
  onSelectProduct,
  onQuickWhatsApp,
  onAddToBasket,
  onExploreShop,
}) => {
  const { perfumes } = useStore();
  const [step, setStep] = useState<number>(0);
  const [answers, setAnswers] = useState<QuizAnswers>({
    gender: null,
    event: null,
    vibe: null,
    strength: null,
    budget: null,
  });

  const totalSteps = 5;
  const isComplete = step >= totalSteps;

  const recommendations = useMemo(() => {
    if (!isComplete || perfumes.length === 0) return [];
    const scored = perfumes
      .map((product) => ({
        product,
        ...scoreProductForQuiz(product, answers),
      }))
      .sort((a, b) => b.score - a.score);

    return scored.slice(0, 3);
  }, [isComplete, perfumes, answers]);

  const handleRestart = () => {
    setAnswers({ gender: null, event: null, vibe: null, strength: null, budget: null });
    setStep(0);
  };

  const selectAndAdvance = <K extends keyof QuizAnswers>(
    key: K,
    value: NonNullable<QuizAnswers[K]>
  ) => {
    setAnswers((prev) => ({ ...prev, [key]: value }));
    setStep((prev) => Math.min(totalSteps, prev + 1));
  };

  return (
    <div className="bg-white min-h-[80dvh]">
      {/* Header */}
      <section className="bg-[#0A0A0A] text-white border-b border-white/10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 text-center space-y-4">
          <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#FACC15] text-[#0A0A0A] text-[10px] font-bold uppercase tracking-[0.2em]">
            <Compass className="w-3.5 h-3.5" />
            <span>Personal Fragrance Concierge</span>
          </span>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight">
            Find Your Signature Scent
          </h1>
          <p className="text-sm sm:text-base text-white/75 max-w-2xl mx-auto leading-relaxed">
            New to fragrances or dressing for a special event? Answer 5 quick questions and we&apos;ll recommend 3 perfumes tailored to your vibe, occasion, and budget.
          </p>
        </div>
      </section>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        {!isComplete ? (
          <div className="max-w-2xl mx-auto space-y-8">
            {/* Progress Bar */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#525252]">
                <span>
                  Question {step + 1} of {totalSteps}
                </span>
                <span>{Math.round(((step + 1) / totalSteps) * 100)}%</span>
              </div>
              <div className="h-2 bg-[#F4F4F5] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#0A0A0A] transition-all duration-300"
                  style={{ width: `${((step + 1) / totalSteps) * 100}%` }}
                />
              </div>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={step}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.18 }}
                className="bg-[#F6F6F7] border border-[#E5E5E5] rounded-3xl p-6 sm:p-8 space-y-6"
              >
                {step === 0 && (
                  <>
                    <div className="space-y-1.5">
                      <h2 className="text-xl sm:text-2xl font-bold text-[#0A0A0A]">
                        Who is this fragrance for?
                      </h2>
                      <p className="text-xs sm:text-sm text-[#525252]">
                        Choose the style you prefer — unisex scents work wonderfully for anyone.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(
                        [
                          { id: 'Women', title: 'For Women', desc: 'Floral, sweet, creamy & elegant' },
                          { id: 'Men', title: 'For Men', desc: 'Fresh, woody, spicy & commanding' },
                          { id: 'Unisex', title: 'Unisex / Shared', desc: 'Modern amber, oud & musk blends' },
                          { id: 'All', title: 'Open to Anything', desc: 'Show me the best matches overall' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => selectAndAdvance('gender', opt.id)}
                          className={`p-4 rounded-2xl border text-left transition-all flex items-start justify-between gap-3 ${
                            answers.gender === opt.id
                              ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                              : 'bg-white text-[#0A0A0A] border-[#D4D4D4] hover:border-[#0A0A0A]'
                          }`}
                        >
                          <div>
                            <p className="text-sm font-bold">{opt.title}</p>
                            <p
                              className={`text-xs mt-1 ${
                                answers.gender === opt.id ? 'text-white/75' : 'text-[#525252]'
                              }`}
                            >
                              {opt.desc}
                            </p>
                          </div>
                          <ArrowRight className="w-4 h-4 shrink-0 mt-1 opacity-60" />
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {step === 1 && (
                  <>
                    <div className="space-y-1.5">
                      <h2 className="text-xl sm:text-2xl font-bold text-[#0A0A0A]">
                        What occasion or event are you wearing it to?
                      </h2>
                      <p className="text-xs sm:text-sm text-[#525252]">
                        Different events call for different projection and warmth.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(
                        [
                          { id: 'everyday', title: 'Everyday & Office', desc: 'Clean, polished & easy to wear daily' },
                          { id: 'date-night', title: 'Date Night & Evening', desc: 'Warm, magnetic & memorable up close' },
                          { id: 'wedding-event', title: 'Wedding / Big Event', desc: 'Luxurious, bold & lasts all celebration' },
                          { id: 'weekend-outdoor', title: 'Hot Day & Weekend', desc: 'Crisp, refreshing & uplifting outdoors' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => selectAndAdvance('event', opt.id)}
                          className={`p-4 rounded-2xl border text-left transition-all flex items-start justify-between gap-3 ${
                            answers.event === opt.id
                              ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                              : 'bg-white text-[#0A0A0A] border-[#D4D4D4] hover:border-[#0A0A0A]'
                          }`}
                        >
                          <div>
                            <p className="text-sm font-bold">{opt.title}</p>
                            <p
                              className={`text-xs mt-1 ${
                                answers.event === opt.id ? 'text-white/75' : 'text-[#525252]'
                              }`}
                            >
                              {opt.desc}
                            </p>
                          </div>
                          <ArrowRight className="w-4 h-4 shrink-0 mt-1 opacity-60" />
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {step === 2 && (
                  <>
                    <div className="space-y-1.5">
                      <h2 className="text-xl sm:text-2xl font-bold text-[#0A0A0A]">
                        Which scent vibe sounds best to you?
                      </h2>
                      <p className="text-xs sm:text-sm text-[#525252]">
                        Don&apos;t know fragrance notes yet? Pick the beginner-friendly option!
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-3">
                      {(
                        [
                          { id: 'beginner', title: "I'm New — Recommend Crowd-Pleasing Bestsellers", desc: 'Safe, compliment-getting scents loved by almost everyone' },
                          { id: 'fresh', title: 'Fresh, Clean & Citrusy', desc: 'Lemon, bergamot, crisp apple, mint & airy clean musk' },
                          { id: 'sweet', title: 'Sweet, Vanilla & Creamy', desc: 'Vanilla, praline, caramel, orchid & soft warm sweetness' },
                          { id: 'warm', title: 'Warm, Spiced & Amber', desc: 'Saffron, cinnamon, golden amber & rich floral depth' },
                          { id: 'oud', title: 'Deep Oud, Leather & Woods', desc: 'Smoky agarwood, cedarwood, leather & Arabian richness' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => selectAndAdvance('vibe', opt.id)}
                          className={`p-4 rounded-2xl border text-left transition-all flex items-center justify-between gap-3 ${
                            answers.vibe === opt.id
                              ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                              : 'bg-white text-[#0A0A0A] border-[#D4D4D4] hover:border-[#0A0A0A]'
                          }`}
                        >
                          <div>
                            <p className="text-sm font-bold">{opt.title}</p>
                            <p
                              className={`text-xs mt-0.5 ${
                                answers.vibe === opt.id ? 'text-white/75' : 'text-[#525252]'
                              }`}
                            >
                              {opt.desc}
                            </p>
                          </div>
                          <ArrowRight className="w-4 h-4 shrink-0 opacity-60" />
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {step === 3 && (
                  <>
                    <div className="space-y-1.5">
                      <h2 className="text-xl sm:text-2xl font-bold text-[#0A0A0A]">
                        How strong do you want your scent to be?
                      </h2>
                      <p className="text-xs sm:text-sm text-[#525252]">
                        Almost done — just your budget left after this.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-3">
                      {(
                        [
                          { id: 'subtle', title: 'Soft & Subtle', desc: 'Close to the skin, gentle and never overpowering' },
                          { id: 'balanced', title: 'Balanced & Noticeable', desc: 'Leaves a pleasant trail when you walk past' },
                          { id: 'bold', title: 'Bold & Long-Lasting', desc: 'High projection that announces your presence all night' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => selectAndAdvance('strength', opt.id)}
                          className={`p-4 rounded-2xl border text-left transition-all flex items-center justify-between gap-3 ${
                            answers.strength === opt.id
                              ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                              : 'bg-white text-[#0A0A0A] border-[#D4D4D4] hover:border-[#0A0A0A]'
                          }`}
                        >
                          <div>
                            <p className="text-sm font-bold">{opt.title}</p>
                            <p
                              className={`text-xs mt-0.5 ${
                                answers.strength === opt.id ? 'text-white/75' : 'text-[#525252]'
                              }`}
                            >
                              {opt.desc}
                            </p>
                          </div>
                          <ArrowRight className="w-4 h-4 shrink-0 opacity-60" />
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {step === 4 && (
                  <>
                    <div className="space-y-1.5">
                      <h2 className="text-xl sm:text-2xl font-bold text-[#0A0A0A]">
                        How much are you willing to spend?
                      </h2>
                      <p className="text-xs sm:text-sm text-[#525252]">
                        Final step — we&apos;ll pick your top 3 matches right after this.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(
                        [
                          { id: 'under-300', title: 'Under R300', desc: '5ml / 10ml decants & everyday finds' },
                          { id: 'under-500', title: 'Under R500', desc: 'Travel sprays & value bottles' },
                          { id: 'under-800', title: 'Under R800', desc: 'Popular full bottles & mid-sizes' },
                          { id: '800-plus', title: 'R800+', desc: 'Signature luxury houses & 100ml+ bottles' },
                          { id: 'all', title: 'Any Budget', desc: 'Just show me my best scent matches' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => selectAndAdvance('budget', opt.id)}
                          className={`p-4 rounded-2xl border text-left transition-all flex items-center justify-between gap-3 ${
                            opt.id === 'all' ? 'sm:col-span-2' : ''
                          } ${
                            answers.budget === opt.id
                              ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                              : 'bg-white text-[#0A0A0A] border-[#D4D4D4] hover:border-[#0A0A0A]'
                          }`}
                        >
                          <div>
                            <p className="text-sm font-bold">{opt.title}</p>
                            <p
                              className={`text-xs mt-0.5 ${
                                answers.budget === opt.id ? 'text-white/75' : 'text-[#525252]'
                              }`}
                            >
                              {opt.desc}
                            </p>
                          </div>
                          <Check className="w-4 h-4 shrink-0 opacity-60" />
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {step > 0 && (
                  <div className="pt-2 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setStep((s) => Math.max(0, s - 1))}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#525252] hover:text-[#0A0A0A]"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Previous Question</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRestart}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#737373] hover:text-[#0A0A0A]"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Start Over</span>
                    </button>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        ) : (
          <div className="space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E5E5] pb-6">
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-[#525252]">
                  <Sparkles className="w-3.5 h-3.5 text-[#0A0A0A]" />
                  <span>Your Top 3 Matches</span>
                </span>
                <h2 className="text-2xl sm:text-3xl font-bold text-[#0A0A0A]">
                  Advised Perfumes For You
                </h2>
                <p className="text-xs sm:text-sm text-[#525252]">
                  Tailored for{' '}
                  <strong className="text-[#0A0A0A]">
                    {answers.event ? EVENT_LABELS[answers.event] : 'your event'}
                  </strong>{' '}
                  ·{' '}
                  <strong className="text-[#0A0A0A]">
                    {answers.vibe ? VIBE_LABELS[answers.vibe] : 'signature style'}
                  </strong>
                  {answers.budget && answers.budget !== 'all' && (
                    <>
                      {' '}
                      · <strong className="text-[#0A0A0A]">{BUDGET_LABELS[answers.budget]}</strong>
                    </>
                  )}
                  . Tip: You can also try any of these in a 5ml or 10ml decant first!
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={handleRestart}
                  className="px-4 py-2.5 rounded-full border border-[#D4D4D4] hover:border-[#0A0A0A] text-xs font-semibold uppercase tracking-wider inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retake Quiz</span>
                </button>
                <button
                  type="button"
                  onClick={onExploreShop}
                  className="px-4 py-2.5 rounded-full bg-[#0A0A0A] text-white hover:bg-[#262626] text-xs font-semibold uppercase tracking-wider"
                >
                  Browse Full Shop
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {recommendations.map(({ product, reasons }, idx) => (
                <div key={product.id} className="flex flex-col gap-3">
                  <div className="bg-[#F6F6F7] border border-[#E5E5E5] rounded-2xl px-4 py-3 space-y-1">
                    <span className="inline-block text-[10px] font-bold uppercase tracking-[0.16em] px-2 py-0.5 rounded-full bg-[#FACC15] text-[#0A0A0A]">
                      Match #{idx + 1}
                    </span>
                    <p className="text-xs font-medium text-[#303030] leading-snug">
                      {reasons.slice(0, 2).join(' · ')}
                    </p>
                  </div>
                  <div className="flex-1">
                    <ProductCard
                      product={product}
                      onViewDetails={onSelectProduct}
                      onQuickWhatsApp={onQuickWhatsApp}
                      onAddToBasket={onAddToBasket}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
