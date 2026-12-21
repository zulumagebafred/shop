import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Filter, Flame, Package, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { ProductCard } from '../components/ProductCard';
import { useStore } from '../context/StoreContext';
import {
  featuredPerfumeHouses,
  getExtraCatalogueBrands,
  matchesHouseBrand,
} from '../data/catalogue';
import {
  doesPriceMatchRange,
  getBestPriceOptionForRange,
  getProductPriceSummary,
  getSizeEffectivePrice,
  matchesPriceRange,
} from '../utils/pricing';
import { SEASON_OPTIONS, getProductSeasons } from '../utils/seasons';
import { isAvailableAtBranch } from '../utils/branches';
import { sanitizeSearchQuery } from '../utils/sanitize';
import {
  BottleSize,
  BranchStockFilter,
  FragranceCategory,
  FragranceProduct,
  PriceRangeFilter,
  SeasonFilter,
} from '../types/fragrance';

interface ShopPageProps {
  selectedCategory: FragranceCategory | 'All';
  selectedBrand: string;
  selectedSize: BottleSize | 'All';
  selectedPriceRange: PriceRangeFilter;
  selectedSeason: SeasonFilter;
  selectedBranchFilter: BranchStockFilter;
  searchQuery: string;
  onlyInStock: boolean;
  onlySpecials: boolean;
  onlyUnboxed: boolean;
  onlyNewArrivals: boolean;
  onCategoryChange: (cat: FragranceCategory | 'All') => void;
  onBrandChange: (brand: string) => void;
  onSizeChange: (size: BottleSize | 'All') => void;
  onPriceRangeChange: (range: PriceRangeFilter) => void;
  onSeasonChange: (season: SeasonFilter) => void;
  onBranchFilterChange: (branch: BranchStockFilter) => void;
  onSearchChange: (q: string) => void;
  onOnlyInStockChange: (val: boolean) => void;
  onOnlySpecialsChange: (val: boolean) => void;
  onOnlyUnboxedChange: (val: boolean) => void;
  onOnlyNewArrivalsChange: (val: boolean) => void;
  onResetFilters: () => void;
  onSelectProduct: (product: FragranceProduct) => void;
  onQuickWhatsApp: (product: FragranceProduct) => void;
  onAddToBasket: (product: FragranceProduct, size: BottleSize, quantity: number) => void;
}

const PRICE_RANGE_OPTIONS: { id: PriceRangeFilter; label: string }[] = [
  { id: 'all', label: 'All Prices' },
  { id: 'under-300', label: 'Under R300' },
  { id: 'under-500', label: 'Under R500' },
  { id: 'under-800', label: 'Under R800' },
  { id: '800-plus', label: 'R800+' },
];

const SHOP_PAGE_SIZE = 24;

export const ShopPage: React.FC<ShopPageProps> = React.memo(({
  selectedCategory,
  selectedBrand,
  selectedSize,
  selectedPriceRange,
  selectedSeason,
  selectedBranchFilter,
  searchQuery,
  onlyInStock,
  onlySpecials,
  onlyUnboxed,
  onlyNewArrivals,
  onCategoryChange,
  onBrandChange,
  onSizeChange,
  onPriceRangeChange,
  onSeasonChange,
  onBranchFilterChange,
  onSearchChange,
  onOnlyInStockChange,
  onOnlySpecialsChange,
  onOnlyUnboxedChange,
  onOnlyNewArrivalsChange,
  onResetFilters,
  onSelectProduct,
  onQuickWhatsApp,
  onAddToBasket,
}) => {
  const {
    perfumes,
    campaign,
    catalogueLoading,
    catalogueHasMore,
    ensureAllPerfumesLoaded,
  } = useStore();
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc'>('featured');
  const [visibleCount, setVisibleCount] = useState<number>(SHOP_PAGE_SIZE);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState<boolean>(false);
  const loadMoreTriggerRef = useRef<HTMLDivElement | null>(null);
  const deferredSearchQuery = useDeferredValue(searchQuery);

  useEffect(() => {
    void ensureAllPerfumesLoaded();
  }, [ensureAllPerfumesLoaded]);
  const extraBrands = useMemo(() => getExtraCatalogueBrands(perfumes), [perfumes]);
  const categories: (FragranceCategory | 'All')[] = ['All', 'Men', 'Women', 'Unisex', 'Kiddies'];

  const { availableCatalogCount, specialsCount, unboxedCount, newArrivalsCount } = useMemo(() => {
    let available = 0;
    let specials = 0;
    let unboxed = 0;
    let newArrivals = 0;
    for (const p of perfumes) {
      if (p.availability !== 'Out of Stock') {
        available += 1;
        if (p.onSpecial) specials += 1;
        if (p.isUnboxed) unboxed += 1;
        if (p.isNewArrival) newArrivals += 1;
      }
    }
    return {
      availableCatalogCount: available,
      specialsCount: specials,
      unboxedCount: unboxed,
      newArrivalsCount: newArrivals,
    };
  }, [perfumes]);

  const isSearching = deferredSearchQuery.trim().length > 0;

  const baseFilteredProducts = useMemo(() => {
    const q = sanitizeSearchQuery(deferredSearchQuery).trim().toLowerCase();
    return perfumes.filter((product) => {
      // Hide out-of-stock perfumes during normal browsing; only reveal them when actively searched
      if (product.availability === 'Out of Stock' && (!q || onlyInStock)) {
        return false;
      }
      if (selectedCategory !== 'All' && product.category !== selectedCategory) {
        return false;
      }
      if (selectedBrand !== 'All' && !matchesHouseBrand(product, selectedBrand)) {
        return false;
      }
      if (selectedBranchFilter !== 'all' && !isAvailableAtBranch(product, selectedBranchFilter)) {
        return false;
      }
      if (!matchesPriceRange(product, selectedPriceRange)) {
        return false;
      }
      if (
        selectedSeason !== 'all' &&
        !getProductSeasons(product).includes(selectedSeason)
      ) {
        return false;
      }
      if (onlySpecials && (!product.onSpecial || product.availability === 'Out of Stock')) {
        return false;
      }
      if (onlyUnboxed && !product.isUnboxed) {
        return false;
      }
      if (onlyNewArrivals && (!product.isNewArrival || product.availability === 'Out of Stock')) {
        return false;
      }
      if (q) {
        if (
          product.name.toLowerCase().includes(q) ||
          product.brand.toLowerCase().includes(q) ||
          product.category.toLowerCase().includes(q) ||
          product.description.toLowerCase().includes(q)
        ) {
          return true;
        }
        const notes = [...product.notes.top, ...product.notes.heart, ...product.notes.base]
          .join(' ')
          .toLowerCase();
        if (!notes.includes(q)) return false;
      }
      return true;
    });
  }, [
    perfumes,
    selectedCategory,
    selectedBrand,
    selectedBranchFilter,
    selectedPriceRange,
    selectedSeason,
    deferredSearchQuery,
    onlyInStock,
    onlySpecials,
    onlyUnboxed,
    onlyNewArrivals,
  ]);

  const sizes: (BottleSize | 'All')[] = useMemo(() => {
    const sizeSet = new Set<string>();
    baseFilteredProducts.forEach((p) => {
      p.sizes.forEach((s) => {
        if (!s.available || !s.size.trim()) return;
        if (selectedPriceRange !== 'all') {
          const { effectivePrice } = getSizeEffectivePrice(p, s);
          if (!doesPriceMatchRange(effectivePrice, selectedPriceRange)) {
            return;
          }
        }
        sizeSet.add(s.size.trim());
      });
    });
    const sorted = Array.from(sizeSet).sort((a, b) => {
      const numA = Number.parseFloat(a.match(/\d+(?:\.\d+)?/)?.[0] ?? '9999');
      const numB = Number.parseFloat(b.match(/\d+(?:\.\d+)?/)?.[0] ?? '9999');
      if (numA !== numB) return numA - numB;
      return a.localeCompare(b);
    });
    return ['All', ...sorted];
  }, [baseFilteredProducts, selectedPriceRange]);

  useEffect(() => {
    if (
      baseFilteredProducts.length > 0 &&
      selectedSize !== 'All' &&
      !sizes.includes(selectedSize)
    ) {
      onSizeChange('All');
    }
  }, [baseFilteredProducts.length, selectedSize, sizes, onSizeChange]);

  const filteredProducts = useMemo(() => {
    const normalizedSelectedSize =
      selectedSize !== 'All' ? selectedSize.trim().toLowerCase() : null;

    const list =
      normalizedSelectedSize === null
        ? baseFilteredProducts
        : baseFilteredProducts.filter((product) =>
            product.sizes.some((s) => {
              if (!s.available || s.size.trim().toLowerCase() !== normalizedSelectedSize) {
                return false;
              }
              if (selectedPriceRange === 'all') return true;
              const { effectivePrice } = getSizeEffectivePrice(product, s);
              return doesPriceMatchRange(effectivePrice, selectedPriceRange);
            })
          );

    if (sortBy === 'price-asc' || sortBy === 'price-desc') {
      const priceMap = new Map<string, number | null>();
      for (const item of list) {
        let sortPrice: number | null = null;
        if (normalizedSelectedSize !== null) {
          const sizeObj =
            item.sizes.find(
              (s) => s.available && s.size.trim().toLowerCase() === normalizedSelectedSize
            ) ?? null;
          sortPrice = getSizeEffectivePrice(item, sizeObj).effectivePrice;
        } else if (selectedPriceRange !== 'all') {
          sortPrice =
            getBestPriceOptionForRange(item, selectedPriceRange)?.effectivePrice ?? null;
        } else {
          sortPrice = getProductPriceSummary(item).highestEffective;
        }
        priceMap.set(item.id, sortPrice);
      }
      return [...list].sort((a, b) => {
        const priceA = priceMap.get(a.id) ?? null;
        const priceB = priceMap.get(b.id) ?? null;
        if (priceA === null && priceB === null) return 0;
        if (priceA === null) return 1;
        if (priceB === null) return -1;
        return sortBy === 'price-asc' ? priceA - priceB : priceB - priceA;
      });
    }

    return list;
  }, [baseFilteredProducts, selectedSize, selectedPriceRange, sortBy]);

  useEffect(() => {
    setVisibleCount(SHOP_PAGE_SIZE);
  }, [
    selectedCategory,
    selectedBrand,
    selectedBranchFilter,
    selectedSize,
    selectedPriceRange,
    selectedSeason,
    searchQuery,
    onlyInStock,
    onlySpecials,
    onlyUnboxed,
    onlyNewArrivals,
    sortBy,
  ]);

  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, visibleCount),
    [filteredProducts, visibleCount]
  );

  const hasMoreProducts = visibleCount < filteredProducts.length;

  useEffect(() => {
    if (!hasMoreProducts) return;
    const node = loadMoreTriggerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => Math.min(prev + SHOP_PAGE_SIZE, filteredProducts.length));
        }
      },
      { rootMargin: '400px 0px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMoreProducts, filteredProducts.length]);

  const activeSeasonMeta = SEASON_OPTIONS.find((s) => s.id === selectedSeason);
  const activePriceMeta = PRICE_RANGE_OPTIONS.find((p) => p.id === selectedPriceRange);

  const hasActiveFilters =
    selectedCategory !== 'All' ||
    selectedBrand !== 'All' ||
    selectedBranchFilter !== 'all' ||
    selectedSize !== 'All' ||
    selectedPriceRange !== 'all' ||
    selectedSeason !== 'all' ||
    searchQuery.trim() !== '' ||
    onlyInStock ||
    onlySpecials ||
    onlyUnboxed ||
    onlyNewArrivals;

  const headingTitle = onlySpecials
    ? campaign.title || 'Fragrance Specials'
    : onlyNewArrivals
    ? campaign.newArrivalsTitle || 'New Arrivals'
    : onlyUnboxed
    ? 'Unboxed Perfume Bottles'
    : activeSeasonMeta && selectedPriceRange !== 'all' && activePriceMeta
    ? `${activeSeasonMeta.title} · ${activePriceMeta.label}`
    : activeSeasonMeta
    ? activeSeasonMeta.title
    : selectedPriceRange !== 'all' && activePriceMeta
    ? `Fragrances ${activePriceMeta.label}`
    : selectedCategory === 'All'
    ? 'All Fragrances'
    : selectedCategory === 'Kiddies'
    ? 'Kiddies Perfumes'
    : selectedCategory === 'Unisex'
    ? 'Unisex Fragrances'
    : `${selectedCategory}'s Fragrances`;

  const activeAdvancedFilterCount =
    (selectedBrand !== 'All' ? 1 : 0) +
    (selectedPriceRange !== 'all' ? 1 : 0) +
    (selectedSeason !== 'all' ? 1 : 0) +
    (selectedSize !== 'All' ? 1 : 0) +
    (selectedBranchFilter !== 'all' ? 1 : 0) +
    (onlyUnboxed ? 1 : 0) +
    (onlySpecials ? 1 : 0) +
    (onlyNewArrivals ? 1 : 0) +
    (onlyInStock ? 1 : 0);

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-12 space-y-5 sm:space-y-8">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-4 border-b border-[#E5E5E5] pb-5 sm:pb-8">
        <div className="space-y-1.5 sm:space-y-2">
          <p className="text-xs uppercase tracking-[0.2em] text-[#666666] font-medium">
            {onlySpecials
              ? campaign.badgeText || 'Special Offers'
              : onlyNewArrivals
              ? campaign.newArrivalsBadge || 'Just Landed'
              : onlyUnboxed
              ? 'Authentic Bottles · No Outer Retail Box'
              : activeSeasonMeta
              ? activeSeasonMeta.eyebrow
              : 'AuraHut Co. Catalogue'}
          </p>
          <h1 className="text-2xl sm:text-5xl font-bold text-[#0A0A0A]">
            {headingTitle}
          </h1>
          <p className="text-xs sm:text-sm text-[#525252] max-w-2xl">
            {onlySpecials && campaign.subtitle
              ? campaign.subtitle
              : onlyNewArrivals
              ? campaign.newArrivalsSubtitle ||
                'Freshly landed Arabian extraits & travel decants stocked in Manzini and Mbabane.'
              : onlyUnboxed
              ? 'Original Arabian perfume bottles without outer retail cardboard packaging — same genuine fragrance inside at everyday value.'
              : activeSeasonMeta
              ? `${activeSeasonMeta.scentCue} — crafted for ${activeSeasonMeta.shortLabel.toLowerCase()} wear.`
              : selectedPriceRange !== 'all' && activePriceMeta
              ? selectedSize !== 'All'
                ? `Showing ${selectedSize} bottles priced ${activePriceMeta.label.toLowerCase()}.`
                : `Showing perfumes with an available decant or bottle option ${activePriceMeta.label.toLowerCase()}.`
              : 'Each listing displays the full-bottle price upfront, with travel decants inside.'}
          </p>
        </div>

        <span className="text-xs font-medium text-[#525252] tabular-nums whitespace-nowrap shrink-0">
          Showing {filteredProducts.length} of{' '}
          {isSearching ? perfumes.length : availableCatalogCount} listings
        </span>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-[#F6F6F7] border border-[#E5E5E5] rounded-2xl p-3.5 sm:p-6 space-y-3.5 sm:space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 items-center">
          {/* Search Input */}
          <div className="lg:col-span-4 relative">
            <Search
              className="w-4 h-4 text-[#737373] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(sanitizeSearchQuery(e.target.value))}
              placeholder="Search name, house, or scent note..."
              className="w-full pl-10 pr-10 py-2.5 min-h-[44px] bg-white border border-[#D4D4D4] rounded-xl text-sm text-[#0A0A0A] placeholder:text-[#737373] focus:outline-none focus:border-[#0A0A0A]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-[#737373] hover:text-[#0A0A0A]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Fragrance Category Segmented Control (horizontal swipe on mobile) */}
          <div className="lg:col-span-5 flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap sm:overflow-visible pb-0.5 sm:pb-0">
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onCategoryChange(cat)}
                  className={`relative px-3.5 py-2 min-h-[38px] rounded-full text-xs font-medium border transition-colors whitespace-nowrap shrink-0 overflow-hidden ${
                    active
                      ? 'text-white border-[#0A0A0A]'
                      : 'bg-white text-[#525252] border-[#D4D4D4] hover:border-[#0A0A0A] hover:text-[#0A0A0A]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="shop-cat-pill"
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute inset-0 bg-[#0A0A0A] rounded-full"
                    />
                  )}
                  <span className="relative z-10">{cat}</span>
                </button>
              );
            })}
          </div>

          {/* Brand Select (Desktop inline; inside expandable filter drawer on mobile) */}
          <div className="hidden lg:block lg:col-span-3">
            <label htmlFor="brand-filter" className="sr-only">
              Filter by brand
            </label>
            <select
              id="brand-filter"
              value={selectedBrand}
              onChange={(e) => onBrandChange(e.target.value)}
              className="w-full py-2.5 px-3.5 bg-white border border-[#D4D4D4] rounded-xl text-xs font-medium text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            >
              <option value="All">All Perfume Houses</option>
              <optgroup label="Featured 12 Perfume Houses">
                {featuredPerfumeHouses.map((brand) => (
                  <option key={brand} value={brand}>
                    {brand}
                  </option>
                ))}
              </optgroup>
              {extraBrands.length > 0 && (
                <optgroup label="Individual Lines & Labels">
                  {extraBrands.map((brand) => (
                    <option key={brand} value={brand}>
                      {brand}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        </div>

        {/* Mobile Compact Filter Trigger + Sort Bar */}
        <div className="flex lg:hidden items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
            aria-expanded={mobileFiltersOpen}
            className={`min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold border inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
              mobileFiltersOpen || activeAdvancedFilterCount > 0
                ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                : 'bg-white text-[#0A0A0A] border-[#D4D4D4]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{mobileFiltersOpen ? 'Hide Filters' : 'Filters'}</span>
            {activeAdvancedFilterCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#FACC15] text-[#0A0A0A] text-[10px] font-bold tabular-nums leading-none">
                {activeAdvancedFilterCount}
              </span>
            )}
          </button>

          <select
            aria-label="Sort fragrances on mobile"
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'featured' | 'price-asc' | 'price-desc')
            }
            className="min-h-[42px] py-2 px-3.5 bg-white border border-[#D4D4D4] rounded-full text-xs font-medium text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A] max-w-[180px]"
          >
            <option value="featured">Sort: Featured</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
          </select>
        </div>

        {/* Active filter quick-clear chips when collapsed on mobile */}
        {!mobileFiltersOpen && activeAdvancedFilterCount > 0 && (
          <div className="flex lg:hidden flex-wrap items-center gap-1.5">
            {selectedPriceRange !== 'all' && activePriceMeta && (
              <button
                type="button"
                onClick={() => onPriceRangeChange('all')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0A0A0A] text-[#FACC15] text-[11px] font-semibold"
              >
                <span>{activePriceMeta.label}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {selectedSize !== 'All' && (
              <button
                type="button"
                onClick={() => onSizeChange('All')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0A0A0A] text-white text-[11px] font-semibold"
              >
                <span>{selectedSize}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {selectedBrand !== 'All' && (
              <button
                type="button"
                onClick={() => onBrandChange('All')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#0A0A0A] text-[#0A0A0A] text-[11px] font-semibold"
              >
                <span>{selectedBrand}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {selectedBranchFilter !== 'all' && (
              <button
                type="button"
                onClick={() => onBranchFilterChange('all')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#0A0A0A] text-[#0A0A0A] text-[11px] font-semibold capitalize"
              >
                <span>{selectedBranchFilter}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {onlySpecials && (
              <button
                type="button"
                onClick={() => onOnlySpecialsChange(false)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FACC15] text-[#0A0A0A] text-[11px] font-semibold"
              >
                <span>Specials</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {onlyUnboxed && (
              <button
                type="button"
                onClick={() => onOnlyUnboxedChange(false)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#0A0A0A] text-[#0A0A0A] text-[11px] font-semibold"
              >
                <span>Unboxed</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {onlyNewArrivals && (
              <button
                type="button"
                onClick={() => onOnlyNewArrivalsChange(false)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#0A0A0A] text-[#0A0A0A] text-[11px] font-semibold"
              >
                <span>New Arrivals</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {selectedSeason !== 'all' && activeSeasonMeta && (
              <button
                type="button"
                onClick={() => onSeasonChange('all')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#0A0A0A] text-[#0A0A0A] text-[11px] font-semibold"
              >
                <span>{activeSeasonMeta.shortLabel}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={onResetFilters}
              className="text-[11px] font-semibold text-[#525252] underline underline-offset-4 px-1.5 py-1"
            >
              Reset
            </button>
          </div>
        )}

        <div className={mobileFiltersOpen ? 'block space-y-4' : 'hidden lg:block space-y-5'}>
          {/* Mobile Brand Select */}
          <div className="lg:hidden pt-2 border-t border-[#E5E5E5]">
            <label htmlFor="mobile-brand-filter" className="block text-[11px] font-semibold uppercase tracking-wider text-[#525252] mb-1.5">
              Perfume House
            </label>
            <select
              id="mobile-brand-filter"
              value={selectedBrand}
              onChange={(e) => onBrandChange(e.target.value)}
              className="w-full py-2.5 px-3.5 min-h-[44px] bg-white border border-[#D4D4D4] rounded-xl text-xs font-medium text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A]"
            >
              <option value="All">All Perfume Houses</option>
              <optgroup label="Featured 12 Perfume Houses">
                {featuredPerfumeHouses.map((brand) => (
                  <option key={brand} value={brand}>
                    {brand}
                  </option>
                ))}
              </optgroup>
              {extraBrands.length > 0 && (
                <optgroup label="Individual Lines & Labels">
                  {extraBrands.map((brand) => (
                    <option key={brand} value={brand}>
                      {brand}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

        {/* Price Range & Season Filter Row */}
        <div className="pt-4 border-t border-[#E5E5E5] grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#525252] mr-1">
              Price:
            </span>
            {PRICE_RANGE_OPTIONS.map((opt) => {
              const active = selectedPriceRange === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onPriceRangeChange(opt.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium tabular-nums border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#0A0A0A] text-[#FACC15] border-[#0A0A0A] font-semibold'
                      : 'bg-white text-[#0A0A0A] border-[#D4D4D4] hover:border-[#0A0A0A]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 lg:justify-end">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#525252] mr-1">
              Season:
            </span>
            <button
              type="button"
              onClick={() => onSeasonChange('all')}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors whitespace-nowrap ${
                selectedSeason === 'all'
                  ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                  : 'bg-white text-[#0A0A0A] border-[#D4D4D4] hover:border-[#0A0A0A]'
              }`}
            >
              All Seasons
            </button>
            {SEASON_OPTIONS.map((s) => {
              const active = selectedSeason === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onSeasonChange(s.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                      : 'bg-white text-[#0A0A0A] border-[#D4D4D4] hover:border-[#0A0A0A]'
                  }`}
                >
                  {s.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Size Filter Row */}
        <div className="pt-4 border-t border-[#E5E5E5] flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#525252] mr-1 whitespace-nowrap shrink-0">
            <Filter className="w-3.5 h-3.5 text-[#0A0A0A]" />
            <span>Available Size:</span>
          </span>
          {sizes.map((size) => {
            const active = selectedSize === size;
            return (
              <button
                key={size}
                type="button"
                onClick={() => onSizeChange(size)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium tabular-nums border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                    : 'bg-white text-[#0A0A0A] border-[#D4D4D4] hover:border-[#0A0A0A]'
                }`}
              >
                {size === 'All' ? 'All Sizes' : size}
              </button>
            );
          })}
        </div>

        {/* Store, Specials & Sort Row */}
        <div className="pt-4 border-t border-[#E5E5E5] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Store Branch Stock Filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#525252] mr-0.5 whitespace-nowrap">
              Store:
            </span>
            {(
              [
                { id: 'all', label: 'All Stores' },
                { id: 'manzini', label: 'Manzini' },
                { id: 'mbabane', label: 'Mbabane' },
              ] as const
            ).map((b) => {
              const active = selectedBranchFilter === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onBranchFilterChange(b.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                      : 'bg-white text-[#0A0A0A] border-[#D4D4D4] hover:border-[#0A0A0A]'
                  }`}
                >
                  {b.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 lg:justify-end">
            <button
              type="button"
              onClick={() => onOnlyUnboxedChange(!onlyUnboxed)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold uppercase tracking-wider border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                onlyUnboxed
                  ? 'bg-[#0A0A0A] text-[#FACC15] border-[#0A0A0A]'
                  : 'bg-white text-[#0A0A0A] border-[#D4D4D4] hover:border-[#0A0A0A]'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>Unboxed ({unboxedCount})</span>
            </button>

            {(newArrivalsCount > 0 || onlyNewArrivals) && (
              <button
                type="button"
                onClick={() => onOnlyNewArrivalsChange(!onlyNewArrivals)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold uppercase tracking-wider border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  onlyNewArrivals
                    ? 'bg-[#0A0A0A] text-[#FACC15] border-[#0A0A0A]'
                    : 'bg-white text-[#0A0A0A] border-[#D4D4D4] hover:border-[#0A0A0A]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>New Arrivals ({newArrivalsCount})</span>
              </button>
            )}

            {specialsCount > 0 && (
              <button
                type="button"
                onClick={() => onOnlySpecialsChange(!onlySpecials)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold uppercase tracking-wider border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  onlySpecials
                    ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                    : 'bg-white text-[#0A0A0A] border-[#D4D4D4] hover:border-[#0A0A0A]'
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                <span>
                  {campaign.enabled && campaign.badgeText
                    ? `${campaign.badgeText} (${specialsCount})`
                    : `Specials (${specialsCount})`}
                </span>
              </button>
            )}

            <select
              aria-label="Sort fragrances"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'featured' | 'price-asc' | 'price-desc')
              }
              className="hidden lg:block py-1.5 px-3 bg-white border border-[#D4D4D4] rounded-full text-xs font-medium text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A] shrink-0"
            >
              <option value="featured">Sort: Featured</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
            </select>

            {isSearching && (
              <label className="inline-flex items-center gap-2 text-xs text-[#404040] cursor-pointer select-none whitespace-nowrap shrink-0">
                <input
                  type="checkbox"
                  checked={onlyInStock}
                  onChange={(e) => onOnlyInStockChange(e.target.checked)}
                  className="accent-[#0A0A0A] w-3.5 h-3.5"
                />
                <span>Available Only</span>
              </label>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="text-xs font-semibold text-[#0A0A0A] hover:opacity-65 underline underline-offset-4 whitespace-nowrap shrink-0"
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>
        </div>
      </div>

      {/* Results Grid */}
      <AnimatePresence mode="wait">
        {filteredProducts.length === 0 ? (
          <motion.div
            key="empty-state"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="bg-[#F6F6F7] border border-[#E5E5E5] rounded-2xl py-16 px-6 text-center space-y-4"
          >
            <h2 className="text-2xl font-bold text-[#0A0A0A]">
              No Matching Fragrances Found
            </h2>
            <p className="text-sm text-[#525252] max-w-md mx-auto">
              Try clearing your search term or selecting a different size or fragrance category.
            </p>
            <button
              type="button"
              onClick={onResetFilters}
              className="px-6 py-2.5 rounded-full bg-[#0A0A0A] text-white hover:bg-[#262626] transition-colors text-xs font-semibold uppercase tracking-wider"
            >
              Clear All Filters
            </button>
          </motion.div>
        ) : (
          <motion.div key="results-grid" className="space-y-8">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6 lg:gap-7">
              {visibleProducts.map((product, idx) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  index={idx}
                  disableEntranceAnimation={isSearching || idx >= 8}
                  imageLoading={idx < 6 ? 'eager' : 'lazy'}
                  fetchPriority={idx < 3 ? 'high' : 'auto'}
                  priceRange={selectedPriceRange}
                  selectedSize={selectedSize}
                  onViewDetails={onSelectProduct}
                  onQuickWhatsApp={onQuickWhatsApp}
                  onAddToBasket={onAddToBasket}
                />
              ))}
            </div>

            {(hasMoreProducts || (catalogueLoading && catalogueHasMore)) && (
              <div
                ref={loadMoreTriggerRef}
                className="flex flex-col items-center justify-center gap-3 pt-2"
              >
                <p className="text-xs text-[#525252] tabular-nums">
                  Showing {visibleProducts.length} of {filteredProducts.length} fragrances
                  {catalogueLoading && catalogueHasMore ? ' · Syncing more from store...' : ''}
                </p>
                {hasMoreProducts && (
                  <button
                    type="button"
                    onClick={() =>
                      setVisibleCount((prev) =>
                        Math.min(prev + SHOP_PAGE_SIZE, filteredProducts.length)
                      )
                    }
                    className="px-6 py-2.5 rounded-full border border-[#0A0A0A] text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white transition-colors text-xs font-semibold uppercase tracking-wider"
                  >
                    Load More Fragrances
                  </button>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});
