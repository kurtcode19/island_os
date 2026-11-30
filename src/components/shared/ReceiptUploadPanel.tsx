import { useState } from 'react';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { toast } from 'sonner';
import { db } from '../../firebase';
import { LANDBANK_DETAILS, copyToClipboard } from '../../lib/paymentUtils';
import { compressReceiptImage } from '../../lib/receiptUtils';
import { UilCheckCircle, UilCamera, UilSync, UilTimes } from '@/icons';

interface ReceiptUploadPanelProps {
  bookingId: string;
  amount: number;
  serviceName?: string;
  paymentLabel?: string;
  receiptType?: 'downpayment' | 'full' | 'balance';
  showBankDetails?: boolean;
  onUploaded?: () => void;
}

export default function ReceiptUploadPanel({
  bookingId,
  amount,
  serviceName,
  paymentLabel,
  receiptType = 'full',
  showBankDetails = true,
  onUploaded,
}: ReceiptUploadPanelProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [referenceNumber, setReferenceNumber] = useState('');
  const [senderName, setSenderName] = useState('');
  const [uploadedDone, setUploadedDone] = useState(false);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    try {
      const compressed = await compressReceiptImage(file);
      setPreviewUrl(compressed);
    } catch (err: any) {
      toast.error(err?.message || 'Could not process image');
    } finally {
      setCompressing(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async () => {
    if (!previewUrl) {
      toast.error('Please select a screenshot or photo of your receipt first');
      return;
    }
    setSubmitting(true);
    try {
      await updateDoc(doc(db, 'bookings', bookingId), {
        receiptImageUrl: previewUrl,
        receiptReferenceNumber: referenceNumber.trim() || null,
        receiptSenderName: senderName.trim() || null,
        receiptUploadedAt: serverTimestamp(),
        receiptUploadedBy: 'customer',
        receiptVerifiedAt: null,
        receiptRejectedAt: null,
        receiptRejectionReason: null,
        receiptExtracted: null,
        pendingReceiptType: receiptType,
      });
      setUploadedDone(true);
      toast.success('Receipt submitted! Front desk will verify it shortly.');
      onUploaded?.();
    } catch (err: any) {
      console.error('Receipt upload error:', err);
      toast.error(err?.message || 'Failed to save receipt. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (uploadedDone) {
    return (
      <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 text-center space-y-2">
        <div className="w-11 h-11 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
          <UilCheckCircle size="24" />
        </div>
        <p className="text-sm font-bold text-emerald-900">Payment Receipt Received!</p>
        <p className="text-xs text-emerald-700">
          Our front desk is verifying your transfer. You can track live confirmation status anytime in My Bookings.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-left">
      {showBankDetails && (
        <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {LANDBANK_DETAILS.bankName} Transfer Details
            </span>
            {serviceName && (
              <span className="text-[11px] font-semibold text-slate-600 truncate max-w-[160px]">{serviceName}</span>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 bg-white border border-slate-200/80 rounded-xl px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold text-slate-400 uppercase">Account Number</p>
                <p className="text-sm font-extrabold font-mono text-slate-900 tracking-wide">{LANDBANK_DETAILS.accountNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => copyToClipboard(LANDBANK_DETAILS.accountNumber, 'Account number')}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold transition-colors shrink-0"
              >
                Copy
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="flex items-center justify-between gap-2 bg-white border border-slate-200/80 rounded-xl px-3.5 py-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold text-slate-400 uppercase">Account Name</p>
                  <p className="text-xs font-bold text-slate-900 truncate">{LANDBANK_DETAILS.accountName}</p>
                </div>
                <button
                  type="button"
                  onClick={() => copyToClipboard(LANDBANK_DETAILS.accountName, 'Account name')}
                  className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition-colors shrink-0"
                >
                  Copy
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 bg-white border border-slate-200/80 rounded-xl px-3.5 py-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold text-slate-400 uppercase">{paymentLabel || 'Exact Amount'}</p>
                  <p className="text-xs font-extrabold text-[#8b7355]">₱{(amount || 0).toLocaleString()}</p>
                </div>
                <button
                  type="button"
                  onClick={() => copyToClipboard(String(amount || 0), 'Amount')}
                  className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition-colors shrink-0"
                >
                  Copy
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Image Upload / Preview */}
      {previewUrl ? (
        <div className="relative rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3">
          <button
            type="button"
            onClick={() => setPreviewUrl(null)}
            className="absolute top-2 right-2 p-1.5 rounded-full bg-white/90 hover:bg-white text-slate-600 shadow-sm border border-slate-200"
            title="Remove photo"
          >
            <UilTimes size="14" />
          </button>
          <img
            src={previewUrl}
            alt="Receipt preview"
            className="w-full max-h-52 object-contain rounded-xl bg-white border border-slate-100"
          />
          <p className="text-[11px] text-emerald-700 font-semibold text-center mt-2">
            ✓ Receipt image ready (auto-optimized for fast upload)
          </p>
        </div>
      ) : (
        <label className="flex flex-col items-center justify-center p-6 rounded-2xl border-2 border-dashed border-[#8b7355]/40 bg-[#8b7355]/5 hover:bg-[#8b7355]/10 cursor-pointer transition-all text-center">
          <div className="w-11 h-11 rounded-xl bg-white border border-[#8b7355]/20 flex items-center justify-center text-[#8b7355] mb-2.5 shadow-xs">
            {compressing ? <UilSync size="20" className="animate-spin" /> : <UilCamera size="20" />}
          </div>
          <span className="text-sm font-bold text-[#1d1d1f]">
            {compressing ? 'Optimizing image...' : 'Tap to upload payment screenshot'}
          </span>
          <span className="text-[11px] text-[#6e6e73] mt-1">
            JPG, PNG, or WEBP · Automatically compressed for fast upload
          </span>
          <input
            type="file"
            accept="image/*"
            onChange={handleFilePick}
            disabled={compressing || submitting}
            className="hidden"
          />
        </label>
      )}

      {/* Optional Reference # & Sender Name */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Reference No. <span className="text-slate-400 font-normal">(optional)</span>
          </label>
          <input
            type="text"
            value={referenceNumber}
            onChange={e => setReferenceNumber(e.target.value)}
            placeholder="e.g. 1234567890"
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8b7355]/30 focus:border-[#8b7355]"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Sender Name <span className="text-slate-400 font-normal">(optional)</span>
          </label>
          <input
            type="text"
            value={senderName}
            onChange={e => setSenderName(e.target.value)}
            placeholder="Name on bank account"
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8b7355]/30 focus:border-[#8b7355]"
          />
        </div>
      </div>

      <button
        type="button"
        onClick={handleSubmit}
        disabled={!previewUrl || submitting || compressing}
        className="w-full py-3.5 px-5 rounded-xl bg-[#8b7355] hover:bg-[#725e45] text-white text-sm font-bold shadow-md shadow-[#8b7355]/20 transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
      >
        {submitting ? (
          <>
            <UilSync size="16" className="animate-spin" />
            <span>Submitting Receipt...</span>
          </>
        ) : (
          <>
            <UilCheckCircle size="16" />
            <span>Submit Payment Receipt</span>
          </>
        )}
      </button>
    </div>
  );
}
