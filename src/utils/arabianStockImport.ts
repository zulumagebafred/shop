import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  GoogleAuthProvider,
  User,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Firestore,
  collection,
  getDocs,
  getFirestore,
} from 'firebase/firestore';
import { HOUSE_MATCH_ALIASES, houseImages } from '../data/catalogue';
import {
  AvailabilityStatus,
  BranchId,
  FragranceCategory,
  FragranceProduct,
  SizeOption,
} from '../types/fragrance';
import { sanitizeText } from './sanitize';
import { applyAutoDecantsByHighestSize } from './pricing';

export type AutoDecantsImportMode = 'all' | 'missing' | 'none';

export const ARABIAN_HUT_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDaL_vut3yZodCg01bALhHQRR-EDy_QWaY',
  authDomain: 'arabian-perfume-hut.firebaseapp.com',
  projectId: 'arabian-perfume-hut',
  storageBucket: 'arabian-perfume-hut.firebasestorage.app',
  messagingSenderId: '449943784520',
  appId: '1:449943784520:web:e1cefd35fc7ae99ebd5c7d',
  measurementId: 'G-Y7MT81N2Z1',
};

const SECONDARY_APP_NAME = 'arabian-perfume-hut-import';

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

export function getArabianHutClients(): {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
} {
  if (!cachedApp) {
    const existing = getApps().find((item) => item.name === SECONDARY_APP_NAME);
    cachedApp = existing ?? initializeApp(ARABIAN_HUT_FIREBASE_CONFIG, SECONDARY_APP_NAME);
  }
  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
  }
  if (!cachedDb) {
    cachedDb = getFirestore(cachedApp);
  }
  return { app: cachedApp, auth: cachedAuth, db: cachedDb };
}

export function getArabianHutCurrentUser(): User | null {
  return getArabianHutClients().auth.currentUser;
}

export function subscribeArabianHutAuth(
  callback: (user: User | null) => void
): () => void {
  const { auth } = getArabianHutClients();
  return onAuthStateChanged(auth, callback);
}

export async function signInArabianHutWithGoogle(): Promise<User> {
  const { auth } = getArabianHutClients();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function signInArabianHutWithEmail(
  email: string,
  password: string
): Promise<User> {
  const { auth } = getArabianHutClients();
  const cleanEmail = email.trim();
  if (!cleanEmail || !password) {
    throw new Error('Enter your email and password for arabian-perfume-hut.');
  }
  const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
  return cred.user;
}

export async function signOutArabianHut(): Promise<void> {
  const { auth } = getArabianHutClients();
  await signOut(auth);
}

const GENERIC_CATEGORY_LABELS = new Set([
  'aurahutco',
  'aurahut',
  'aura hut',
  'aura hut co',
  'general',
  'stock',
  'perfume',
  'perfumes',
  'fragrance',
  'fragrances',
  'other',
  'misc',
]);

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

function toCleanNumber(val: unknown, fallback = 0): number {
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
}

function sanitizeDocId(rawId: string, fallbackIndex: number): string {
  const cleaned = String(rawId ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 128);
  return cleaned || `stock-item-${fallbackIndex + 1}`;
}

function slugifyText(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140);
}

function inferHouseBrand(
  stockCategory: string,
  itemName: string,
  scentName: string
): { brand: string; isInuka: boolean } {
  const combined = `${stockCategory} ${itemName} ${scentName}`.toLowerCase();

  for (const [house, aliases] of Object.entries(HOUSE_MATCH_ALIASES)) {
    if (aliases.some((alias) => combined.includes(alias))) {
      return {
        brand: house.slice(0, 100),
        isInuka: house === 'Inuka' || combined.includes('inuka'),
      };
    }
  }

  const cleanCat = sanitizeText(stockCategory, 100);
  if (cleanCat && !GENERIC_CATEGORY_LABELS.has(cleanCat.toLowerCase())) {
    return {
      brand: cleanCat,
      isInuka: cleanCat.toLowerCase().includes('inuka') || combined.includes('inuka'),
    };
  }

  return {
    brand: 'AuraHut Collection',
    isInuka: combined.includes('inuka'),
  };
}

function inferCategory(text: string): FragranceCategory {
  const lower = text.toLowerCase();
  if (/\b(kiddie|kiddies|kids|kid|child|baby|junior)\b/i.test(lower)) {
    return 'Kiddies';
  }
  if (/\b(women|woman|female|lady|ladies|femme|pour femme|for her|her)\b/i.test(lower)) {
    return 'Women';
  }
  if (/\b(men|man|male|homme|pour homme|for him|him|gentleman)\b/i.test(lower)) {
    return 'Men';
  }
  return 'Unisex';
}

function normalizeBottleSizeLabel(rawSize: unknown): string {
  if (typeof rawSize === 'number' && Number.isFinite(rawSize) && rawSize > 0) {
    return `${Math.round(rawSize)}ml`;
  }
  const str = String(rawSize ?? '').trim();
  if (!str) return '100ml';
  if (/^\d+(\.\d+)?$/.test(str)) {
    const num = Math.round(Number(str));
    return num > 0 ? `${num}ml` : '100ml';
  }
  return str.slice(0, 24);
}

function extractMlSortValue(sizeLabel: string): number {
  const match = sizeLabel.match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : 9999;
}

export interface MappedStockSummary {
  products: FragranceProduct[];
  totalDocs: number;
  totalManziniUnits: number;
  totalMbabaneUnits: number;
  inukaCount: number;
  outOfStockCount: number;
  onSpecialCount: number;
  sourceCollection: string;
}

export function mapStockDocumentToPerfume(
  rawDocId: string,
  rawData: Record<string, unknown>,
  index: number,
  usedIds?: Set<string>,
  autoDecantsMode: AutoDecantsImportMode = 'all'
): FragranceProduct {
  const onHand = asRecord(rawData.onHand);
  const scentInfo = asRecord(rawData.scentInfo);
  const stockItem = asRecord(rawData.stockItem);
  const stockPricing = asRecord(rawData.stockPricing);
  const stockSupp = asRecord(rawData.stockSupp);

  let id = sanitizeDocId(rawDocId, index);
  if (usedIds) {
    while (usedIds.has(id)) {
      id = `${id.slice(0, 118)}-${index + 1}`;
    }
    usedIds.add(id);
  }

  const itemName = sanitizeText(stockItem.itemName ?? rawData.itemName, 100);
  const scentName = sanitizeText(scentInfo.scentName ?? rawData.scentName, 100);

  let combinedName = '';
  if (itemName && scentName) {
    if (itemName.toLowerCase().includes(scentName.toLowerCase())) {
      combinedName = itemName;
    } else if (scentName.toLowerCase().includes(itemName.toLowerCase())) {
      combinedName = scentName;
    } else {
      combinedName = `${itemName} ${scentName}`;
    }
  } else {
    combinedName = itemName || scentName || sanitizeText(rawData.name, 140) || `Fragrance ${index + 1}`;
  }
  const cleanName = sanitizeText(combinedName, 140);

  const stockCategory = sanitizeText(rawData.stockCategory, 100);
  const { brand, isInuka } = inferHouseBrand(stockCategory, itemName, scentName);
  const category = inferCategory(
    `${stockCategory} ${itemName} ${scentName} ${String(rawData.category ?? '')} ${String(rawData.gender ?? '')}`
  );

  // Branch Stock: exclusively Manzini (manzQty) and Mbabane (mbaQty)
  const manziniQty = Math.max(0, Math.round(toCleanNumber(onHand.manzQty, 0)));
  const mbabaneQty = Math.max(0, Math.round(toCleanNumber(onHand.mbaQty, 0)));
  const totalShopQty = manziniQty + mbabaneQty;

  const stockStatusRaw = rawData.stockStatus === undefined ? 1 : toCleanNumber(rawData.stockStatus, 1);
  const availability: AvailabilityStatus =
    stockStatusRaw === 0 || totalShopQty <= 0
      ? 'Out of Stock'
      : totalShopQty <= 2
        ? 'Low Stock'
        : 'In Stock';

  const availableBranches: BranchId[] = [];
  if (availability !== 'Out of Stock') {
    if (manziniQty > 0) availableBranches.push('manzini');
    if (mbabaneQty > 0) availableBranches.push('mbabane');
  }

  // Image
  const rawPhoto = String(scentInfo.scentPhoto ?? rawData.image ?? '').trim();
  const validPhoto =
    rawPhoto &&
    rawPhoto.length <= 500 &&
    (rawPhoto.startsWith('https://') ||
      rawPhoto.startsWith('http://') ||
      rawPhoto.startsWith('/'))
      ? rawPhoto
      : '';
  const image =
    validPhoto ||
    houseImages[brand] ||
    '/images/perfume-placeholder.png';

  // Sizes & Pricing
  const mainBottleSize = normalizeBottleSizeLabel(scentInfo.scentSize);
  const rawRetailPrice = toCleanNumber(stockPricing.retailPrice, 0);
  const rawStockPrice = toCleanNumber(stockPricing.stockPrice, 0);

  const sizeMap = new Map<string, SizeOption>();
  const addSize = (label: string, priceVal: number | null, memberStockPrice?: number | null) => {
    const cleanLabel = label.trim().slice(0, 24);
    if (!cleanLabel) return;
    const key = cleanLabel.toLowerCase();
    const safePrice =
      priceVal !== null && Number.isFinite(priceVal) && priceVal > 0
        ? Math.min(100000, Math.round(priceVal * 100) / 100)
        : null;
    const safeMemberStock =
      memberStockPrice !== undefined &&
      memberStockPrice !== null &&
      Number.isFinite(memberStockPrice) &&
      memberStockPrice > 0
        ? Math.min(100000, Math.round(memberStockPrice * 100) / 100)
        : undefined;

    if (!sizeMap.has(key)) {
      sizeMap.set(key, {
        size: cleanLabel,
        price: safePrice,
        ...(safeMemberStock !== undefined ? { stockPrice: safeMemberStock } : {}),
        available: true,
      });
    } else {
      const prev = sizeMap.get(key)!;
      sizeMap.set(key, {
        ...prev,
        price: prev.price ?? safePrice,
        ...(prev.stockPrice !== undefined
          ? { stockPrice: prev.stockPrice }
          : safeMemberStock !== undefined
            ? { stockPrice: safeMemberStock }
            : {}),
      });
    }
  };

  addSize(
    mainBottleSize,
    rawRetailPrice > 0 ? rawRetailPrice : null,
    isInuka && rawStockPrice > 0 ? rawStockPrice : undefined
  );

  const decantMappings: Array<{ field: string; label: string }> = [
    { field: 'scent3ml', label: '3ml' },
    { field: 'scent5ml', label: '5ml' },
    { field: 'scent6ml', label: '6ml' },
    { field: 'scent10ml', label: '10ml' },
    { field: 'scent22ml', label: '22ml' },
    { field: 'scent50ml', label: '50ml' },
  ];

  for (const dec of decantMappings) {
    const val = toCleanNumber(stockPricing[dec.field], 0);
    if (val > 0) {
      addSize(dec.label, val);
    }
  }

  const rawSizes = Array.from(sizeMap.values()).sort(
    (a, b) => extractMlSortValue(a.size) - extractMlSortValue(b.size)
  );
  const sizes =
    autoDecantsMode === 'none'
      ? rawSizes
      : applyAutoDecantsByHighestSize(rawSizes, {
          overwriteExisting: autoDecantsMode === 'all',
        }).sizes;

  // Promos: strictly guard against newPrice: 0 or stockPromo: false
  const stockPromo = Boolean(rawData.stockPromo);
  const rawNewPrice = toCleanNumber(stockPricing.newPrice, 0);
  const validPromo =
    stockPromo &&
    rawRetailPrice > 0 &&
    rawNewPrice > 0 &&
    rawNewPrice < rawRetailPrice;

  const specialDiscountAmount = validPromo
    ? Math.round((rawRetailPrice - rawNewPrice) * 100) / 100
    : 0;

  const suppName = sanitizeText(stockSupp.suppName, 80);
  const description = sanitizeText(
    `${cleanName} by ${brand} (${mainBottleSize}).${suppName ? ` Sourced via ${suppName}.` : ' Curated Arabian fragrance stocked in Manzini & Mbabane.'}`,
    2000
  );

  const slug = (
    slugifyText(`${brand}-${cleanName}-${id.slice(-6)}`) || id
  ).slice(0, 160);

  return {
    id,
    slug,
    isSampleListing: false,
    name: cleanName,
    brand,
    category,
    concentration: 'Eau de Parfum',
    description,
    image,
    notes: {
      top: [],
      heart: [],
      base: [],
    },
    sizes,
    availability,
    availableBranches,
    branchStock: {
      manzini: manziniQty,
      mbabane: mbabaneQty,
    },
    featured: false,
    bestseller: false,
    isUnboxed: false,
    isNewArrival: false,
    isInukaProduct: isInuka,
    onSpecial: validPromo,
    specialLabel: validPromo ? 'Store Promo' : '',
    specialDiscountType: validPromo ? 'fixed' : 'percentage',
    specialDiscountPercent: 0,
    specialDiscountAmount,
    specialSizes: [],
  };
}

export function buildStockSummary(
  docs: Array<{ id: string; data: Record<string, unknown> }>,
  sourceCollection: string,
  autoDecantsMode: AutoDecantsImportMode = 'all'
): MappedStockSummary {
  const usedIds = new Set<string>();
  const products = docs
    .map((entry, idx) =>
      mapStockDocumentToPerfume(entry.id, entry.data, idx, usedIds, autoDecantsMode)
    )
    .sort((a, b) => a.name.localeCompare(b.name));

  let totalManziniUnits = 0;
  let totalMbabaneUnits = 0;
  let inukaCount = 0;
  let outOfStockCount = 0;
  let onSpecialCount = 0;

  for (const p of products) {
    totalManziniUnits += p.branchStock?.manzini ?? 0;
    totalMbabaneUnits += p.branchStock?.mbabane ?? 0;
    if (p.isInukaProduct) inukaCount += 1;
    if (p.availability === 'Out of Stock') outOfStockCount += 1;
    if (p.onSpecial) onSpecialCount += 1;
  }

  return {
    products,
    totalDocs: products.length,
    totalManziniUnits,
    totalMbabaneUnits,
    inukaCount,
    outOfStockCount,
    onSpecialCount,
    sourceCollection,
  };
}

export async function fetchAndMapArabianStock(
  autoDecantsMode: AutoDecantsImportMode = 'all'
): Promise<MappedStockSummary> {
  const { auth, db } = getArabianHutClients();
  if (!auth.currentUser) {
    throw new Error('Please sign in to the arabian-perfume-hut Firebase project first.');
  }

  // Try 'Stock' first (exact case from Firestore rules), then 'stock' if empty
  let sourceCollection = 'Stock';
  let snapshot = await getDocs(collection(db, 'Stock'));
  if (snapshot.empty) {
    const lowerSnap = await getDocs(collection(db, 'stock'));
    if (!lowerSnap.empty) {
      snapshot = lowerSnap;
      sourceCollection = 'stock';
    }
  }

  const rawDocs = snapshot.docs.map((docSnap) => ({
    id: docSnap.id,
    data: docSnap.data() as Record<string, unknown>,
  }));

  return buildStockSummary(rawDocs, sourceCollection, autoDecantsMode);
}

export function parseArabianStockJson(
  rawJson: string,
  autoDecantsMode: AutoDecantsImportMode = 'all'
): MappedStockSummary {
  const parsed = JSON.parse(rawJson) as unknown;
  let entries: Array<{ id: string; data: Record<string, unknown> }> = [];

  if (Array.isArray(parsed)) {
    entries = parsed.map((row, idx) => {
      const rec = asRecord(row);
      const id = String(rec.id ?? rec.docId ?? rec.__id__ ?? `json-stock-${idx + 1}`);
      const nestedData = rec.data && typeof rec.data === 'object' ? asRecord(rec.data) : rec;
      return { id, data: nestedData };
    });
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    entries = Object.entries(obj).map(([key, val]) => ({
      id: key,
      data: asRecord(val),
    }));
  } else {
    throw new Error('JSON must be an array of Stock documents or an ID-keyed object.');
  }

  if (entries.length === 0) {
    throw new Error('No stock documents found in the pasted JSON.');
  }

  return buildStockSummary(entries, 'JSON Import', autoDecantsMode);
}
