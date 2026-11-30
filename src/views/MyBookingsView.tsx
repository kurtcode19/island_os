import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  UilCalendar,
  UilClock,
  UilCreditCard,
  UilCheckCircle,
  UilTimesCircle,
  UilExclamationCircle,
  UilAngleRightB,
  UilArrowLeft,
  UilRefresh,
  UilTicket,
  UilBuilding,
  UilShip,
  UilCompass,
  UilStar,
  UilSearch,
  UilRepeat,
  UilTimes,
  UilBedDouble,
  UilCamera,
} from '@/icons';
import { Link, useNavigate } from 'react-router-dom';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { toast } from 'sonner';
import ReviewForm from '../components/shared/ReviewForm';
import ReceiptUploadPanel from '../components/shared/ReceiptUploadPanel';
import { requestCancellation, processRefundEligibility } from '../lib/refundService';
import { QRCodeSVG } from 'qrcode.react';
import {
  LANDBANK_DETAILS,
  copyToClipboard,
  getBookingTotal,
  getBookingAmountPaid,
  getBookingBalance,
  getBookingOverpayment,
} from '../lib/paymentUtils';

export default function MyBookingsView() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [bookings, setBookings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [reviewBookingId, setReviewBookingId] = useState<string | null>(null);
  const [cancellingBooking, setCancellingBooking] = useState<{ id: string; eligibility: string } | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [reviewFilter, setReviewFilter] = useState<'all' | 'reviewable'>('all');
  const [receiptModalBooking, setReceiptModalBooking] = useState<any | null>(null);
  const [viewingReceiptUrl, setViewingReceiptUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.uid) {
      setLoading(false);
      return;
    }

    const q = query(
      collection(db, 'bookings'),
      where('touristUid', '==', user.uid)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const bookingsData: any[] = snapshot.docs.map(d => ({
        id: d.id,
        ...d.data(),
      }));
      bookingsData.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      setBookings(bookingsData);
      setLoading(false);
    }, (error) => {
      console.error('Bookings fetch error:', error);
      setLoading(false);
      handleFirestoreError(error, OperationType.LIST, 'bookings');
    });

    return () => unsubscribe();
  }, [user?.uid]);

  const getStatusColor = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'confirmed':
      case 'checked_in':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'pending':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'cancelled':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      case 'checked_out':
        return 'bg-purple-50 text-purple-700 border-purple-200';
      default:
        return 'bg-slate-50 text-slate-600 border-slate-200';
    }
  };

  const getServiceIcon = (type: string) => {
    switch (type?.toLowerCase()) {
      case 'stay': return UilBuilding;
      case 'transport': return UilShip;
      case 'tour': return UilCompass;
      default: return UilTicket;
    }
  };

  const getProgressStep = (b: any) => {
    if (b.status === 'confirmed' || b.status === 'checked_in' || b.status === 'checked_out') return 3;
    if (b.receiptImageUrl || b.paymentStatus === 'VERIFIED' || b.paymentStatus === 'PAID' || b.paymentStatus === 'PARTIAL') return 2;
    return 1;
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-3xl p-10 text-center border border-gray-200 shadow-lg max-w-md w-full">
          <div className="w-16 h-16 rounded-2xl bg-slate-900 text-white flex items-center justify-center mx-auto mb-5">
            <UilCompass size="30" />
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Sign In Required</h2>
          <p className="text-sm text-gray-500 mb-6">
            Sign in to view your reservations, upload payment receipts, and access your booking QR code.
          </p>
          <button
            onClick={login}
            className="w-full py-3.5 px-6 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold transition-colors"
          >
            Sign In with Google
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 pb-24">
        <div className="bg-white border-b border-gray-200 pt-10 pb-8">
          <div className="max-w-4xl mx-auto px-5">
            <div className="w-28 h-4 bg-gray-100 rounded animate-pulse mb-4" />
            <div className="w-56 h-8 bg-gray-100 rounded-lg animate-pulse mb-2" />
            <div className="w-40 h-4 bg-gray-100 rounded animate-pulse" />
          </div>
        </div>
        <div className="max-w-4xl mx-auto px-5 mt-8 space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="bg-white rounded-2xl p-6 border border-gray-200 animate-pulse space-y-4">
              <div className="w-48 h-5 bg-gray-100 rounded" />
              <div className="w-full h-16 bg-gray-100 rounded-xl" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const confirmedCount = bookings.filter(b => b.status === 'confirmed' || b.status === 'checked_in').length;
  const actionNeededCount = bookings.filter(
    b => b.status === 'pending' && !b.receiptImageUrl && b.paymentStatus !== 'PAID' && b.paymentStatus !== 'VERIFIED' && b.paymentStatus !== 'PARTIAL'
  ).length;

  const filteredBookings = bookings.filter(b => {
    if (statusFilter !== 'all' && b.status !== statusFilter) return false;
    if (reviewFilter === 'reviewable' && b.paymentStatus !== 'PAID' && b.paymentStatus !== 'VERIFIED') return false;
    return true;
  });

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      {/* Clean Header */}
      <div className="bg-white border-b border-gray-200 pt-8 pb-7">
        <div className="max-w-4xl mx-auto px-5">
          <Link to="/" className="inline-flex items-center gap-2 text-xs font-semibold text-gray-500 hover:text-gray-900 transition-colors mb-5">
            <UilArrowLeft size="15" />
            <span>Back to Home</span>
          </Link>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <span className="text-[11px] font-bold text-[#8b7355] uppercase tracking-[0.15em]">My Bookings</span>
              <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 tracking-tight mt-1">Your Reservations</h1>
              <p className="text-sm text-gray-500 mt-1">Track confirmations, upload payment receipts, and view your check-in QR.</p>
            </div>
            <div className="flex items-center gap-2.5">
              {actionNeededCount > 0 && (
                <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 block">Action Needed</span>
                  <p className="text-xl font-extrabold text-amber-800 leading-tight">{actionNeededCount}</p>
                </div>
              )}
              <div className="px-4 py-2.5 rounded-xl bg-slate-900 text-white">
                <span className="text-[10px] font-bold uppercase tracking-wider text-white/60 block">Confirmed</span>
                <p className="text-xl font-extrabold text-emerald-400 leading-tight">{confirmedCount}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-5 mt-6">
        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="inline-flex flex-wrap gap-1 bg-white p-1 rounded-xl border border-gray-200 shadow-xs">
            {[
              { id: 'all', label: 'All', count: bookings.length },
              { id: 'pending', label: 'Pending', count: bookings.filter(b => b.status === 'pending').length },
              { id: 'confirmed', label: 'Confirmed', count: bookings.filter(b => b.status === 'confirmed').length },
              { id: 'cancelled', label: 'Cancelled', count: bookings.filter(b => b.status === 'cancelled').length },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setStatusFilter(f.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                  statusFilter === f.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                }`}
              >
                <span>{f.label}</span>
                <span className={`text-[10px] px-1.5 rounded-full ${statusFilter === f.id ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-500'}`}>
                  {f.count}
                </span>
              </button>
            ))}
          </div>

          <button
            onClick={() => setReviewFilter(reviewFilter === 'all' ? 'reviewable' : 'all')}
            className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all flex items-center gap-1.5 ${
              reviewFilter === 'reviewable'
                ? 'bg-amber-500 border-amber-500 text-white shadow-xs'
                : 'bg-white border-gray-200 text-gray-600 hover:text-gray-900'
            }`}
          >
            <UilStar size="13" />
            <span>Reviewable</span>
          </button>
        </div>

        {/* Empty States */}
        {bookings.length === 0 ? (
          <div className="bg-white rounded-3xl p-12 text-center border border-gray-200 shadow-xs">
            <div className="w-16 h-16 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto mb-5">
              <UilCompass size="30" />
            </div>
            <h2 className="text-xl font-bold text-gray-900 mb-2">No bookings yet</h2>
            <p className="text-sm text-gray-500 mb-6 max-w-sm mx-auto">
              Reserve a room or function room at Dininggasan to see your bookings and payment status here.
            </p>
            <Link to="/" className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold transition-colors">
              <span>Explore Dininggasan</span>
              <UilAngleRightB size="16" />
            </Link>
          </div>
        ) : filteredBookings.length === 0 ? (
          <div className="bg-white rounded-3xl p-12 text-center border border-gray-200 shadow-xs">
            <div className="w-14 h-14 rounded-2xl bg-gray-100 text-gray-500 flex items-center justify-center mx-auto mb-4">
              <UilSearch size="24" />
            </div>
            <h2 className="text-lg font-bold text-gray-900 mb-1">No matching bookings</h2>
            <p className="text-sm text-gray-500 mb-5">Try clearing your filters to view all bookings.</p>
            <button
              onClick={() => { setStatusFilter('all'); setReviewFilter('all'); }}
              className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {filteredBookings.map((booking) => {
              const Icon = getServiceIcon(booking.serviceType);
              const totalAmount = getBookingTotal(booking);
              const paidAmount = getBookingAmountPaid(booking);
              const remainingBalance = getBookingBalance(booking);
              const overpaymentCredit = getBookingOverpayment(booking);
              const topUpRequested = Number(booking.topUpRequestedAmount || 0);
              const isDownpaymentOption = booking.paymentOption === 'downpayment' && booking.expectedDownpayment > 0 && paidAmount === 0;
              const amountDueNow = topUpRequested > 0
                ? topUpRequested
                : paidAmount > 0
                ? remainingBalance
                : isDownpaymentOption
                ? Math.min(totalAmount, Math.round(booking.expectedDownpayment))
                : totalAmount;
              const step = getProgressStep(booking);
              const hasPendingReceipt = Boolean(booking.receiptImageUrl) && !booking.receiptVerifiedAt && booking.paymentStatus !== 'VERIFIED' && booking.paymentStatus !== 'PAID';
              const isRejected = booking.status === 'pending' && !booking.receiptImageUrl && Boolean(booking.receiptRejectedAt);
              const isTopUpPending = booking.status === 'pending' && topUpRequested > 0 && !hasPendingReceipt;
              const isAwaitingPayment = booking.status === 'pending' && !hasPendingReceipt && !isTopUpPending && booking.paymentStatus !== 'PAID' && booking.paymentStatus !== 'VERIFIED' && booking.paymentStatus !== 'PARTIAL';
              const isUnderReview = booking.status !== 'cancelled' && hasPendingReceipt;

              return (
                <motion.div
                  key={booking.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden"
                >
                  {/* Top Summary Section */}
                  <div className="p-5 sm:p-6">
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="flex items-start gap-4 min-w-0">
                        <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
                          <Icon size="22" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize border ${getStatusColor(booking.status)}`}>
                              {(booking.status || 'pending').replace('_', ' ')}
                            </span>
                            <span className="text-[11px] font-mono text-gray-400">#{booking.id.slice(0, 8)}</span>
                          </div>
                          <h3 className="text-lg sm:text-xl font-bold text-gray-900 leading-tight">{booking.serviceName}</h3>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2 text-xs text-gray-600">
                            <span className="flex items-center gap-1.5 font-medium">
                              <UilCalendar size="14" className="text-[#8b7355]" />
                              {booking.date}
                            </span>
                            {booking.roomNumber && (
                              <span className="flex items-center gap-1.5 font-semibold text-gray-800">
                                <UilBedDouble size="14" className="text-[#8b7355]" />
                                {booking.bookingCategory === 'event'
                                  ? 'Function Room'
                                  : `${booking.roomCount && booking.roomCount > 1 ? `${booking.roomCount} Rooms: ` : 'Room '}${booking.roomNumber}`}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between border-t md:border-t-0 pt-3 md:pt-0 border-gray-100 shrink-0">
                        <span className="text-[11px] font-semibold text-gray-400 uppercase">Total</span>
                        <span className="text-xl font-extrabold text-gray-900">₱{totalAmount.toLocaleString()}</span>
                        {paidAmount > 0 && remainingBalance > 0 && (
                          <span className="text-[11px] font-bold text-amber-700 mt-0.5">
                            Paid ₱{paidAmount.toLocaleString()} · Bal ₱{remainingBalance.toLocaleString()}
                          </span>
                        )}
                        {paidAmount === 0 && isDownpaymentOption && (
                          <span className="text-[11px] font-bold text-[#8b7355] mt-0.5">
                            DP Due: ₱{amountDueNow.toLocaleString()}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* 3-Step Visual Progress Tracker (for active non-cancelled bookings) */}
                    {booking.status !== 'cancelled' && (
                      <div className="mt-5 pt-4 border-t border-gray-100">
                        <div className="grid grid-cols-3 gap-2">
                          {[
                            { num: 1, label: 'Booked' },
                            { num: 2, label: 'Receipt Sent' },
                            { num: 3, label: 'Confirmed' },
                          ].map(s => {
                            const done = step >= s.num;
                            return (
                              <div key={s.num} className="space-y-1.5">
                                <div className={`h-1.5 rounded-full transition-all ${done ? 'bg-emerald-500' : 'bg-gray-200'}`} />
                                <p className={`text-[11px] font-semibold flex items-center gap-1 ${done ? 'text-emerald-700' : 'text-gray-400'}`}>
                                  <span>{s.num}. {s.label}</span>
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* State-Driven Action & Payment Footer (Only ONE clear card per state!) */}
                  <div className="px-5 sm:px-6 pb-5 sm:pb-6">
                    {/* STATE 1: Receipt Rejected */}
                    {isRejected && (
                      <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 space-y-3">
                        <div className="flex items-start gap-3">
                          <UilExclamationCircle size="18" className="text-rose-600 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-rose-900">Receipt Needs Attention — Please Re-upload</p>
                            <p className="text-xs text-rose-700 mt-0.5">
                              Reason: <span className="font-semibold">{booking.receiptRejectionReason || 'Your previous receipt could not be verified.'}</span>
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => setReceiptModalBooking(booking)}
                            className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
                          >
                            <UilCamera size="14" /> Re-upload Payment Receipt
                          </button>
                          <button
                            onClick={() => {
                              const eligibility = processRefundEligibility(booking, new Date());
                              setCancellingBooking({ id: booking.id, eligibility });
                              setCancelReason('');
                            }}
                            className="px-4 py-2.5 rounded-xl bg-white border border-rose-200 text-rose-700 hover:bg-rose-100 text-xs font-semibold transition-colors"
                          >
                            Cancel Booking
                          </button>
                        </div>
                      </div>
                    )}

                    {/* STATE 1B: Top-Up Requested (Underpayment credited, shortfall needed) */}
                    {isTopUpPending && (
                      <div className="rounded-xl bg-amber-50 border border-amber-300 p-4 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-amber-950">
                              ₱{paidAmount.toLocaleString()} Received · Top-Up of ₱{topUpRequested.toLocaleString()} Needed
                            </p>
                            <p className="text-[11px] text-amber-800 mt-0.5">
                              {booking.topUpRequestNote || `Please transfer the remaining ₱${topUpRequested.toLocaleString()} to complete your required downpayment and upload the receipt below.`}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(String(topUpRequested), 'Top-up amount')}
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-[11px] font-bold text-amber-900 shrink-0"
                          >
                            Copy ₱{topUpRequested.toLocaleString()}
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => setReceiptModalBooking(booking)}
                            className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
                          >
                            <UilCamera size="14" /> Upload Top-Up Receipt (₱{topUpRequested.toLocaleString()})
                          </button>
                        </div>
                      </div>
                    )}

                    {/* STATE 2: Pending & Awaiting Payment (First Upload) */}
                    {isAwaitingPayment && !isRejected && (
                      <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-4 space-y-3.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-amber-950">
                              Step 2: Transfer {isDownpaymentOption ? `₱${amountDueNow.toLocaleString()} Downpayment` : `₱${totalAmount.toLocaleString()}`} via {LANDBANK_DETAILS.bankName} &amp; Upload Receipt
                            </p>
                            <p className="text-[11px] text-amber-800 mt-0.5">
                              Account: <span className="font-mono font-bold">{LANDBANK_DETAILS.accountNumber}</span> ({LANDBANK_DETAILS.accountName})
                              {isDownpaymentOption && ` · Remaining ₱${Math.max(0, totalAmount - amountDueNow).toLocaleString()} due on arrival`}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => copyToClipboard(LANDBANK_DETAILS.accountNumber, 'Account number')}
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-[11px] font-bold text-amber-900 transition-colors"
                            >
                              Copy Account #
                            </button>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(String(amountDueNow), isDownpaymentOption ? 'Downpayment amount' : 'Amount')}
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-[11px] font-bold text-amber-900 transition-colors"
                            >
                              Copy ₱{amountDueNow.toLocaleString()}
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => setReceiptModalBooking(booking)}
                            className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-[#8b7355] hover:bg-[#725e45] text-white text-xs font-bold transition-colors flex items-center justify-center gap-2 shadow-xs"
                          >
                            <UilCreditCard size="15" />
                            <span>Upload Payment Receipt</span>
                          </button>
                          <button
                            onClick={() => {
                              const eligibility = processRefundEligibility(booking, new Date());
                              setCancellingBooking({ id: booking.id, eligibility });
                              setCancelReason('');
                            }}
                            className="px-4 py-2.5 rounded-xl bg-white border border-gray-200 text-gray-600 hover:text-rose-600 hover:border-rose-200 text-xs font-semibold transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {/* STATE 3: Receipt Uploaded — Under Verification */}
                    {isUnderReview && (
                      <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-center gap-3.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => setViewingReceiptUrl(booking.receiptImageUrl)}
                            className="w-14 h-14 rounded-xl overflow-hidden border border-emerald-200 bg-white shrink-0 hover:opacity-90 transition-opacity"
                            title="View uploaded receipt"
                          >
                            <img src={booking.receiptImageUrl} alt="Uploaded receipt" className="w-full h-full object-cover" />
                          </button>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-emerald-900">Receipt Uploaded · Verifying</span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-200/80 text-emerald-900">
                                In Review
                              </span>
                            </div>
                            <p className="text-[11px] text-emerald-800 mt-0.5">
                              Front desk is checking your transfer. Once verified, your booking & QR will activate automatically.
                            </p>
                            {booking.receiptReferenceNumber && (
                              <p className="text-[11px] font-mono text-emerald-900 mt-1">
                                Ref #: <span className="font-bold">{booking.receiptReferenceNumber}</span>
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setViewingReceiptUrl(booking.receiptImageUrl)}
                            className="px-3.5 py-2 rounded-lg bg-white border border-emerald-200 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition-colors"
                          >
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => setReceiptModalBooking(booking)}
                            className="px-3.5 py-2 rounded-lg bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 text-xs font-semibold transition-colors"
                          >
                            Replace
                          </button>
                        </div>
                      </div>
                    )}

                    {/* STATE 4: Confirmed / Checked In / Paid */}
                    {(booking.status === 'confirmed' || booking.status === 'checked_in' || booking.status === 'checked_out' || booking.ticketCode) && (
                      <div className="space-y-3">
                        {remainingBalance > 0 && !isUnderReview && (
                          <div className="rounded-xl bg-amber-50/80 border border-amber-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="text-xs">
                              <p className="font-bold text-amber-950">
                                Downpayment Verified · Balance Due: ₱{remainingBalance.toLocaleString()}
                              </p>
                              <p className="text-[11px] text-amber-800 mt-0.5">
                                Paid ₱{paidAmount.toLocaleString()} of ₱{totalAmount.toLocaleString()}. Pay the remaining balance at check-in or upload a Landbank transfer receipt now.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setReceiptModalBooking(booking)}
                              className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 transition-colors"
                            >
                              Pay Balance Online
                            </button>
                          </div>
                        )}
                        {overpaymentCredit > 0 && (
                          <div className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 text-xs text-blue-900">
                            <p className="font-bold">Overpayment Credit: ₱{overpaymentCredit.toLocaleString()}</p>
                            <p className="text-[11px] text-blue-800 mt-0.5">
                              {booking.overpaymentStatus === 'applied_credit'
                                ? 'Applied as credit toward your stay.'
                                : 'You overpaid the booking total — our front desk will refund or apply this as credit at check-in.'}
                            </p>
                          </div>
                        )}
                        <div className="rounded-xl bg-gray-50 border border-gray-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="flex items-center gap-4">
                            <div className="bg-white p-2 rounded-xl border border-gray-200 shrink-0">
                              <QRCodeSVG
                                value={`${window.location.origin}/my-bookings?booking=${booking.id}`}
                                size={68}
                                level="M"
                              />
                            </div>
                            <div>
                              <p className="text-xs font-bold text-emerald-700 flex items-center gap-1.5">
                                <UilCheckCircle size="15" />
                                {booking.ticketCode ? `Ticket: ${booking.ticketCode}` : 'Booking Confirmed · Ready for Check-In'}
                              </p>
                              <p className="text-[11px] text-gray-500 mt-0.5">
                                Show this QR code at the Dininggasan front desk upon arrival.
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              onClick={() => setReviewBookingId(booking.id)}
                              className="px-3.5 py-2 rounded-lg bg-white border border-amber-200 text-amber-700 hover:bg-amber-50 text-xs font-bold flex items-center gap-1.5 transition-colors"
                            >
                              <UilStar size="13" /> Review
                            </button>
                            <button
                              onClick={() => navigate('/')}
                              className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                            >
                              <UilRepeat size="13" /> Book Again
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* STATE 5: Cancelled */}
                    {booking.status === 'cancelled' && (
                      <div className="rounded-xl bg-rose-50/50 border border-rose-100 px-4 py-3 flex items-center gap-2 text-xs text-rose-700 font-semibold">
                        <UilTimesCircle size="16" />
                        <span>This booking was cancelled.</span>
                      </div>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {/* Receipt Upload Modal */}
      <AnimatePresence>
        {receiptModalBooking && (
          <div
            className="fixed inset-0 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center z-50 p-4"
            onClick={() => setReceiptModalBooking(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={e => e.stopPropagation()}
              className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-gray-200"
            >
              <div className="sticky top-0 bg-white border-b border-gray-100 px-5 py-4 flex items-center justify-between z-10">
                <div>
                  <h3 className="text-base font-bold text-gray-900">Upload Payment Receipt</h3>
                  <p className="text-xs text-gray-500">{receiptModalBooking.serviceName}</p>
                </div>
                <button
                  onClick={() => setReceiptModalBooking(null)}
                  className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  <UilTimes size="18" />
                </button>
              </div>
              <div className="p-5">
                {(() => {
                  const modalTotal = getBookingTotal(receiptModalBooking);
                  const modalPaid = getBookingAmountPaid(receiptModalBooking);
                  const modalBalance = getBookingBalance(receiptModalBooking);
                  const modalTopUp = Number(receiptModalBooking.topUpRequestedAmount || 0);
                  const modalIsBalance = modalPaid > 0 && modalBalance > 0;
                  const modalIsDp =
                    !modalIsBalance &&
                    receiptModalBooking.paymentOption === 'downpayment' &&
                    receiptModalBooking.expectedDownpayment > 0;
                  const modalDue = modalTopUp > 0
                    ? modalTopUp
                    : modalIsBalance
                    ? modalBalance
                    : modalIsDp
                    ? Math.min(modalTotal, Math.round(receiptModalBooking.expectedDownpayment))
                    : modalTotal;
                  return (
                    <ReceiptUploadPanel
                      bookingId={receiptModalBooking.id}
                      amount={modalDue}
                      paymentLabel={modalTopUp > 0 ? 'Top-Up Amount' : modalIsBalance ? 'Remaining Balance' : modalIsDp ? 'Downpayment' : 'Exact Amount'}
                      receiptType={modalTopUp > 0 || modalIsBalance ? 'balance' : modalIsDp ? 'downpayment' : 'full'}
                      serviceName={receiptModalBooking.serviceName}
                      onUploaded={() => setTimeout(() => setReceiptModalBooking(null), 900)}
                    />
                  );
                })()}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* In-App Receipt Lightbox Modal */}
      <AnimatePresence>
        {viewingReceiptUrl && (
          <div
            className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setViewingReceiptUrl(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={e => e.stopPropagation()}
              className="relative max-w-2xl w-full bg-white rounded-2xl overflow-hidden shadow-2xl"
            >
              <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
                <span className="text-xs font-bold text-gray-800">Uploaded Payment Receipt</span>
                <button
                  onClick={() => setViewingReceiptUrl(null)}
                  className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                >
                  <UilTimes size="18" />
                </button>
              </div>
              <div className="p-4 bg-gray-950 flex items-center justify-center max-h-[78vh] overflow-auto">
                <img src={viewingReceiptUrl} alt="Receipt full preview" className="max-h-[72vh] w-auto object-contain rounded-lg" />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Review Modal */}
      <AnimatePresence>
        {reviewBookingId && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-6">
            <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setReviewBookingId(null)} />
            <div className="relative w-full max-w-lg">
              {(() => {
                const booking = bookings.find(b => b.id === reviewBookingId);
                if (!booking) return null;
                return (
                  <ReviewForm
                    bookingId={reviewBookingId}
                    businessId={booking.businessId || 'catarman_lgu'}
                    serviceId={booking.serviceId}
                    serviceName={booking.serviceName}
                    onClose={() => setReviewBookingId(null)}
                  />
                );
              })()}
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* Cancellation Modal */}
      <AnimatePresence>
        {cancellingBooking && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setCancellingBooking(null)} />
            <div className="relative w-full max-w-md bg-white rounded-2xl p-6 shadow-2xl border border-gray-200">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-gray-900">Cancel Booking</h3>
                <button onClick={() => setCancellingBooking(null)} className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100">
                  <UilTimes size="18" />
                </button>
              </div>

              {cancellingBooking.eligibility === 'eligible' && (
                <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 mb-4 text-xs text-emerald-800">
                  <p className="font-bold text-emerald-900 mb-0.5">Full Refund Available</p>
                  <p>Cancelled more than 48 hours before check-in. You're eligible for a full refund.</p>
                </div>
              )}
              {cancellingBooking.eligibility === 'pending' && (
                <div className="p-4 bg-amber-50 rounded-xl border border-amber-200 mb-4 text-xs text-amber-800">
                  <p className="font-bold text-amber-900 mb-0.5">Partial / No Refund</p>
                  <p>Cancelled less than 48 hours before check-in. Refund will be reviewed by management.</p>
                </div>
              )}
              {cancellingBooking.eligibility === 'ineligible' && (
                <div className="p-4 bg-rose-50 rounded-xl border border-rose-200 mb-4 text-xs text-rose-800">
                  <p className="font-bold text-rose-900 mb-0.5">No Automatic Refund</p>
                  <p>Unable to determine refund eligibility. Management will review your request.</p>
                </div>
              )}

              <div className="mb-4">
                <label className="text-xs font-semibold text-gray-600 mb-1.5 block">Reason for Cancellation</label>
                <textarea
                  value={cancelReason}
                  onChange={e => setCancelReason(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-gray-50 rounded-xl border border-gray-200 outline-none focus:ring-2 focus:ring-slate-500 text-sm resize-none"
                  rows={3}
                  placeholder="Tell us why you're cancelling..."
                />
              </div>

              <button
                onClick={async () => {
                  setProcessingId(cancellingBooking.id);
                  try {
                    await requestCancellation(cancellingBooking.id, cancelReason || 'No reason provided');
                    setCancellingBooking(null);
                    toast.success('Booking cancelled');
                  } catch (error) {
                    handleFirestoreError(error, OperationType.UPDATE, `bookings/${cancellingBooking.id}`);
                  } finally {
                    setProcessingId(null);
                  }
                }}
                disabled={processingId === cancellingBooking.id}
                className="w-full bg-rose-600 hover:bg-rose-700 text-white py-3 rounded-xl font-bold text-sm transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {processingId === cancellingBooking.id ? (
                  <UilRefresh size="16" className="animate-spin" />
                ) : (
                  <UilTimesCircle size="16" />
                )}
                <span>Confirm Cancellation</span>
              </button>
            </div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
