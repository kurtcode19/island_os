import { GoogleGenAI, Type } from '@google/genai';

export interface ExtractedReceipt {
  referenceNumber?: string;
  amount?: number | null;
  dateTime?: string;
  bankOrChannel?: string;
  senderName?: string;
}

export const REJECT_REASON_PRESETS = [
  'Blurry or unreadable receipt',
  'Amount does not match booking total',
  'Reference number or date not visible',
  'Transfer not yet reflected in Landbank',
  'Wrong bank account details',
];

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const MAX_DIMENSION = 1280;
const MAX_BASE64_LENGTH = 350_000; // ~260 KB raw, safely under Firestore 1 MB doc limit

/**
 * Compresses an uploaded receipt image client-side via HTML5 Canvas so it
 * always fits comfortably within Firestore document size limits while staying readable.
 */
export function compressReceiptImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/') && !ALLOWED_IMAGE_TYPES.includes(file.type)) {
      reject(new Error('Please upload an image file (JPG, PNG, or WEBP screenshot/photo).'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        URL.revokeObjectURL(objectUrl);
        let { width, height } = img;
        if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
          const ratio = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process image in this browser.'));
          return;
        }
        // Fill white background in case of transparent PNG screenshots
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const qualities = [0.8, 0.68, 0.55, 0.42];
        let result = canvas.toDataURL('image/jpeg', qualities[0]);
        for (let i = 1; i < qualities.length && result.length > MAX_BASE64_LENGTH; i++) {
          result = canvas.toDataURL('image/jpeg', qualities[i]);
        }

        if (result.length > 750_000) {
          reject(new Error('Image is still too large after compression. Please crop or take a smaller screenshot.'));
          return;
        }

        resolve(result);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Failed to compress receipt image'));
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read this image. Please upload a standard JPG or PNG screenshot.'));
    };

    img.src = objectUrl;
  });
}

function getGeminiApiKey(): string {
  return (import.meta as any).env?.VITE_GEMINI_API_KEY || (typeof process !== 'undefined' ? (process as any).env?.GEMINI_API_KEY : '') || '';
}

export function hasReceiptScannerConfig(): boolean {
  return Boolean(getGeminiApiKey());
}

/**
 * Extracts Reference Number, Amount, Date/Time, Bank/Channel, and Sender Name
 * from a receipt Data URL using Gemini 2.5 Flash vision.
 * Gracefully returns null if VITE_GEMINI_API_KEY is not configured.
 */
export async function extractReceiptDetails(dataUrl: string): Promise<ExtractedReceipt | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;

  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  const [, mimeType, base64Data] = match;

  const genAI = new GoogleGenAI({ apiKey });
  const response = await genAI.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          {
            text: 'Extract payment transfer receipt details from this Philippine bank/e-wallet receipt (such as Landbank, InstaPay, PESONet, GCash, BDO, BPI, Maya). Return empty string or null for any field not clearly visible. For amount, return a plain numeric value in PHP without currency symbols or commas.',
          },
        ],
      },
    ],
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          referenceNumber: { type: Type.STRING, description: 'Transaction or reference number' },
          amount: { type: Type.NUMBER, description: 'Total transferred amount in PHP as a number' },
          dateTime: { type: Type.STRING, description: 'Date and time of transfer as shown on receipt' },
          bankOrChannel: { type: Type.STRING, description: 'Bank or payment channel e.g. Landbank, GCash, InstaPay' },
          senderName: { type: Type.STRING, description: 'Sender or account holder name if visible' },
        },
      },
    },
  });

  const text = response.text?.trim();
  if (!text) return null;

  const parsed = JSON.parse(text);
  return {
    referenceNumber: parsed.referenceNumber ? String(parsed.referenceNumber).trim() : '',
    amount: typeof parsed.amount === 'number' && !isNaN(parsed.amount) ? parsed.amount : null,
    dateTime: parsed.dateTime ? String(parsed.dateTime).trim() : '',
    bankOrChannel: parsed.bankOrChannel ? String(parsed.bankOrChannel).trim() : '',
    senderName: parsed.senderName ? String(parsed.senderName).trim() : '',
  };
}
