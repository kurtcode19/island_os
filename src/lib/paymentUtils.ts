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
  receiptImageUrl?: string | null;
  note?: string | null;
  recordedAt: string;
  recordedBy: string;
}

export interface DownpaymentRule {
  enabled: boolean;
  mode: 'percentage' | 'fixed';
  percentage: number;
  fixedAmount: number;
}

export interface DownpaymentPolicy {
  enabled: boolean;
  room: DownpaymentRule;
  event: DownpaymentRule;
}

export const DEFAULT_DOWNPAYMENT_POLICY: DownpaymentPolicy = {
  enabled: true,
  room: { enabled: true, mode: 'percentage', percentage: 50, fixedAmount: 1000 },
  event: { enabled: true, mode: 'percentage', percentage: 50, fixedAmount: 1000 },
};

export function resolveDownpaymentPolicy(raw?: any): DownpaymentPolicy {
  if (!raw || typeof raw !== 'object') return DEFAULT_DOWNPAYMENT_POLICY;
  const mergeRule = (r: any, fallback: DownpaymentRule): DownpaymentRule => ({
    enabled: typeof r?.enabled === 'boolean' ? r.enabled : fallback.enabled,
    mode: r?.mode === 'fixed' ? 'fixed' : 'percentage',
    percentage: Math.min(99, Math.max(1, Number(r?.percentage) || fallback.percentage)),
    fixedAmount: Math.max(1, Number(r?.fixedAmount) || fallback.fixedAmount),
  });
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : DEFAULT_DOWNPAYMENT_POLICY.enabled,
    room: mergeRule(raw.room, DEFAULT_DOWNPAYMENT_POLICY.room),
    event: mergeRule(raw.event, DEFAULT_DOWNPAYMENT_POLICY.event),
  };
}

export function calculateRequiredDownpayment(
  total: number,
  category: 'room' | 'event',
  policy: DownpaymentPolicy,
): { allowed: boolean; amount: number; label: string; percent: number | null; mode: 'percentage' | 'fixed' } {
  const rule = category === 'event' ? policy.event : policy.room;
  if (!policy.enabled || !rule.enabled || total <= 0) {
    return { allowed: false, amount: total, label: 'Full Payment', percent: 100, mode: 'percentage' };
  }
  const amount =
    rule.mode === 'percentage'
      ? Math.round((total * Math.min(99, Math.max(1, rule.percentage))) / 100)
      : Math.min(total, Math.max(1, Math.round(rule.fixedAmount)));
  if (amount <= 0 || amount >= total) {
    return { allowed: false, amount: total, label: 'Full Payment', percent: 100, mode: rule.mode };
  }
  const label =
    rule.mode === 'percentage'
      ? `${rule.percentage}% Downpayment`
      : `₱${amount.toLocaleString()} Downpayment`;
  return {
    allowed: true,
    amount,
    label,
    percent: rule.mode === 'percentage' ? rule.percentage : Math.round((amount / total) * 100),
    mode: rule.mode,
  };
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

export function getBookingOverpayment(b: any): number {
  if (b?.overpaymentStatus === 'refunded') return 0;
  return Math.max(0, getBookingAmountPaid(b) - getBookingTotal(b));
}

export interface ReceiptMismatchClassification {
  status: 'exact' | 'dp_exact' | 'likely_fee' | 'underpaid' | 'overpaid_within_total' | 'overpaid_total' | 'unknown';
  diff: number;
  badge: string;
  detail: string;
  suggestedAmount: number | null;
  tone: 'emerald' | 'amber' | 'blue' | 'slate';
}

export function classifyReceiptMismatch(
  detected: number | null,
  expectedTarget: number,
  remaining: number,
  alreadyPaid: number,
): ReceiptMismatchClassification {
  if (detected === null || !Number.isFinite(detected) || detected <= 0) {
    return {
      status: 'unknown',
      diff: 0,
      badge: 'Manual Check',
      detail: 'Could not detect an amount automatically. Inspect the receipt and enter the verified peso amount below.',
      suggestedAmount: expectedTarget > 0 ? expectedTarget : remaining,
      tone: 'slate',
    };
  }

  const rounded = Math.round(detected);

  if (Math.abs(rounded - remaining) < 1) {
    return {
      status: 'exact',
      diff: 0,
      badge: alreadyPaid > 0 ? 'Balance Match ✓' : 'Full Match ✓',
      detail: alreadyPaid > 0
        ? `Matches remaining balance (₱${remaining.toLocaleString()}).`
        : `Matches full booking total (₱${remaining.toLocaleString()}).`,
      suggestedAmount: remaining,
      tone: 'emerald',
    };
  }

  if (expectedTarget > 0 && expectedTarget < remaining && Math.abs(rounded - expectedTarget) < 1) {
    return {
      status: 'dp_exact',
      diff: 0,
      badge: 'Downpayment Match ✓',
      detail: `Matches expected downpayment (₱${expectedTarget.toLocaleString()}).`,
      suggestedAmount: expectedTarget,
      tone: 'emerald',
    };
  }

  // Common Philippine InstaPay / PESONet / GCash transfer fee (+₱10 to +₱50)
  const diffFromTarget = rounded - expectedTarget;
  const diffFromRemaining = rounded - remaining;
  if (expectedTarget > 0 && diffFromTarget >= 10 && diffFromTarget <= 50) {
    return {
      status: 'likely_fee',
      diff: diffFromTarget,
      badge: `Likely Bank Fee (+₱${diffFromTarget})`,
      detail: `Detected ₱${rounded.toLocaleString()} (+₱${diffFromTarget} over ₱${expectedTarget.toLocaleString()} — likely includes InstaPay/bank fee). Credit the net ₱${expectedTarget.toLocaleString()}.`,
      suggestedAmount: expectedTarget,
      tone: 'blue',
    };
  }
  if (diffFromRemaining >= 10 && diffFromRemaining <= 50) {
    return {
      status: 'likely_fee',
      diff: diffFromRemaining,
      badge: `Likely Bank Fee (+₱${diffFromRemaining})`,
      detail: `Detected ₱${rounded.toLocaleString()} (+₱${diffFromRemaining} over ₱${remaining.toLocaleString()} — likely includes InstaPay/bank fee). Credit the net ₱${remaining.toLocaleString()}.`,
      suggestedAmount: remaining,
      tone: 'blue',
    };
  }

  if (rounded < expectedTarget) {
    const shortBy = expectedTarget - rounded;
    return {
      status: 'underpaid',
      diff: -shortBy,
      badge: `Short by ₱${shortBy.toLocaleString()}`,
      detail: `₱${shortBy.toLocaleString()} below expected ₱${expectedTarget.toLocaleString()}. You can accept ₱${rounded.toLocaleString()} & carry the balance, or credit ₱${rounded.toLocaleString()} and request a ₱${shortBy.toLocaleString()} top-up.`,
      suggestedAmount: rounded,
      tone: 'amber',
    };
  }

  if (rounded > expectedTarget && rounded < remaining) {
    const extra = rounded - expectedTarget;
    return {
      status: 'overpaid_within_total',
      diff: extra,
      badge: `Higher DP (+₱${extra.toLocaleString()})`,
      detail: `Guest paid ₱${extra.toLocaleString()} more than the required downpayment — lowers arrival balance to ₱${(remaining - rounded).toLocaleString()}.`,
      suggestedAmount: rounded,
      tone: 'emerald',
    };
  }

  const overBy = rounded - remaining;
  return {
    status: 'overpaid_total',
    diff: overBy,
    badge: `Overpaid +₱${overBy.toLocaleString()}`,
    detail: `Exceeds total due by ₱${overBy.toLocaleString()}. Crediting ₱${rounded.toLocaleString()} marks the booking paid and flags ₱${overBy.toLocaleString()} refund/credit due at check-in.`,
    suggestedAmount: rounded,
    tone: 'blue',
  };
}

export function findDuplicateReceiptReference(
  bookings: any[],
  currentBookingId: string,
  refNum: string,
): { id: string; touristName: string; date: string; status: string } | null {
  const normalized = (refNum || '').trim().toLowerCase();
  if (normalized.length < 5) return null;

  for (const b of bookings) {
    if (!b || b.id === currentBookingId || b.status === 'cancelled') continue;
    const refs = new Set<string>();
    if (b.receiptReferenceNumber) refs.add(String(b.receiptReferenceNumber).trim().toLowerCase());
    if (b.receiptExtracted?.referenceNumber) refs.add(String(b.receiptExtracted.referenceNumber).trim().toLowerCase());
    if (b.paymentReferenceNumber) refs.add(String(b.paymentReferenceNumber).trim().toLowerCase());
    if (Array.isArray(b.paymentHistory)) {
      for (const h of b.paymentHistory) {
        if (h?.referenceNumber) refs.add(String(h.referenceNumber).trim().toLowerCase());
      }
    }
    if (refs.has(normalized)) {
      return {
        id: b.id,
        touristName: b.touristName || 'Guest',
        date: b.date || '',
        status: b.status || 'pending',
      };
    }
  }
  return null;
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

