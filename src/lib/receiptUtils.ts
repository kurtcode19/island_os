import { GoogleGenAI, Type } from '@google/genai';

export interface ExtractedReceipt {
  referenceNumber?: string;
  amount?: number | null;
  dateTime?: string;
  bankOrChannel?: string;
  senderName?: string;
  source?: 'ai' | 'ocr';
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

// Use exact literal member access so Vite's static env & define replacements always match
const GEMINI_API_KEY: string =
  import.meta.env.VITE_GEMINI_API_KEY ||
  (typeof process !== 'undefined' && process.env.GEMINI_API_KEY ? process.env.GEMINI_API_KEY : '') ||
  '';

export function hasReceiptScannerConfig(): boolean {
  // Always true now because client-side Tesseract.js OCR fallback works with zero API key
  return true;
}

async function resolveImageBase64(imageUrl: string): Promise<{ mimeType: string; base64Data: string } | null> {
  const dataMatch = imageUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (dataMatch) {
    return { mimeType: dataMatch[1], base64Data: dataMatch[2] };
  }
  try {
    const res = await fetch(imageUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    const m = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    return m ? { mimeType: m[1], base64Data: m[2] } : null;
  } catch {
    return null;
  }
}

function cleanJsonText(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

async function extractReceiptWithGemini(imageUrl: string): Promise<ExtractedReceipt | null> {
  if (!GEMINI_API_KEY) return null;
  const img = await resolveImageBase64(imageUrl);
  if (!img) return null;

  const genAI = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
  const models = ['gemini-2.5-flash', 'gemini-2.0-flash'];
  let lastError: unknown = null;

  for (const model of models) {
    try {
      const response = await genAI.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: img.mimeType,
                  data: img.base64Data,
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

      const text = response.text ? cleanJsonText(response.text) : '';
      if (!text) continue;

      const parsed = JSON.parse(text);
      const amountVal =
        typeof parsed.amount === 'number' && !isNaN(parsed.amount)
          ? parsed.amount
          : typeof parsed.amount === 'string' && !isNaN(parseFloat(parsed.amount.replace(/,/g, '')))
          ? parseFloat(parsed.amount.replace(/,/g, ''))
          : null;

      return {
        referenceNumber: parsed.referenceNumber ? String(parsed.referenceNumber).trim() : '',
        amount: amountVal,
        dateTime: parsed.dateTime ? String(parsed.dateTime).trim() : '',
        bankOrChannel: parsed.bankOrChannel ? String(parsed.bankOrChannel).trim() : '',
        senderName: parsed.senderName ? String(parsed.senderName).trim() : '',
        source: 'ai',
      };
    } catch (err) {
      lastError = err;
    }
  }

  console.warn('Gemini receipt extraction failed, falling back to browser OCR:', lastError);
  return null;
}

/**
 * Parses raw OCR text from Philippine bank / e-wallet receipts (Landbank, GCash, Maya, InstaPay, BDO, BPI, etc.)
 */
export function parsePhilippineReceiptText(rawText: string): ExtractedReceipt {
  const text = rawText.replace(/\r/g, '\n');
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);

  // 1. Detect Bank / Payment Channel
  const channelMatchers: [RegExp, string][] = [
    [/\blandbank\b|\blbp\b/i, 'Landbank'],
    [/\bgcash\b/i, 'GCash'],
    [/\bmaya\b|\bpaymaya\b/i, 'Maya'],
    [/\binstapay\b/i, 'InstaPay'],
    [/\bpesonet\b/i, 'PESONet'],
    [/\bbdo\b/i, 'BDO'],
    [/\bbpi\b/i, 'BPI'],
    [/\bunionbank\b/i, 'UnionBank'],
    [/\bmetrobank\b/i, 'Metrobank'],
    [/\bseabank\b|\bmaribank\b/i, 'SeaBank'],
    [/\bpnb\b/i, 'PNB'],
    [/\brcbc\b/i, 'RCBC'],
    [/\bchinabank\b/i, 'ChinaBank'],
  ];
  let bankOrChannel = '';
  for (const [regex, label] of channelMatchers) {
    if (regex.test(text)) {
      bankOrChannel = label;
      break;
    }
  }

  // 2. Extract Reference / Transaction / Trace Number
  let referenceNumber = '';
  const refPatterns = [
    /(?:ref(?:erence)?\.?\s*(?:no\.?|number|#)?|trace\s*(?:no\.?|#)?|trans(?:action)?\s*(?:id|no\.?|ref\.?)|confirmation\s*(?:no\.?|#)|approval\s*code)\s*[:#-]?\s*([A-Z0-9][A-Z0-9\s-]{5,26})/i,
  ];
  for (const line of lines) {
    for (const pat of refPatterns) {
      const m = line.match(pat);
      if (m && m[1]) {
        const cleaned = m[1].replace(/\s+/g, '').replace(/[^A-Z0-9-]/gi, '');
        if (cleaned.length >= 6 && /\d{4,}/.test(cleaned)) {
          referenceNumber = cleaned;
          break;
        }
      }
    }
    if (referenceNumber) break;
  }

  // Check next-line reference number (e.g. "Reference No." on one line, digits on next line)
  if (!referenceNumber) {
    for (let i = 0; i < lines.length - 1; i++) {
      if (/(?:ref(?:erence)?|trace|transaction|confirmation)\s*(?:no\.?|number|id|#)?$/i.test(lines[i])) {
        const nextClean = lines[i + 1].replace(/\s+/g, '').replace(/[^A-Z0-9-]/gi, '');
        if (nextClean.length >= 6 && /\d{4,}/.test(nextClean)) {
          referenceNumber = nextClean;
          break;
        }
      }
    }
  }

  // Fallback: standalone long numeric reference (9-18 digits, excluding known Landbank account 0992100982)
  if (!referenceNumber) {
    const longNums = text.match(/\b\d{4}\s?\d{3}\s?\d{3,8}\b|\b\d{9,18}\b/g) || [];
    for (const candidate of longNums) {
      const clean = candidate.replace(/\s+/g, '');
      if (clean !== '0992100982' && !clean.startsWith('0945')) {
        referenceNumber = clean;
        break;
      }
    }
  }

  // 3. Extract Amount (PHP / ₱ / Amount / Total)
  let amount: number | null = null;
  const amountCandidates: number[] = [];
  const parseMoney = (s: string) => {
    const n = parseFloat(s.replace(/,/g, ''));
    return !isNaN(n) && n >= 100 && n <= 1_000_000 ? n : null;
  };

  // Priority 1: Explicit currency prefix (PHP 3,800.00 / ₱3,800.00 / P 3,800.00)
  const currencyRegex = /(?:PHP|Php|₱|P)\s*([0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]{2})?|[0-9]{3,6}\.[0-9]{2})/g;
  let cm: RegExpExecArray | null;
  while ((cm = currencyRegex.exec(text)) !== null) {
    const val = parseMoney(cm[1]);
    if (val !== null) amountCandidates.push(val);
  }

  // Priority 2: Labeled Amount / Total line
  if (amountCandidates.length === 0) {
    for (let i = 0; i < lines.length; i++) {
      if (/(?:total|amount|sent|paid|transfer\s*amount)/i.test(lines[i])) {
        const combined = `${lines[i]} ${lines[i + 1] || ''}`;
        const m = combined.match(/([0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]{2})?|[0-9]{3,6}\.[0-9]{2})/);
        if (m) {
          const val = parseMoney(m[1]);
          if (val !== null) {
            amountCandidates.push(val);
            break;
          }
        }
      }
    }
  }

  if (amountCandidates.length > 0) {
    // Take the largest plausible amount (e.g. avoids picking a ₱15 InstaPay transfer fee!)
    amount = Math.max(...amountCandidates);
  }

  // 4. Extract Date / Time
  let dateTime = '';
  const dateMatch = text.match(
    /(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}(?:\s+\d{1,2}:\d{2}(?:\s*[AP]M)?)?|\d{4}-\d{2}-\d{2}(?:\s+\d{1,2}:\d{2})?|\d{2}\/\d{2}\/\d{4}(?:\s+\d{1,2}:\d{2}(?:\s*[AP]M)?)?)/i
  );
  if (dateMatch) {
    dateTime = dateMatch[0].trim();
  }

  return {
    referenceNumber,
    amount,
    dateTime,
    bankOrChannel,
    senderName: '',
    source: 'ocr',
  };
}

async function extractReceiptWithOcr(imageUrl: string): Promise<ExtractedReceipt | null> {
  try {
    const Tesseract = await import('tesseract.js');
    const result = await Tesseract.recognize(imageUrl, 'eng');
    const rawText = result?.data?.text || '';
    if (!rawText.trim()) return null;
    return parsePhilippineReceiptText(rawText);
  } catch (err) {
    console.error('Tesseract OCR fallback failed:', err);
    return null;
  }
}

/**
 * Dual-engine receipt extractor:
 * 1. Tries Gemini Vision (fast & high accuracy) when VITE_GEMINI_API_KEY is available.
 * 2. Automatically falls back to lazily-loaded Tesseract.js client-side OCR so it
 *    works 100% of the time on Render even without an API key.
 */
export async function extractReceiptDetails(imageUrl: string): Promise<ExtractedReceipt | null> {
  const aiResult = await extractReceiptWithGemini(imageUrl);
  if (aiResult && (aiResult.referenceNumber || aiResult.amount !== null)) {
    return aiResult;
  }
  const ocrResult = await extractReceiptWithOcr(imageUrl);
  return ocrResult || aiResult;
}
