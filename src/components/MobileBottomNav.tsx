import React from 'react';
import { Flame, Home, ShoppingBag, ShoppingCart, Sparkles } from 'lucide-react';
import { AppPage, FragranceCategory, PriceRangeFilter, SeasonFilter } from '../types/fragrance';

interface MobileBottomNavProps {
  currentPage: AppPage;
  onlySpecials?: boolean;
  hasSpecialItems: boolean;
  basketCount: number;
  onNavigate: (
    page: AppPage,
    options?: {
      category?: FragranceCategory | 'All';
      priceRange?: PriceRangeFilter;
      season?: SeasonFilter;
      onlySpecials?: boolean;
      onlyUnboxed?: boolean;
      onlyNewArrivals?: boolean;
    }
  ) => void;
  onOpenBasket: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  currentPage,
  onlySpecials = false,
  hasSpecialItems,
  basketCount,
  onNavigate,
  onOpenBasket,
}) => {
  const isHomeActive = currentPage === 'home';
  const isShopActive = currentPage === 'shop' && !onlySpecials;
  const isThirdActive = hasSpecialItems
    ? currentPage === 'shop' && onlySpecials
    : currentPage === 'decants';

  return (
    <nav
      aria-label="Mobile Quick Navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E5E5E5] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-4 h-14">
        <button
          type="button"
          onClick={() =>
            onNavigate('home', {
              category: 'All',
              priceRange: 'all',
              season: 'all',
              onlySpecials: false,
              onlyUnboxed: false,
              onlyNewArrivals: false,
            })
          }
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0A0A0A] ${
            isHomeActive ? 'text-[#0A0A0A] font-semibold' : 'text-[#666666]'
          }`}
        >
          <Home className="w-[19px] h-[19px]" strokeWidth={isHomeActive ? 2.4 : 1.9} />
          <span className="text-[10px] leading-none tracking-tight">Home</span>
        </button>

        <button
          type="button"
          onClick={() =>
            onNavigate('shop', {
              category: 'All',
              priceRange: 'all',
              season: 'all',
              onlySpecials: false,
              onlyUnboxed: false,
              onlyNewArrivals: false,
            })
          }
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0A0A0A] ${
            isShopActive ? 'text-[#0A0A0A] font-semibold' : 'text-[#666666]'
          }`}
        >
          <ShoppingBag className="w-[19px] h-[19px]" strokeWidth={isShopActive ? 2.4 : 1.9} />
          <span className="text-[10px] leading-none tracking-tight">Shop</span>
        </button>

        <button
          type="button"
          onClick={() =>
            hasSpecialItems
              ? onNavigate('shop', {
                  category: 'All',
                  priceRange: 'all',
                  season: 'all',
                  onlySpecials: true,
                  onlyUnboxed: false,
                  onlyNewArrivals: false,
                })
              : onNavigate('decants')
          }
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0A0A0A] ${
            isThirdActive ? 'text-[#0A0A0A] font-semibold' : 'text-[#666666]'
          }`}
        >
          {hasSpecialItems ? (
            <Flame className="w-[19px] h-[19px]" strokeWidth={isThirdActive ? 2.4 : 1.9} />
          ) : (
            <Sparkles className="w-[19px] h-[19px]" strokeWidth={isThirdActive ? 2.4 : 1.9} />
          )}
          <span className="text-[10px] leading-none tracking-tight">
            {hasSpecialItems ? 'Specials' : 'Decants'}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenBasket}
          aria-label={`Open shopping cart (${basketCount} items)`}
          className="relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[#0A0A0A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0A0A0A]"
        >
          <span className="relative inline-flex items-center justify-center">
            <ShoppingCart className="w-[19px] h-[19px]" strokeWidth={2} />
            {basketCount > 0 && (
              <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#FACC15] text-[#0A0A0A] border border-[#0A0A0A] text-[9px] font-bold tabular-nums flex items-center justify-center leading-none">
                {basketCount}
              </span>
            )}
          </span>
          <span className="text-[10px] leading-none tracking-tight font-medium">Cart</span>
        </button>
      </div>
    </nav>
  );
};
