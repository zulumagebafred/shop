import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, type GenerateContentResponse } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isProduction = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || 3000;

const ALLOWED_INVOICE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
]);

interface ScanInvoiceRequestBody {
  invoiceText?: unknown;
  imageBase64?: unknown;
  imageMimeType?: unknown;
  catalogNames?: unknown;
  supplyNames?: unknown;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured in Settings > Secrets. Add your Gemini API key to scan invoices automatically.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/scan-supplier-invoice', async (req, res) => {
    try {
      const body = (req.body ?? {}) as ScanInvoiceRequestBody;
      const invoiceText =
        typeof body.invoiceText === 'string' ? body.invoiceText.trim().slice(0, 25000) : '';
      const rawBase64 =
        typeof body.imageBase64 === 'string'
          ? body.imageBase64.replace(/^data:[^;]+;base64,/, '').trim()
          : '';
      const rawMime =
        typeof body.imageMimeType === 'string' ? body.imageMimeType.trim().toLowerCase() : '';

      if (!invoiceText && !rawBase64) {
        res.status(400).json({
          error: 'Upload an invoice photo/PDF or paste your supplier WhatsApp order list first.',
        });
        return;
      }

      if (rawBase64 && (!rawMime || !ALLOWED_INVOICE_MIMES.has(rawMime))) {
        res.status(400).json({
          error: 'Unsupported file format. Please upload a JPG, PNG, WebP photo or PDF invoice.',
        });
        return;
      }

      if (rawBase64.length > 14 * 1024 * 1024) {
        res.status(400).json({
          error: 'Invoice file is too large. Please upload an image or PDF smaller than 10MB.',
        });
        return;
      }

      const catalogList = Array.isArray(body.catalogNames)
        ? body.catalogNames
            .filter((x): x is string => typeof x === 'string')
            .slice(0, 220)
            .join(', ')
        : '';

      const supplyList = Array.isArray(body.supplyNames)
        ? body.supplyNames
            .filter((x): x is string => typeof x === 'string')
            .slice(0, 80)
            .join(', ')
        : '';

      const ai = getGeminiClient();

      const promptParts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      > = [];

      if (rawBase64) {
        promptParts.push({
          inlineData: {
            mimeType: rawMime === 'image/jpg' ? 'image/jpeg' : rawMime,
            data: rawBase64,
          },
        });
      }

      const instructionPrompt = [
        'You are an inventory receiving assistant for AuraHut Co., an Arabian perfume & decant boutique in Eswatini with shops in Manzini and Mbabane.',
        'Extract every ordered/delivered product line item from the attached supplier invoice/receipt image, PDF, or WhatsApp supplier message.',
        'AuraHut Co. orders BOTH finished Arabian perfumes (Lattafa, Armaf, Al Haramain, Rasasi, Afnan, Paris Corner, French Avenue, Fragrance World, Inuka, Khadlaj, etc.) AND empty bottles / atomisers / decant vials / packaging supplies (common sizes: 5ml, 10ml, 22ml, 30ml, 50ml, 100ml).',
        'Suppliers often write informal WhatsApp notes like "best sellers", "new to try", "5ml atomizers x100", "22ml bottles", "100ml", or bundled quantities.',
        '',
        catalogList ? `Known existing perfumes in AuraHut store: ${catalogList}` : '',
        supplyList ? `Known existing empty bottles/supplies: ${supplyList}` : '',
        invoiceText ? `\nSupplier message / invoice notes:\n${invoiceText}` : '',
        '',
        'Extraction rules:',
        '- Match known perfume/supply names closely where possible, preserving the readable name in rawName.',
        '- Classify itemKind strictly as one of: "perfume", "bottle", "atomiser", "packaging".',
        '- Extract bottleSize cleanly (e.g. "5ml", "10ml", "22ml", "30ml", "50ml", "100ml", or "other").',
        '- Ensure quantity is a positive number (default 1 if ambiguous).',
        '- If unitCost is shown and lineTotal is shown, provide both accurately. If only total is shown, compute unitCost = lineTotal / quantity. If only unitCost is shown, compute lineTotal = unitCost * quantity. Use 0 only if no prices appear on a WhatsApp packing list.',
        '- Mark isNewSuggestion=true if the line appears to be a new scent ("new", "new to try", "sample", "trial") or is not in the known perfume list.',
      ]
        .filter(Boolean)
        .join('\n');

      promptParts.push({ text: instructionPrompt });

      const response: GenerateContentResponse = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts: promptParts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              supplierName: {
                type: Type.STRING,
                description: 'Supplier, wholesaler, or sender name detected on receipt or message.',
              },
              invoiceReference: {
                type: Type.STRING,
                description: 'Invoice number, receipt #, or order reference if visible.',
              },
              invoiceDate: {
                type: Type.STRING,
                description: 'Invoice date in YYYY-MM-DD format if visible, otherwise empty string.',
              },
              totalInvoiceCost: {
                type: Type.NUMBER,
                description: 'Grand total amount on the invoice/receipt (0 if omitted).',
              },
              notes: {
                type: Type.STRING,
                description: 'Short note covering currency (ZAR/SZL), shipping/courier, or WhatsApp context.',
              },
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    rawName: {
                      type: Type.STRING,
                      description: 'Item or fragrance name as written on the invoice/WhatsApp list.',
                    },
                    itemKind: {
                      type: Type.STRING,
                      description: 'One of: perfume, bottle, atomiser, packaging',
                    },
                    bottleSize: {
                      type: Type.STRING,
                      description: 'Volume/size label such as 5ml, 10ml, 22ml, 30ml, 50ml, 100ml, or other.',
                    },
                    brandHint: {
                      type: Type.STRING,
                      description: 'Fragrance house/brand if applicable, otherwise empty string.',
                    },
                    quantity: {
                      type: Type.NUMBER,
                      description: 'Quantity of units received/ordered.',
                    },
                    unitCost: {
                      type: Type.NUMBER,
                      description: 'Cost per single unit in ZAR/SZL.',
                    },
                    lineTotal: {
                      type: Type.NUMBER,
                      description: 'Total cost for this line item.',
                    },
                    isNewSuggestion: {
                      type: Type.BOOLEAN,
                      description: 'True if marked new to try or not in existing store catalog.',
                    },
                  },
                  required: [
                    'rawName',
                    'itemKind',
                    'bottleSize',
                    'quantity',
                    'unitCost',
                    'lineTotal',
                    'isNewSuggestion',
                  ],
                },
              },
            },
            required: [
              'supplierName',
              'invoiceReference',
              'invoiceDate',
              'totalInvoiceCost',
              'notes',
              'items',
            ],
          },
        },
      });

      const rawJson = (response.text ?? '').trim();
      if (!rawJson) {
        res.status(502).json({
          error: 'Could not read items from this invoice. Try a clearer photo or paste the text list.',
        });
        return;
      }

      const parsed = JSON.parse(rawJson) as {
        supplierName?: string;
        invoiceReference?: string;
        invoiceDate?: string;
        totalInvoiceCost?: number;
        notes?: string;
        items?: Array<{
          rawName?: string;
          itemKind?: string;
          bottleSize?: string;
          brandHint?: string;
          quantity?: number;
          unitCost?: number;
          lineTotal?: number;
          isNewSuggestion?: boolean;
        }>;
      };

      const cleanItems = Array.isArray(parsed.items)
        ? parsed.items
            .filter((item) => item && typeof item.rawName === 'string' && item.rawName.trim())
            .slice(0, 120)
            .map((item) => {
              const qty = Math.max(1, Math.round(Number(item.quantity) || 1));
              const rawUnit = Math.max(0, Number(item.unitCost) || 0);
              const rawLine = Math.max(0, Number(item.lineTotal) || 0);
              const lineTotal = rawLine > 0 ? Math.round(rawLine * 100) / 100 : Math.round(rawUnit * qty * 100) / 100;
              const unitCost =
                rawUnit > 0
                  ? Math.round(rawUnit * 100) / 100
                  : qty > 0
                    ? Math.round((lineTotal / qty) * 100) / 100
                    : 0;
              const rawKind = (item.itemKind || '').toLowerCase();
              const itemKind =
                rawKind === 'bottle' || rawKind === 'atomiser' || rawKind === 'packaging'
                  ? rawKind
                  : 'perfume';
              return {
                rawName: item.rawName!.trim().slice(0, 160),
                itemKind,
                bottleSize: (item.bottleSize || '100ml').trim().slice(0, 24),
                brandHint: typeof item.brandHint === 'string' ? item.brandHint.trim().slice(0, 80) : '',
                quantity: qty,
                unitCost,
                lineTotal,
                isNewSuggestion: Boolean(item.isNewSuggestion),
              };
            })
        : [];

      res.json({
        supplierName: typeof parsed.supplierName === 'string' ? parsed.supplierName.trim().slice(0, 120) : '',
        invoiceReference:
          typeof parsed.invoiceReference === 'string' ? parsed.invoiceReference.trim().slice(0, 100) : '',
        invoiceDate:
          typeof parsed.invoiceDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.invoiceDate.trim())
            ? parsed.invoiceDate.trim()
            : '',
        totalInvoiceCost: Math.max(0, Math.round((Number(parsed.totalInvoiceCost) || 0) * 100) / 100),
        notes: typeof parsed.notes === 'string' ? parsed.notes.trim().slice(0, 300) : '',
        items: cleanItems,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to scan supplier invoice right now.';
      const statusCode =
        message.includes('GEMINI_API_KEY')
          ? 503
          : message.includes('RESOURCE_EXHAUSTED') || message.includes('429')
            ? 429
            : 500;
      res.status(statusCode).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AuraHut server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
