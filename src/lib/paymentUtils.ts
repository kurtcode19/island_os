import { toast } from 'sonner';

export const LANDBANK_DETAILS = {
  accountName: 'LGU CATARMAN',
  accountNumber: '0992100982',
  bankName: 'LANDBANK',
  email: 'dininggasanriversideinn@gmail.com',
  phone: '9458019323',
};

export async function copyToClipboard(text: string, label = 'Copied') {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${label} copied: ${text}`);
  } catch {
    toast.error('Could not copy to clipboard');
  }
}

export function getPaymentInstructions() {
  return `Bank Transfer via LANDBANK
Account Name: ${LANDBANK_DETAILS.accountName}
Account Number: ${LANDBANK_DETAILS.accountNumber}
Email: ${LANDBANK_DETAILS.email}
Contact: ${LANDBANK_DETAILS.phone}`;
}

export const createPaymentIntent = async (..._args: any[]) => ({ clientSecret: '' });
export const getStripePublishableKey = () => '';
export const createPaymongoPayment = async (..._args: any[]): Promise<{ checkoutUrl?: string }> => ({ checkoutUrl: '' });

export type PaymentCollectionMode = 'full' | 'percentage' | 'fixed';

export interface PaymentHistoryEntry {
  amount: number;
  method: string;
  referenceNumber?: string | null;
  type: 'downpayment' | 'partial' | 'balance' | 'full';
  percent?: number | null;
  recordedAt: string;
  recordedBy: string;
}

export const DOWNPAYMENT_PERCENT_PRESETS = [20, 30, 50];

export function getBookingTotal(b: any): number {
  return Number(b?.totalPrice ?? b?.amount ?? 0) || 0;
}

export function getBookingAmountPaid(b: any): number {
  const total = getBookingTotal(b);
  if (typeof b?.amountPaid === 'number' && b.amountPaid >= 0) {
    return b.amountPaid;
  }
  if (b?.paymentStatus === 'PAID' || b?.paymentStatus === 'VERIFIED') {
    return total;
  }
  if (typeof b?.downpaymentAmount === 'number' && b.downpaymentAmount > 0) {
    return b.downpaymentAmount;
  }
  return 0;
}

export function getBookingBalance(b: any): number {
  return Math.max(0, getBookingTotal(b) - getBookingAmountPaid(b));
}

export function computePaymentAmount(
  mode: PaymentCollectionMode,
  baseAmount: number,
  percentValue: number,
  fixedValue: number,
): number {
  if (baseAmount <= 0) return 0;
  if (mode === 'full') return baseAmount;
  if (mode === 'percentage') {
    const clampedPct = Math.min(100, Math.max(0, Number(percentValue) || 0));
    return Math.min(baseAmount, Math.round((baseAmount * clampedPct) / 100));
  }
  const fixed = Math.max(0, Math.round(Number(fixedValue) || 0));
  return Math.min(baseAmount, fixed);
}

