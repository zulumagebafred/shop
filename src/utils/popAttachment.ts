export interface PreparedPopUpload {
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  sizeBytes: number;
  dataUrl: string;
}

export function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.max(1, Math.round((b64.length * 3) / 4));
}

export function formatFileSizeKb(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Prepares a receipt / Proof of Payment (JPG, PNG, WebP image or PDF) for Firestore storage.
 * Images are automatically compressed via canvas to stay comfortably below Firestore's 1MB doc limit.
 */
export async function preparePopUploadFile(file: File): Promise<PreparedPopUpload> {
  const safeName = (file.name || 'receipt-pop').trim().slice(0, 180);
  const rawType = (file.type || '').toLowerCase();
  const isPdf = rawType === 'application/pdf' || safeName.toLowerCase().endsWith('.pdf');

  if (isPdf) {
    if (file.size > 650 * 1024) {
      throw new Error(
        'PDF receipt is larger than 650 KB. Please upload a smaller PDF or a photo/screenshot of the receipt.'
      );
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () =>
        typeof reader.result === 'string'
          ? resolve(reader.result)
          : reject(new Error('Could not read the PDF file.'));
      reader.onerror = () => reject(new Error('Could not read the PDF file.'));
      reader.readAsDataURL(file);
    });
    if (dataUrl.length > 930000) {
      throw new Error(
        'PDF file exceeds the storage size limit. Please upload a screenshot or photo instead.'
      );
    }
    return {
      fileName: safeName,
      mimeType: 'application/pdf',
      sizeBytes: file.size || estimateBase64Bytes(dataUrl),
      dataUrl,
    };
  }

  if (!rawType.startsWith('image/')) {
    throw new Error('Please upload an image (JPG, PNG, WebP) or a PDF receipt / POP.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Could not read the selected image.'));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () =>
      reject(new Error('Unsupported image format. Please use JPG, PNG, or WebP.'));
    el.src = rawDataUrl;
  });

  const compressAttempt = (maxDim: number, quality: number): string => {
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawDataUrl;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', quality);
  };

  let finalDataUrl = compressAttempt(1400, 0.82);
  if (finalDataUrl.length > 620000) {
    finalDataUrl = compressAttempt(1100, 0.72);
  }
  if (finalDataUrl.length > 620000) {
    finalDataUrl = compressAttempt(900, 0.62);
  }
  const sizeBytes = estimateBase64Bytes(finalDataUrl);
  if (finalDataUrl.length > 930000 || sizeBytes > 680000) {
    throw new Error(
      'Image is still too large after compression. Please crop or use a smaller photo.'
    );
  }

  const normalizedName = /\.(png|webp|heic|gif|bmp)$/i.test(safeName)
    ? safeName.replace(/\.[^.]+$/, '.jpg')
    : safeName;

  return {
    fileName: normalizedName.slice(0, 180),
    mimeType: 'image/jpeg',
    sizeBytes,
    dataUrl: finalDataUrl,
  };
}
