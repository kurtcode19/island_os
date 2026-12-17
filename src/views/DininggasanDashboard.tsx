import { useEffect, useState, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { collection, query, where, onSnapshot, doc, deleteDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import {
  UilChartBar, UilCalendar, UilSignOutAlt, UilBuilding, UilArrowUpRight,
  UilUsersAlt, UilCreditCard, UilBedDouble, UilCheckCircle, UilTimes, UilTrashAlt, UilInfoCircle, UilPlus, UilSearch,
  UilSetting, UilBookOpen, UilDollarSign, UilFileAlt, UilThumbsUp, UilChartPie, UilShieldCheck,
  UilAngleLeftB, UilAngleRightB
} from '@/icons';
import { motion, AnimatePresence } from 'motion/react';
import {
  APPLE_EASE,
  IOS_SHEET_EASE,
  SPRING_SNAPPY,
  SPRING_TAB,
  MODAL_TRANSITION,
  SECTION_TRANSITION,
  TAP_SCALE,
  TAP_TILE,
} from '../lib/motion';
import { toast } from 'sonner';
import ReviewsModule from '../components/business/ReviewsModule';
import {
  LANDBANK_DETAILS,
  copyToClipboard,
  DOWNPAYMENT_PERCENT_PRESETS,
  computePaymentAmount,
  getBookingAmountPaid,
  getBookingBalance,
  getBookingOverpayment,
  getBookingTotal,
  classifyReceiptMismatch,
  findDuplicateReceiptReference,
  type PaymentCollectionMode,
  type PaymentHistoryEntry,
} from '../lib/paymentUtils';
import {
  extractReceiptDetails,
  hasReceiptScannerConfig,
  REJECT_REASON_PRESETS,
} from '../lib/receiptUtils';
import { downloadCsv } from '../lib/csv';
import {
  AnalyticsSection, RoomsSection, ExpensesSection, RatesSection,
  SettingsSection, HelpDocsSection, AdminsSection
} from '../components/admin/AdminSections';
import AddBookingModal from '../components/admin/AddBookingModal';
import { DININGGASAN_ROOM_COUNT } from '../data/dininggasanData';
import {
  stayRange, overlaps, pickFreeRoomNumbers, subscribeOccupancy, writeOccupancies,
  setOccupancyStatus, removeOccupancy, backfillRoomAssignments, dayKey,
} from '../lib/roomAssignment';

const BUSINESS_ID = 'dininggasan-catarman';
const TOTAL_ROOMS = DININGGASAN_ROOM_COUNT;
const ADMIN_EMAILS = [
  'kurtmier123@gmail.com',
  'dizasumalpong103@gmail.com',
];

const sidebarGroups = [
  {
    title: 'Operations',
    items: [
      { icon: UilBedDouble, label: 'Bookings & Desk', section: 'bookings' },
      { icon: UilBuilding, label: 'Room & Venue Calendar', section: 'rooms' },
    ],
  },
  {
    title: 'Business',
    items: [
      { icon: UilChartBar, label: 'Analytics', section: 'analytics' },
      { icon: UilFileAlt, label: 'Rates & Sessions', section: 'rates' },
      { icon: UilDollarSign, label: 'Expenses', section: 'expenses' },
      { icon: UilThumbsUp, label: 'Reviews & Ratings', section: 'reviews' },
    ],
  },
  {
    title: 'System',
    items: [
      { icon: UilShieldCheck, label: 'Admins', section: 'admins' },
      { icon: UilSetting, label: 'Settings', section: 'settings' },
      { icon: UilBookOpen, label: 'Help & Docs', section: 'help' },
    ],
  },
];

export default function DininggasanDashboard() {
  const { logout, user, profile, loading: authLoading, login } = useAuth();
  const location = useLocation();
  const [businessName, setBusinessName] = useState('Dininggasan');
  const [roomTypes, setRoomTypes] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState('bookings');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [selectedBooking, setSelectedBooking] = useState<any>(null);
  const [extensionDays, setExtensionDays] = useState(1);
  const [additionalCharge, setAdditionalCharge] = useState('');
  const [chargeDescription, setChargeDescription] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterCategory, setFilterCategory] = useState<'all' | 'room' | 'event'>('all');
  const [filterReceiptsOnly, setFilterReceiptsOnly] = useState(false);
  const [filterBalanceOnly, setFilterBalanceOnly] = useState(false);
  const [sortBy, setSortBy] = useState('date');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;
  const [selectedDate, setSelectedDate] = useState(() => dayKey(new Date()));
  const [occupancy, setOccupancy] = useState<any[]>([]);
  const [showAddBookingModal, setShowAddBookingModal] = useState(false);
  const [preselectedRoom, setPreselectedRoom] = useState<string | null>(null);
  const [preselectedCategory, setPreselectedCategory] = useState<'room' | 'event' | null>(null);
  const [showAdjustments, setShowAdjustments] = useState(false);
  const [zoomedReceiptUrl, setZoomedReceiptUrl] = useState<string | null>(null);
  const [scanningReceipt, setScanningReceipt] = useState(false);
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [walkInPayMethod, setWalkInPayMethod] = useState<'cash' | 'bank_transfer' | 'gcash'>('cash');
  const [walkInPayRef, setWalkInPayRef] = useState('');
  const [payCollectionMode, setPayCollectionMode] = useState<PaymentCollectionMode>('full');
  const [payDownpaymentPercent, setPayDownpaymentPercent] = useState<number>(50);
  const [payCustomAmount, setPayCustomAmount] = useState<string>('');
  const [verifiedReceiptAmountInput, setVerifiedReceiptAmountInput] = useState<string>('');
  const [verificationNote, setVerificationNote] = useState<string>('');
  const [recordingPayment, setRecordingPayment] = useState(false);

  const hasUnverifiedReceipt = (b: any) =>
    Boolean(b?.receiptImageUrl) &&
    !b?.receiptVerifiedAt &&
    b?.paymentStatus !== 'VERIFIED' &&
    b?.paymentStatus !== 'PAID';

  useEffect(() => {
    setPayCollectionMode('full');
    setPayDownpaymentPercent(50);
    setPayCustomAmount('');
    setWalkInPayRef('');
    setVerificationNote('');
    if (!selectedBooking) {
      setVerifiedReceiptAmountInput('');
      return;
    }
    const remaining = getBookingBalance(selectedBooking);
    const extractedAmt = typeof selectedBooking.receiptExtracted?.amount === 'number'
      ? selectedBooking.receiptExtracted.amount
      : null;
    const expectedTarget =
      selectedBooking.topUpRequestedAmount > 0
        ? Math.min(remaining, Math.round(selectedBooking.topUpRequestedAmount))
        : selectedBooking.paymentOption === 'downpayment' &&
          selectedBooking.expectedDownpayment > 0 &&
          getBookingAmountPaid(selectedBooking) === 0
        ? Math.min(remaining, Math.round(selectedBooking.expectedDownpayment))
        : remaining;
    const mismatch = classifyReceiptMismatch(extractedAmt, expectedTarget, remaining, getBookingAmountPaid(selectedBooking));
    if (mismatch.suggestedAmount && mismatch.suggestedAmount > 0) {
      setVerifiedReceiptAmountInput(String(mismatch.suggestedAmount));
    } else {
      setVerifiedReceiptAmountInput(String(expectedTarget));
    }
  }, [selectedBooking?.id, selectedBooking?.receiptExtracted?.amount]);

  useEffect(() => {
    return subscribeOccupancy(setOccupancy);
  }, []);

  const rooms = Array.from({ length: TOTAL_ROOMS }, (_, i) => ({
    id: i + 1,
    number: String(i + 1).padStart(2, '0'),
  }));

  const getRoomStatus = (roomId: number, checkDate?: string) => {
    const dateToCheck = checkDate || selectedDate;
    const roomNumber = String(roomId).padStart(2, '0');
    const booking = bookings.find(b => {
      if (b.status === 'cancelled' || b.status === 'checked_out') return false;
      const matchesRoom = b.roomNumbers?.includes?.(roomNumber)
        || b.roomNumber === roomNumber
        || (b.roomNumber && b.roomNumber.split(',').map((s: string) => s.trim()).includes(roomNumber));
      if (!matchesRoom) return false;
      const range = stayRange(b);
      if (!range) return false;
      return dateToCheck >= range.start && dateToCheck < range.end;
    });

    if (!booking) return { status: 'available', color: 'bg-gray-200 text-gray-700 hover:bg-gray-300', booking: null };
    if (booking.status === 'confirmed' || booking.status === 'checked_in') return { status: 'booked', color: 'bg-emerald-600 text-white hover:bg-emerald-700', booking };
    if (booking.status === 'pending') return { status: 'pending', color: 'bg-amber-500 text-white hover:bg-amber-600', booking };
    return { status: 'available', color: 'bg-gray-200 text-gray-700 hover:bg-gray-300', booking: null };
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm('Delete this booking?')) return;
    try {
      await deleteDoc(doc(db, 'bookings', id));
      await removeOccupancy(id);
      toast.success('Booking deleted');
      if (selectedBooking?.id === id) setSelectedBooking(null);
    } catch(err) {
      toast.error('Failed to delete');
    }
  };

  const handleConfirm = async (id: string) => {
    // selectedBooking is patched optimistically by the payment handlers, list may lag a snapshot
    const booking = selectedBooking?.id === id ? selectedBooking : bookings.find(b => b.id === id);
    const hasApprovedPayment =
      booking?.paymentStatus === 'VERIFIED' ||
      booking?.paymentStatus === 'PAID' ||
      booking?.paymentStatus === 'PARTIAL';
    if (!hasApprovedPayment && booking?.bookingSource !== 'walk-in') {
      toast.error('Verify or record at least a downpayment before confirming');
      return;
    }
    try {
      const patch: any = { status: 'confirmed' };
      if (
        booking &&
        booking.businessId === BUSINESS_ID &&
        booking.serviceType === 'stay' &&
        booking.bookingCategory !== 'event' &&
        booking.status !== 'cancelled'
      ) {
        const range = stayRange(booking);
        if (range) {
          const count = booking.roomCount || (booking.roomNumbers ? booking.roomNumbers.length : 1);
          const existingRooms = booking.roomNumbers || (booking.roomNumber ? booking.roomNumber.split(',').map((s: string) => s.trim()) : null);
          const roomNumbers = (existingRooms && existingRooms.length === count)
            ? existingRooms
            : pickFreeRoomNumbers(occupancy, range.start, range.end, count);

          if (roomNumbers && roomNumbers.length > 0) {
            patch.roomNumbers = roomNumbers;
            patch.roomCount = roomNumbers.length;
            patch.roomNumber = roomNumbers.join(', ');
            await writeOccupancies(id, roomNumbers, {
              businessId: BUSINESS_ID,
              start: range.start,
              end: range.end,
              status: 'confirmed',
              touristUid: booking.touristUid || '',
            });
          }
        }
      }
      await updateDoc(doc(db, 'bookings', id), patch);
      if (patch.roomNumber) setSelectedBooking((prev: any) => prev?.id === id ? { ...prev, ...patch } : prev);
      toast.success(patch.roomNumber ? `Confirmed · Room(s) ${patch.roomNumber}` : 'Booking confirmed');
    } catch(err) {
      toast.error('Failed to confirm');
    }
  };

  const buildReceiptVerificationPatch = (booking: any, verifiedAmountInput?: number, noteInput?: string) => {
    const total = getBookingTotal(booking);
    const prevPaid = getBookingAmountPaid(booking);
    const remaining = Math.max(0, total - prevPaid);
    const amountToCredit =
      typeof verifiedAmountInput === 'number' && verifiedAmountInput > 0
        ? Math.round(verifiedAmountInput)
        : remaining;

    const newAmountPaid = prevPaid + amountToCredit;
    const newBalance = Math.max(0, total - newAmountPaid);
    const overpaymentCredit = Math.max(0, newAmountPaid - total);
    const isFullyPaid = newBalance <= 0;
    const isFirstPayment = prevPaid === 0;

    const entryType: PaymentHistoryEntry['type'] = isFullyPaid
      ? (isFirstPayment ? 'full' : 'balance')
      : (isFirstPayment ? 'downpayment' : 'partial');

    const finalNote = (noteInput ?? verificationNote).trim() || null;

    const newEntry: PaymentHistoryEntry = {
      amount: amountToCredit,
      method: 'bank_transfer',
      referenceNumber: booking.receiptReferenceNumber || booking.receiptExtracted?.referenceNumber || null,
      type: entryType,
      percent: total > 0 ? Math.round((amountToCredit / total) * 100) : null,
      receiptImageUrl: booking.receiptImageUrl || null,
      note: finalNote,
      recordedAt: new Date().toISOString(),
      recordedBy: user?.email || 'operator',
    };

    const existingHistory: PaymentHistoryEntry[] = Array.isArray(booking.paymentHistory)
      ? booking.paymentHistory
      : [];

    const patch: any = {
      paymentStatus: isFullyPaid ? 'VERIFIED' : 'PARTIAL',
      amountPaid: newAmountPaid,
      remainingBalance: newBalance,
      overpaymentCredit,
      overpaymentStatus: overpaymentCredit > 0 ? 'pending_refund' : null,
      topUpRequestedAmount: null,
      topUpRequestNote: null,
      receiptVerifiedAmount: amountToCredit,
      receiptVerifiedAt: serverTimestamp(),
      receiptVerifiedBy: user?.email || 'operator',
      paymentHistory: [...existingHistory, newEntry],
    };

    if (isFirstPayment && !isFullyPaid) {
      patch.downpaymentAmount = amountToCredit;
      patch.downpaymentType = 'fixed';
      patch.downpaymentPercent = total > 0 ? Math.round((amountToCredit / total) * 100) : null;
    }

    return { patch, amountToCredit, newBalance, overpaymentCredit, isFullyPaid };
  };

  const handleVerifyReceipt = async (id: string, verifiedAmountInput?: number) => {
    const booking = selectedBooking?.id === id ? selectedBooking : bookings.find(b => b.id === id);
    if (!booking) return;
    try {
      const { patch, amountToCredit, newBalance, overpaymentCredit, isFullyPaid } = buildReceiptVerificationPatch(booking, verifiedAmountInput);
      await updateDoc(doc(db, 'bookings', id), patch);
      setSelectedBooking((prev: any) =>
        prev?.id === id ? { ...prev, ...patch, receiptVerifiedAt: new Date() } : prev
      );
      setVerificationNote('');
      toast.success(
        overpaymentCredit > 0
          ? `Receipt verified (₱${amountToCredit.toLocaleString()}) · Overpayment credit: ₱${overpaymentCredit.toLocaleString()}`
          : isFullyPaid
          ? `Receipt verified (₱${amountToCredit.toLocaleString()} — Paid in full)!`
          : `Downpayment verified (₱${amountToCredit.toLocaleString()}) · Balance: ₱${newBalance.toLocaleString()}`
      );
    } catch (err) {
      toast.error('Failed to verify receipt');
    }
  };

  const handleRequestTopUp = async (id: string, creditedAmount: number, shortfallAmount: number) => {
    const booking = selectedBooking?.id === id ? selectedBooking : bookings.find(b => b.id === id);
    if (!booking || creditedAmount <= 0 || shortfallAmount <= 0) return;
    try {
      const autoNote = verificationNote.trim() || `Credited ₱${creditedAmount.toLocaleString()}; requested ₱${shortfallAmount.toLocaleString()} top-up`;
      const { patch } = buildReceiptVerificationPatch(booking, creditedAmount, autoNote);
      const topUpPatch = {
        ...patch,
        topUpRequestedAmount: shortfallAmount,
        topUpRequestNote: autoNote,
        topUpRequestedAt: serverTimestamp(),
      };
      await updateDoc(doc(db, 'bookings', id), topUpPatch);
      setSelectedBooking((prev: any) =>
        prev?.id === id ? { ...prev, ...topUpPatch, receiptVerifiedAt: new Date() } : prev
      );
      setVerificationNote('');
      toast.success(`Credited ₱${creditedAmount.toLocaleString()} & requested ₱${shortfallAmount.toLocaleString()} top-up from guest`);
    } catch (err) {
      toast.error('Failed to request top-up');
    }
  };

  const handleResolveOverpayment = async (id: string, resolution: 'refunded' | 'applied_credit') => {
    try {
      const patch = {
        overpaymentStatus: resolution,
        updatedAt: serverTimestamp(),
      };
      await updateDoc(doc(db, 'bookings', id), patch);
      setSelectedBooking((prev: any) => prev?.id === id ? { ...prev, ...patch } : prev);
      toast.success(
        resolution === 'refunded'
          ? 'Overpayment marked as refunded to guest'
          : 'Overpayment marked as applied guest credit'
      );
    } catch (err) {
      toast.error('Failed to update overpayment status');
    }
  };

  const handleVerifyAndConfirm = async (id: string, verifiedAmountInput?: number) => {
    const booking = selectedBooking?.id === id ? selectedBooking : bookings.find(b => b.id === id);
    if (!booking) return;
    try {
      const { patch: verifyPatch, amountToCredit, newBalance, overpaymentCredit, isFullyPaid } = buildReceiptVerificationPatch(booking, verifiedAmountInput);
      const patch: any = {
        ...verifyPatch,
        status: booking.status === 'pending' ? 'confirmed' : booking.status,
      };
      if (
        booking &&
        booking.businessId === BUSINESS_ID &&
        booking.serviceType === 'stay' &&
        booking.bookingCategory !== 'event' &&
        booking.status !== 'cancelled'
      ) {
        const range = stayRange(booking);
        if (range) {
          const count = booking.roomCount || (booking.roomNumbers ? booking.roomNumbers.length : 1);
          const existingRooms = booking.roomNumbers || (booking.roomNumber ? booking.roomNumber.split(',').map((s: string) => s.trim()) : null);
          const roomNumbers = (existingRooms && existingRooms.length === count)
            ? existingRooms
            : pickFreeRoomNumbers(occupancy, range.start, range.end, count);

          if (roomNumbers && roomNumbers.length > 0) {
            patch.roomNumbers = roomNumbers;
            patch.roomCount = roomNumbers.length;
            patch.roomNumber = roomNumbers.join(', ');
            await writeOccupancies(id, roomNumbers, {
              businessId: BUSINESS_ID,
              start: range.start,
              end: range.end,
              status: 'confirmed',
              touristUid: booking.touristUid || '',
            });
          }
        }
      }
      await updateDoc(doc(db, 'bookings', id), patch);
      setSelectedBooking((prev: any) => prev?.id === id ? { ...prev, ...patch, receiptVerifiedAt: new Date() } : prev);
      setVerificationNote('');
      toast.success(
        overpaymentCredit > 0
          ? `Verified & Confirmed · Overpayment credit ₱${overpaymentCredit.toLocaleString()} flagged`
          : isFullyPaid
          ? (patch.roomNumber ? `Verified & Confirmed · Room(s) ${patch.roomNumber}` : 'Receipt verified & booking confirmed!')
          : `Downpayment ₱${amountToCredit.toLocaleString()} verified & confirmed · Balance ₱${newBalance.toLocaleString()}`
      );
    } catch (err) {
      toast.error('Failed to verify and confirm booking');
    }
  };

  const handleRejectReceipt = async (id: string, reasonInput?: string) => {
    const finalReason = (reasonInput ?? rejectReason).trim() || 'Receipt could not be verified. Please upload a clearer photo.';
    try {
      await updateDoc(doc(db, 'bookings', id), {
        receiptImageUrl: null,
        receiptUploadedAt: null,
        receiptUploadedBy: null,
        receiptExtracted: null,
        receiptRejectedAt: serverTimestamp(),
        receiptRejectionReason: finalReason,
      });
      setSelectedBooking((prev: any) => prev?.id === id ? {
        ...prev,
        receiptImageUrl: null,
        receiptExtracted: null,
        receiptRejectionReason: finalReason,
      } : prev);
      setShowRejectForm(false);
      setRejectReason('');
      toast.success('Receipt rejected with reason. Customer will see the note in My Bookings.');
    } catch (err) {
      toast.error('Failed to reject receipt');
    }
  };

  const handleScanReceipt = async (booking: any, isManual = false) => {
    if (!booking?.receiptImageUrl) return;
    setScanningReceipt(true);
    try {
      const extracted = await extractReceiptDetails(booking.receiptImageUrl);
      if (extracted && (extracted.referenceNumber || extracted.amount !== null || extracted.bankOrChannel || extracted.dateTime)) {
        const patch: any = { receiptExtracted: extracted };
        if (extracted.referenceNumber && !booking.receiptReferenceNumber) {
          patch.receiptReferenceNumber = extracted.referenceNumber;
        }
        if (extracted.senderName && !booking.receiptSenderName) {
          patch.receiptSenderName = extracted.senderName;
        }
        await updateDoc(doc(db, 'bookings', booking.id), patch);
        setSelectedBooking((prev: any) => prev?.id === booking.id ? { ...prev, ...patch } : prev);
        if (isManual) {
          toast.success(
            extracted.source === 'ai'
              ? 'Receipt scanned via AI'
              : 'Receipt scanned via browser OCR'
          );
        }
      } else if (isManual) {
        toast.warning('Could not read Ref # or amount — image may be blurry. Click image to zoom and verify manually.');
      }
    } catch (err) {
      console.error('Receipt scan failed:', err);
      if (isManual) toast.error('Receipt scan failed. Click the image to zoom and verify manually.');
    } finally {
      setScanningReceipt(false);
    }
  };

  const handleRecordPayment = async (id: string) => {
    const booking = selectedBooking?.id === id ? selectedBooking : bookings.find(b => b.id === id);
    if (!booking) return;

    const total = getBookingTotal(booking);
    const prevPaid = getBookingAmountPaid(booking);
    const remaining = Math.max(0, total - prevPaid);
    if (remaining <= 0) {
      toast.info('This booking is already fully paid');
      return;
    }

    if (payCollectionMode === 'percentage' && (payDownpaymentPercent <= 0 || payDownpaymentPercent > 100)) {
      toast.error('Enter a valid percentage between 1% and 100%');
      return;
    }
    if (payCollectionMode === 'fixed') {
      const entered = Number(payCustomAmount);
      if (!entered || entered <= 0) {
        toast.error('Enter a valid payment amount');
        return;
      }
      if (entered > remaining) {
        toast.error(`Amount cannot exceed remaining balance (₱${remaining.toLocaleString()})`);
        return;
      }
    }

    const amountToCollect = computePaymentAmount(
      payCollectionMode,
      remaining,
      payDownpaymentPercent,
      Number(payCustomAmount) || 0,
    );

    if (amountToCollect <= 0) {
      toast.error('Payment amount must be greater than ₱0');
      return;
    }

    setRecordingPayment(true);
    try {
      const newAmountPaid = prevPaid + amountToCollect;
      const newBalance = Math.max(0, total - newAmountPaid);
      const isFullyPaid = newBalance <= 0;
      const isFirstPayment = prevPaid === 0;

      const entryType: PaymentHistoryEntry['type'] = isFullyPaid
        ? (isFirstPayment ? 'full' : 'balance')
        : (isFirstPayment ? 'downpayment' : 'partial');

      const newEntry: PaymentHistoryEntry = {
        amount: amountToCollect,
        method: walkInPayMethod,
        referenceNumber: walkInPayRef.trim() || null,
        type: entryType,
        percent: payCollectionMode === 'percentage' ? Math.min(100, Math.max(0, payDownpaymentPercent)) : null,
        recordedAt: new Date().toISOString(),
        recordedBy: user?.email || 'operator',
      };

      const existingHistory: PaymentHistoryEntry[] = Array.isArray(booking.paymentHistory)
        ? booking.paymentHistory
        : [];

      const patch: any = {
        paymentStatus: isFullyPaid ? 'PAID' : 'PARTIAL',
        amountPaid: newAmountPaid,
        remainingBalance: newBalance,
        paymentMethod: walkInPayMethod,
        paymentReferenceNumber: walkInPayRef.trim() || null,
        paymentHistory: [...existingHistory, newEntry],
        paidAt: serverTimestamp(),
        paidBy: user?.email || 'operator',
      };

      if (isFirstPayment) {
        patch.downpaymentAmount = amountToCollect;
        patch.downpaymentType = payCollectionMode;
        patch.downpaymentPercent =
          payCollectionMode === 'percentage' ? Math.min(100, Math.max(0, payDownpaymentPercent)) : null;
      }

      await updateDoc(doc(db, 'bookings', id), patch);
      setSelectedBooking((prev: any) => prev?.id === id ? { ...prev, ...patch } : prev);
      setWalkInPayRef('');
      setPayCustomAmount('');
      setPayCollectionMode('full');
      toast.success(
        isFullyPaid
          ? `Full payment recorded: ₱${amountToCollect.toLocaleString()} (${walkInPayMethod.replace('_', ' ')})`
          : `Downpayment recorded: ₱${amountToCollect.toLocaleString()} · Balance: ₱${newBalance.toLocaleString()}`
      );
    } catch (err) {
      toast.error('Failed to record payment');
    } finally {
      setRecordingPayment(false);
    }
  };

  // Auto-scan uploaded receipts once when opened in the Booking Detail modal
  const scannedBookingIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedBooking?.id || !selectedBooking.receiptImageUrl) return;
    if (selectedBooking.receiptExtracted) return;
    if (!hasReceiptScannerConfig()) return;
    if (scannedBookingIdRef.current === selectedBooking.id) return;
    scannedBookingIdRef.current = selectedBooking.id;
    handleScanReceipt(selectedBooking);
  }, [selectedBooking?.id, selectedBooking?.receiptImageUrl]);

  const backfilledRef = useRef(false);
  useEffect(() => {
    if (loading || backfilledRef.current || bookings.length === 0) return;
    backfilledRef.current = true;
    backfillRoomAssignments(bookings).catch(() => {});
  }, [loading, bookings]);



  const handleCheckIn = async (id: string) => {
    try {
      await updateDoc(doc(db, 'bookings', id), {
        status: 'checked_in',
        checkedInAt: serverTimestamp(),
      });
      await setOccupancyStatus(id, 'checked_in');
      setSelectedBooking((prev: any) => prev?.id === id ? { ...prev, status: 'checked_in' } : prev);
      toast.success('Guest marked as Checked In');
    } catch(err) {
      toast.error('Failed to mark as checked in');
    }
  };

  const handleCollectBalanceAndCheckIn = async (id: string) => {
    const booking = selectedBooking?.id === id ? selectedBooking : bookings.find(b => b.id === id);
    if (!booking) return;
    const total = getBookingTotal(booking);
    const prevPaid = getBookingAmountPaid(booking);
    const remaining = Math.max(0, total - prevPaid);
    setRecordingPayment(true);
    try {
      const existingHistory: PaymentHistoryEntry[] = Array.isArray(booking.paymentHistory)
        ? booking.paymentHistory
        : [];
      const newEntry: PaymentHistoryEntry = {
        amount: remaining,
        method: walkInPayMethod,
        referenceNumber: walkInPayRef.trim() || null,
        type: prevPaid > 0 ? 'balance' : 'full',
        percent: total > 0 ? Math.round((remaining / total) * 100) : null,
        recordedAt: new Date().toISOString(),
        recordedBy: user?.email || 'operator',
      };
      const patch: any = {
        status: 'checked_in',
        checkedInAt: serverTimestamp(),
        paymentStatus: 'PAID',
        amountPaid: total,
        remainingBalance: 0,
        paymentMethod: walkInPayMethod,
        paymentReferenceNumber: walkInPayRef.trim() || null,
        paymentHistory: remaining > 0 ? [...existingHistory, newEntry] : existingHistory,
        paidAt: serverTimestamp(),
        paidBy: user?.email || 'operator',
      };
      await updateDoc(doc(db, 'bookings', id), patch);
      await setOccupancyStatus(id, 'checked_in');
      setSelectedBooking((prev: any) => prev?.id === id ? { ...prev, ...patch } : prev);
      setWalkInPayRef('');
      toast.success(`Collected ₱${remaining.toLocaleString()} balance & marked Checked In`);
    } catch (err) {
      toast.error('Failed to collect balance and check in');
    } finally {
      setRecordingPayment(false);
    }
  };

  const handleCheckedOut = async (id: string) => {
    if (!window.confirm('Mark this booking as checked out? The record is kept and the room is freed.')) return;
    try {
      await updateDoc(doc(db, 'bookings', id), {
        status: 'checked_out',
        checkedOutAt: serverTimestamp(),
      });
      await removeOccupancy(id);
      setSelectedBooking((prev: any) => prev?.id === id ? { ...prev, status: 'checked_out' } : prev);
      toast.success('Guest checked out');
    } catch(err) {
      toast.error('Failed to check out');
    }
  };

  const handleExportBookings = () => {
    const headers = ['Booking ID', 'Guest Name', 'Contact', 'Room(s)', 'Check In', 'Check Out', 'Total Amount (PHP)', 'Amount Paid (PHP)', 'Balance (PHP)', 'Payment Status', 'Status', 'Date Booked'];
    const rows = sortedBookings.map(b => [
      b.id,
      b.touristName || 'N/A',
      b.contactNumber || '—',
      b.roomNumber || '—',
      b.date?.split(' - ')[0] || '',
      b.date?.split(' - ')[1] || '',
      getBookingTotal(b),
      getBookingAmountPaid(b),
      getBookingBalance(b),
      b.paymentStatus || 'UNPAID',
      b.status || 'pending',
      b.createdAt?.toDate ? b.createdAt.toDate().toLocaleDateString() : '',
    ]);
    downloadCsv(`dininggasan_bookings_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
    toast.success('Bookings exported to CSV');
  };

  const formatDateTs = (ts: any) => {
    if (!ts?.toDate) return '—';
    return ts.toDate().toLocaleString();
  };

  const handleExtend = async (id: string) => {
    if (extensionDays < 1) {
      toast.error('Enter valid extension days');
      return;
    }
    try {
      const booking = selectedBooking;
      const currentCheckOut = booking.checkOutTimestamp?.toDate?.() || new Date(booking.date?.split(' - ')[1]);
      const currentCheckIn = booking.checkInTimestamp?.toDate?.() || new Date(booking.date?.split(' - ')[0]);
      const newCheckOut = new Date(currentCheckOut);
      newCheckOut.setDate(newCheckOut.getDate() + extensionDays);

      const extStart = dayKey(currentCheckOut);
      const extEnd = dayKey(newCheckOut);
      const bookingRooms = booking.roomNumbers || (booking.roomNumber ? booking.roomNumber.split(',').map((s: string) => s.trim()) : []);

      // Check for room conflicts during extension
      if (bookingRooms.length > 0) {
        const conflict = occupancy.find(o =>
          o.bookingId !== id &&
          o.id !== id &&
          o.status !== 'cancelled' &&
          bookingRooms.includes(o.roomNumber) &&
          overlaps(extStart, extEnd, o.start, o.end)
        );

        if (conflict) {
          toast.error(`Cannot extend: Room ${conflict.roomNumber} is already booked from ${conflict.start} to ${conflict.end}`);
          return;
        }
      }

      const roomPrice = roomTypes[0]?.basePrice || 3800;
      const roomMultiplier = Math.max(1, bookingRooms.length);
      const extensionCharge = roomPrice * extensionDays * roomMultiplier;
      const newTotal = getBookingTotal(booking) + extensionCharge;
      const alreadyPaid = getBookingAmountPaid(booking);
      const newBalance = Math.max(0, newTotal - alreadyPaid);
      
      await updateDoc(doc(db, 'bookings', id), {
        checkOutTimestamp: newCheckOut,
        extensionDays: (booking.extensionDays || 0) + extensionDays,
        extensionCharges: (booking.extensionCharges || 0) + extensionCharge,
        amount: (booking.amount || 0) + extensionCharge,
        totalPrice: newTotal,
        amountPaid: alreadyPaid,
        remainingBalance: newBalance,
        ...(alreadyPaid > 0 && newBalance > 0 ? { paymentStatus: 'PARTIAL' } : {}),
        date: `${dayKey(currentCheckIn)} - ${extEnd}`,
        updatedAt: serverTimestamp()
      });

      // Update occupancy records to reflect extension
      if (bookingRooms.length > 0 && currentCheckIn) {
        await writeOccupancies(id, bookingRooms, {
          businessId: BUSINESS_ID,
          start: dayKey(currentCheckIn),
          end: extEnd,
          status: booking.status || 'confirmed',
          touristUid: booking.touristUid || '',
        });
      }

      toast.success(`Extended by ${extensionDays} day(s). Charge: ₱${extensionCharge.toLocaleString()}`);
      setExtensionDays(1);
      setSelectedBooking(null);
    } catch(err) {
      toast.error('Failed to extend stay');
    }
  };

  const handleAddCharge = async (id: string) => {
    if (!additionalCharge || !chargeDescription) {
      toast.error('Enter charge amount and description');
      return;
    }
    try {
      const charge = parseFloat(additionalCharge);
      if (isNaN(charge) || charge <= 0) {
        toast.error('Invalid charge amount');
        return;
      }
      
      const booking = selectedBooking;
      const charges = booking.additionalCharges || [];
      charges.push({
        amount: charge,
        description: chargeDescription,
        addedAt: new Date().toISOString()
      });

      const totalAdditional = charges.reduce((sum: number, c: any) => sum + c.amount, 0);
      const newTotal = getBookingTotal(booking) + charge;
      const alreadyPaid = getBookingAmountPaid(booking);
      const newBalance = Math.max(0, newTotal - alreadyPaid);
      
      await updateDoc(doc(db, 'bookings', id), {
        additionalCharges: charges,
        totalAdditionalCharges: totalAdditional,
        totalPrice: newTotal,
        amountPaid: alreadyPaid,
        remainingBalance: newBalance,
        ...(alreadyPaid > 0 && newBalance > 0 ? { paymentStatus: 'PARTIAL' } : {}),
        updatedAt: serverTimestamp()
      });
      toast.success(`Charge added: ₱${charge.toLocaleString()}`);
      setAdditionalCharge('');
      setChargeDescription('');
      setSelectedBooking(null);
    } catch(err) {
      toast.error('Failed to add charge');
    }
  };

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'businesses', BUSINESS_ID), (bizDoc) => {
      if (bizDoc.exists()) {
        setBusinessName(bizDoc.data().name || 'Dininggasan');
        setRoomTypes(bizDoc.data().roomTypes || []);
      }
    }, () => {});
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'bookings'), where('businessId', '==', BUSINESS_ID));
    const unsub = onSnapshot(q, (snap) => {
      let data = snap.docs.map(d => ({ id: d.id, ...d.data() } as any));
      data.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      setBookings(data);
      setLoading(false);
      snap.docChanges().forEach(c => {
        if (c.type === 'added') {
          const d = c.doc.data() as any;
          toast.success(`New booking: ${d.serviceName || 'Service'} from ${d.touristName || 'Guest'}`);
        }
      });
    }, (error) => {
      console.error("Booking load error:", error);
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const bookedRooms = bookings.filter(b => b.status === 'confirmed' || b.status === 'checked_in').length;
  const pendingRooms = bookings.filter(b => b.status === 'pending').length;
  const receiptsReadyCount = bookings.filter(b => b.status !== 'cancelled' && hasUnverifiedReceipt(b)).length;
  const withBalanceCount = bookings.filter(b => b.status !== 'cancelled' && b.paymentStatus === 'PARTIAL' && getBookingBalance(b) > 0).length;
  const totalRevenue = bookings
    .filter(b => b.paymentStatus === 'PAID' || b.paymentStatus === 'VERIFIED' || b.paymentStatus === 'PARTIAL')
    .reduce((s, b) => s + getBookingAmountPaid(b), 0);
  const occupiedRooms = rooms.filter(r => getRoomStatus(r.id, selectedDate).status !== 'available').length;
  const occupancyPct = Math.round((occupiedRooms / TOTAL_ROOMS) * 100);

  const filteredBookings = bookings.filter(b => {
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch = !q ||
                          b.touristName?.toLowerCase().includes(q) ||
                          b.roomNumber?.toLowerCase().includes(q) ||
                          b.contactNumber?.toLowerCase().includes(q) ||
                          b.touristEmail?.toLowerCase().includes(q);
    const matchesStatus = filterStatus === 'all' || b.status === filterStatus;
    const isEvent = b.bookingCategory === 'event';
    const matchesCategory = filterCategory === 'all' ||
                            (filterCategory === 'event' && isEvent) ||
                            (filterCategory === 'room' && !isEvent);
    const matchesReceipts = !filterReceiptsOnly || (b.status !== 'cancelled' && hasUnverifiedReceipt(b));
    const matchesBalance = !filterBalanceOnly || (b.status !== 'cancelled' && b.paymentStatus === 'PARTIAL' && getBookingBalance(b) > 0);
    return matchesSearch && matchesStatus && matchesCategory && matchesReceipts && matchesBalance;
  });

  const statusCounts = {
    all: bookings.length,
    pending: bookings.filter(b => b.status === 'pending').length,
    confirmed: bookings.filter(b => b.status === 'confirmed').length,
    checked_in: bookings.filter(b => b.status === 'checked_in').length,
    checked_out: bookings.filter(b => b.status === 'checked_out').length,
    cancelled: bookings.filter(b => b.status === 'cancelled').length,
  };

  const shiftSelectedDate = (delta: number) => {
    const d = new Date(`${selectedDate}T12:00:00`);
    d.setDate(d.getDate() + delta);
    setSelectedDate(dayKey(d));
  };

  const handleGlobalSearchChange = (val: string) => {
    setSearchTerm(val);
    setCurrentPage(1);
    if (val.trim() && activeSection !== 'bookings') {
      setActiveSection('bookings');
    }
  };

  const clearAllFilters = () => {
    setSearchTerm('');
    setFilterStatus('all');
    setFilterCategory('all');
    setFilterReceiptsOnly(false);
    setFilterBalanceOnly(false);
    setCurrentPage(1);
  };

  const hasActiveFilters = !!searchTerm.trim() || filterStatus !== 'all' || filterCategory !== 'all' || filterReceiptsOnly || filterBalanceOnly;

  const sortedBookings = [...filteredBookings].sort((a, b) => {
    if (sortBy === 'date') return new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime();
    if (sortBy === 'guest') return (a.touristName || '').localeCompare(b.touristName || '');
    if (sortBy === 'room') return (a.roomNumber || '').localeCompare(b.roomNumber || '');
    return 0;
  });

  const totalPages = Math.max(1, Math.ceil(sortedBookings.length / pageSize));
  const paginatedBookings = sortedBookings.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const getStatusColor = (status: string) => {
    switch(status) {
      case 'pending': return 'bg-yellow-100 text-yellow-700';
      case 'confirmed': return 'bg-blue-100 text-blue-700';
      case 'checked_in': return 'bg-green-100 text-green-700';
      case 'checked_out': return 'bg-purple-100 text-purple-700';
      case 'cancelled': return 'bg-red-100 text-red-700';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  const isAdmin = !!user && (
    (!!user.email && ADMIN_EMAILS.includes(user.email.toLowerCase())) ||
    profile?.role === 'LGU' ||
    (profile?.role === 'BUSINESS' && profile?.businessId === BUSINESS_ID)
  );

  if (authLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-slate-700" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-gray-200 p-10 max-w-md w-full text-center">
          <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-slate-700 to-slate-900 flex items-center justify-center mx-auto mb-4">
            <UilBuilding className="text-white" size="24" />
          </div>
          <h1 className="text-xl font-bold text-gray-900 mb-2">Admin sign-in required</h1>
          <p className="text-sm text-gray-500 mb-6">Sign in with an authorized account to manage Dininggasan.</p>
          <button
            onClick={login}
            className="px-6 py-3 bg-slate-700 text-white rounded-lg text-sm font-medium hover:bg-slate-800"
          >
            Sign in with Google
          </button>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-gray-200 p-10 max-w-md w-full text-center">
          <h1 className="text-xl font-bold text-gray-900 mb-2">No access</h1>
          <p className="text-sm text-gray-500 mb-6">
            This account is not authorized for the Dininggasan admin panel.
          </p>
          <button onClick={logout} className="px-6 py-3 bg-slate-700 text-white rounded-lg text-sm font-medium hover:bg-slate-800">
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const renderSection = () => {
    switch (activeSection) {
      case 'analytics': return <AnalyticsSection bookings={bookings} />;
      case 'rooms': return (
        <RoomsSection
          bookings={bookings}
          getRoomStatus={getRoomStatus}
          selectedDate={selectedDate}
          setSelectedDate={setSelectedDate}
          onSelectBooking={openBookingDetail}
          onQuickBookRoom={(roomNumber, date) => {
            setSelectedDate(date);
            setPreselectedCategory('room');
            setPreselectedRoom(roomNumber);
            setShowAddBookingModal(true);
          }}
          onQuickBookEvent={(date) => {
            setSelectedDate(date);
            setPreselectedRoom(null);
            setPreselectedCategory('event');
            setShowAddBookingModal(true);
          }}
        />
      );
      case 'expenses': return <ExpensesSection />;
      case 'rates': return <RatesSection />;
      case 'reviews': return <div className="bg-white rounded-xl border border-gray-200 p-6"><ReviewsModule businessId={BUSINESS_ID} /></div>;
      case 'admins': return <AdminsSection />;
      case 'help': return <HelpDocsSection />;
      case 'settings': return <SettingsSection />;
      default: return null;
    }
  };

  const openBookingDetail = (booking: any) => {
    setSelectedBooking(booking);
    setShowAdjustments(false);
    setShowRejectForm(false);
    setRejectReason('');
    setWalkInPayMethod('cash');
    setWalkInPayRef('');
    setExtensionDays(1);
    setAdditionalCharge('');
    setChargeDescription('');
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (zoomedReceiptUrl) setZoomedReceiptUrl(null);
      else if (selectedBooking) setSelectedBooking(null);
      else if (mobileSidebarOpen) setMobileSidebarOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomedReceiptUrl, selectedBooking, mobileSidebarOpen]);

  const renderSidebarNav = (idPrefix: string, onSelect?: () => void) => (
    <nav className="p-4 space-y-6">
      {sidebarGroups.map((group) => (
        <div key={group.title}>
          <p className="px-3 mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-gray-400">
            {group.title}
          </p>
          <div className="space-y-1">
            {group.items.map((item) => {
              const isActive = activeSection === item.section;
              const showBadge = item.section === 'bookings' && pendingRooms > 0;
              return (
                <button
                  key={item.section}
                  onClick={() => { setActiveSection(item.section); onSelect?.(); }}
                  className={`relative w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl font-medium text-sm apple-press cursor-pointer ${
                    isActive
                      ? 'text-white'
                      : 'text-gray-600 hover:bg-gray-100/90 hover:text-gray-900'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId={`${idPrefix}-sidebar-pill`}
                      transition={SPRING_TAB}
                      className="absolute inset-0 rounded-xl bg-slate-900 shadow-sm"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-3 min-w-0">
                    <item.icon size="17" className={isActive ? 'text-amber-300' : 'text-gray-400'} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {showBadge && (
                    <span className={`relative z-10 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      receiptsReadyCount > 0
                        ? 'bg-emerald-500 text-white'
                        : isActive ? 'bg-amber-400 text-slate-900' : 'bg-amber-100 text-amber-800'
                    }`}>
                      {pendingRooms}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Top Header */}
      <header className="apple-glass-admin border-b border-gray-200/80 sticky top-0 z-40">
        <div className="px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setMobileSidebarOpen(true)}
              className="lg:hidden p-2 -ml-1 rounded-lg text-gray-600 hover:bg-gray-100 transition-colors"
              aria-label="Open navigation"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#8b7355] to-slate-800 flex items-center justify-center shrink-0 shadow-xs">
              <UilBuilding className="text-white" size="18" />
            </div>
            <div>
              <h1 className="text-base font-bold text-gray-900 leading-tight">{businessName}</h1>
              <p className="text-[11px] text-gray-500">Front Desk Console</p>
            </div>
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/"
              className="px-3 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors flex items-center gap-1.5"
            >
              <UilArrowUpRight size="14" />
              <span className="hidden sm:inline">View Guest Site</span>
              <span className="sm:hidden">Site</span>
            </Link>
            <button
              onClick={logout}
              className="p-2 hover:bg-gray-100 rounded-xl transition-colors text-gray-500 hover:text-gray-900"
              title="Log out"
              aria-label="Log out"
            >
              <UilSignOutAlt size="18" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Sidebar Drawer */}
      <AnimatePresence>
        {mobileSidebarOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
              className="fixed inset-0 bg-black/45 backdrop-blur-xs"
              onClick={() => setMobileSidebarOpen(false)}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.34, ease: IOS_SHEET_EASE }}
              className="relative w-72 max-w-[85vw] bg-white/95 backdrop-blur-2xl h-full shadow-2xl overflow-y-auto z-10"
            >
              <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
                <span className="font-bold text-gray-900 text-sm">{businessName} Menu</span>
                <button onClick={() => setMobileSidebarOpen(false)} className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg apple-press">
                  <UilTimes size="18" />
                </button>
              </div>
              {renderSidebarNav('mobile', () => setMobileSidebarOpen(false))}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="flex">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block w-64 bg-white border-r border-gray-200 min-h-[calc(100vh-61px)] sticky top-[61px] self-start shrink-0">
          {renderSidebarNav('desktop')}
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0 p-4 sm:p-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeSection}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={SECTION_TRANSITION}
            >
          {activeSection === 'bookings' ? (
            <div className="space-y-5 max-w-[1440px] mx-auto">
              {/* Top Section Header with Search Bar & Primary Action */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-gray-900 leading-tight">Bookings & Front Desk</h2>
                  <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
                    Verify receipts, manage check-ins, and track rooms & Function Room schedules
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <div className="relative flex-1 sm:w-80 lg:w-96">
                    <UilSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size="16" />
                    <input
                      type="text"
                      placeholder="Search guest, room #, phone, or email..."
                      value={searchTerm}
                      onChange={(e) => handleGlobalSearchChange(e.target.value)}
                      className="w-full pl-10 pr-9 py-2.5 border border-gray-200 rounded-xl bg-white text-sm text-gray-900 placeholder:text-gray-400 shadow-xs focus:outline-none focus:ring-2 focus:ring-slate-500/30 focus:border-slate-400 transition-all"
                    />
                    {searchTerm && (
                      <button
                        type="button"
                        onClick={() => { setSearchTerm(''); setCurrentPage(1); }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-700 rounded-md hover:bg-gray-100 transition-colors"
                        aria-label="Clear search"
                      >
                        <UilTimes size="14" />
                      </button>
                    )}
                  </div>

                  <motion.button
                    whileHover={{ y: -1 }}
                    whileTap={TAP_SCALE}
                    transition={SPRING_SNAPPY}
                    onClick={() => { setPreselectedRoom(null); setPreselectedCategory(null); setShowAddBookingModal(true); }}
                    className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-semibold text-sm transition-colors flex items-center justify-center gap-1.5 shadow-sm shrink-0 cursor-pointer"
                  >
                    <UilPlus size="16" />
                    <span>Add Walk-In</span>
                  </motion.button>
                </div>
              </div>

              {/* Row 1: Compact 4-Card KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <motion.button
                  whileHover={{ y: -2 }}
                  whileTap={TAP_SCALE}
                  transition={SPRING_SNAPPY}
                  onClick={() => {
                    if (filterReceiptsOnly) {
                      setFilterReceiptsOnly(false);
                    } else {
                      setFilterStatus('pending');
                      setFilterReceiptsOnly(true);
                    }
                    setCurrentPage(1);
                  }}
                  className={`text-left rounded-2xl border p-4 transition-colors cursor-pointer ${
                    filterReceiptsOnly
                      ? 'bg-emerald-50 border-emerald-400 ring-2 ring-emerald-500/20 shadow-sm'
                      : receiptsReadyCount > 0
                      ? 'bg-emerald-50/60 border-emerald-200 hover:border-emerald-300 hover:shadow-md hover:shadow-emerald-900/5'
                      : 'bg-white border-gray-200 hover:border-gray-300 hover:shadow-md hover:shadow-black/5'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-semibold text-gray-600">Receipts to Verify</span>
                    <span className={`w-2 h-2 rounded-full ${receiptsReadyCount > 0 ? 'bg-emerald-500 animate-pulse' : 'bg-gray-300'}`} />
                  </div>
                  <p className={`text-2xl font-extrabold leading-none tabular-price ${receiptsReadyCount > 0 ? 'text-emerald-700' : 'text-gray-900'}`}>
                    {receiptsReadyCount}
                  </p>
                  <p className="text-[11px] text-gray-500 mt-1.5">
                    {filterReceiptsOnly ? 'Showing receipts · click to reset' : receiptsReadyCount > 0 ? 'Click to review now' : 'All caught up'}
                  </p>
                </motion.button>

                <motion.button
                  whileHover={{ y: -2 }}
                  whileTap={TAP_SCALE}
                  transition={SPRING_SNAPPY}
                  onClick={() => {
                    setFilterReceiptsOnly(false);
                    setFilterStatus(filterStatus === 'pending' ? 'all' : 'pending');
                    setCurrentPage(1);
                  }}
                  className={`text-left rounded-2xl border p-4 transition-colors cursor-pointer ${
                    filterStatus === 'pending' && !filterReceiptsOnly
                      ? 'bg-amber-50/70 border-amber-400 ring-2 ring-amber-400/20 shadow-sm'
                      : 'bg-white border-gray-200 hover:border-amber-300 hover:shadow-md hover:shadow-black/5'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-semibold text-gray-600">Pending Review</span>
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                  </div>
                  <p className="text-2xl font-extrabold text-amber-600 leading-none tabular-price">{pendingRooms}</p>
                  <p className="text-[11px] text-gray-500 mt-1.5">Awaiting confirmation</p>
                </motion.button>

                <motion.button
                  whileHover={{ y: -2 }}
                  whileTap={TAP_SCALE}
                  transition={SPRING_SNAPPY}
                  onClick={() => {
                    setFilterReceiptsOnly(false);
                    setFilterStatus(filterStatus === 'confirmed' ? 'all' : 'confirmed');
                    setCurrentPage(1);
                  }}
                  className={`text-left rounded-2xl border p-4 transition-colors cursor-pointer ${
                    filterStatus === 'confirmed'
                      ? 'bg-slate-50 border-slate-400 ring-2 ring-slate-400/20 shadow-sm'
                      : 'bg-white border-gray-200 hover:border-slate-300 hover:shadow-md hover:shadow-black/5'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-semibold text-gray-600">Active & Confirmed</span>
                    <span className="w-2 h-2 rounded-full bg-blue-500" />
                  </div>
                  <p className="text-2xl font-extrabold text-slate-900 leading-none tabular-price">{bookedRooms}</p>
                  <p className="text-[11px] text-gray-500 mt-1.5">Confirmed & checked-in</p>
                </motion.button>

                <div className="bg-white rounded-2xl border border-gray-200 p-4">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-semibold text-gray-600">Paid Revenue</span>
                    <UilCreditCard size="14" className="text-[#8b7355]" />
                  </div>
                  <p className="text-2xl font-extrabold text-[#8b7355] leading-none">
                    ₱{totalRevenue >= 1000 ? `${(totalRevenue / 1000).toFixed(1)}k` : totalRevenue.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-gray-500 mt-1.5">Verified & paid bookings</p>
                </div>
              </div>

              {/* Row 2: Compact Full-Width Room Availability Strip */}
              <div className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                      <UilBedDouble size="16" className="text-slate-700" />
                      Room Board
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                      {occupiedRooms}/{TOTAL_ROOMS} occupied · {occupancyPct}%
                    </span>
                    <div className="hidden sm:flex items-center gap-3 text-[11px] text-gray-500 ml-1">
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gray-300 inline-block" /> Free</span>
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-600 inline-block" /> Booked</span>
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500 inline-block" /> Pending</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      onClick={() => shiftSelectedDate(-1)}
                      className="p-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-600"
                      title="Previous day"
                    >
                      <UilAngleLeftB size="14" />
                    </button>
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs font-semibold text-gray-700 focus:outline-none focus:ring-2 focus:ring-slate-500"
                    />
                    <button
                      onClick={() => shiftSelectedDate(1)}
                      className="p-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-600"
                      title="Next day"
                    >
                      <UilAngleRightB size="14" />
                    </button>
                    <button
                      onClick={() => setSelectedDate(dayKey(new Date()))}
                      className="px-2.5 py-1.5 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
                    >
                      Today
                    </button>
                    <button
                      onClick={() => setActiveSection('rooms')}
                      className="ml-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                    >
                      Full Calendar →
                    </button>
                  </div>
                </div>

                <div className="w-full bg-gray-100 rounded-full h-1.5 mb-3 overflow-hidden">
                  <motion.div
                    className="bg-emerald-500 h-1.5 rounded-full"
                    initial={false}
                    animate={{ width: `${occupancyPct}%` }}
                    transition={{ duration: 0.45, ease: APPLE_EASE }}
                  />
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-2">
                  {rooms.map((room) => {
                    const roomStatus = getRoomStatus(room.id, selectedDate);
                    const guestFirst = roomStatus.booking?.touristName?.split(' ')[0];
                    const tileStyle =
                      roomStatus.status === 'booked'
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700 border-emerald-600 shadow-xs'
                        : roomStatus.status === 'pending'
                        ? 'bg-amber-500 text-white hover:bg-amber-600 border-amber-500 shadow-xs'
                        : 'bg-gray-50 text-gray-800 hover:bg-white hover:border-slate-700 hover:shadow-sm border-gray-200';
                    return (
                      <motion.button
                        key={room.id}
                        whileHover={{ y: -2, scale: 1.04 }}
                        whileTap={TAP_TILE}
                        transition={SPRING_SNAPPY}
                        onClick={() => {
                          if (roomStatus.booking) {
                            openBookingDetail(roomStatus.booking);
                          } else {
                            setPreselectedCategory('room');
                            setPreselectedRoom(room.number);
                            setShowAddBookingModal(true);
                          }
                        }}
                        className={`py-2 px-1.5 rounded-xl border font-bold text-xs transition-colors cursor-pointer flex flex-col items-center justify-center ${tileStyle}`}
                        title={
                          roomStatus.booking
                            ? `Room ${room.number} · ${roomStatus.booking.touristName} (${roomStatus.status}) — Click to manage`
                            : `Room ${room.number} · Free on ${selectedDate} — Click to book walk-in`
                        }
                      >
                        <span className="leading-tight">{room.number}</span>
                        <span className="text-[9px] font-semibold opacity-85 truncate max-w-full mt-0.5">
                          {guestFirst || 'Free'}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              {/* Row 3: Unified Bookings Queue */}
              <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                {/* Status Tabs + Secondary Controls */}
                <div className="px-4 sm:px-5 pt-3.5 pb-3 border-b border-gray-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  {/* Status Tabs with Live Counts */}
                  <div className="flex items-center gap-1 overflow-x-auto pb-1 lg:pb-0 -mx-1 px-1">
                    {([
                      { id: 'all', label: 'All', count: statusCounts.all },
                      { id: 'pending', label: 'Pending', count: statusCounts.pending },
                      { id: 'confirmed', label: 'Confirmed', count: statusCounts.confirmed },
                      { id: 'checked_in', label: 'Checked In', count: statusCounts.checked_in },
                      { id: 'checked_out', label: 'Checked Out', count: statusCounts.checked_out },
                      { id: 'cancelled', label: 'Cancelled', count: statusCounts.cancelled },
                    ] as const).map(tab => {
                      const active = filterStatus === tab.id && !filterReceiptsOnly && !filterBalanceOnly;
                      return (
                        <button
                          key={tab.id}
                          onClick={() => {
                            setFilterStatus(tab.id);
                            setFilterReceiptsOnly(false);
                            setFilterBalanceOnly(false);
                            setCurrentPage(1);
                          }}
                          className={`relative px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap apple-press cursor-pointer flex items-center gap-1.5 ${
                            active
                              ? 'text-white'
                              : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="admin-status-tab"
                              transition={SPRING_TAB}
                              className="absolute inset-0 rounded-lg bg-slate-900 shadow-xs"
                            />
                          )}
                          <span className="relative z-10">{tab.label}</span>
                          <span className={`relative z-10 px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                            active ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-500'
                          }`}>
                            {tab.count}
                          </span>
                        </button>
                      );
                    })}
                    {withBalanceCount > 0 && (
                      <button
                        onClick={() => {
                          setFilterBalanceOnly(v => !v);
                          setFilterReceiptsOnly(false);
                          setCurrentPage(1);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                          filterBalanceOnly
                            ? 'bg-amber-600 text-white shadow-xs'
                            : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
                        }`}
                      >
                        <span>Has Balance</span>
                        <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                          filterBalanceOnly ? 'bg-white/20 text-white' : 'bg-amber-200/80 text-amber-900'
                        }`}>
                          {withBalanceCount}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Category, Sort, Export */}
                  <div className="flex items-center flex-wrap gap-2">
                    <div className="inline-flex bg-gray-100 p-0.5 rounded-lg border border-gray-200 text-xs">
                      {([
                        { id: 'all', label: 'All' },
                        { id: 'room', label: 'Rooms' },
                        { id: 'event', label: 'Venue' },
                      ] as const).map(cat => {
                        const isCatActive = filterCategory === cat.id;
                        return (
                          <button
                            key={cat.id}
                            onClick={() => { setFilterCategory(cat.id); setCurrentPage(1); }}
                            className={`relative px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                              isCatActive ? 'text-gray-900' : 'text-gray-600 hover:text-gray-900'
                            }`}
                          >
                            {isCatActive && (
                              <motion.span
                                layoutId="admin-category-segment"
                                transition={SPRING_TAB}
                                className="absolute inset-0 rounded-md bg-white shadow-xs"
                              />
                            )}
                            <span className="relative z-10">{cat.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <select
                      value={sortBy}
                      onChange={(e) => { setSortBy(e.target.value); setCurrentPage(1); }}
                      className="px-2.5 py-1.5 border border-gray-200 rounded-lg bg-white text-xs font-semibold text-gray-700 focus:outline-none focus:ring-2 focus:ring-slate-500"
                    >
                      <option value="date">Sort: Date</option>
                      <option value="guest">Sort: Guest</option>
                      <option value="room">Sort: Room</option>
                    </select>

                    <button
                      onClick={handleExportBookings}
                      className="px-3 py-1.5 bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 rounded-lg font-semibold text-xs transition-colors flex items-center gap-1.5"
                      title="Export current bookings to CSV"
                    >
                      <UilFileAlt size="14" />
                      Export CSV
                    </button>
                  </div>
                </div>

                {/* Active Filter Indicator Bar */}
                {hasActiveFilters && (
                  <div className="px-4 sm:px-5 py-2 bg-slate-50 border-b border-gray-200 flex items-center justify-between gap-2 flex-wrap text-xs">
                    <div className="flex items-center gap-2 flex-wrap text-gray-600">
                      <span className="font-semibold text-gray-800">{sortedBookings.length} result{sortedBookings.length === 1 ? '' : 's'}</span>
                      {searchTerm.trim() && (
                        <span className="px-2 py-0.5 rounded-full bg-white border border-gray-200 font-medium">
                          Search: &ldquo;{searchTerm.trim()}&rdquo;
                        </span>
                      )}
                      {filterReceiptsOnly && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                          Receipts Ready to Verify
                        </span>
                      )}
                      {filterCategory !== 'all' && (
                        <span className="px-2 py-0.5 rounded-full bg-white border border-gray-200 font-medium capitalize">
                          {filterCategory === 'event' ? 'Function Room' : 'Rooms Only'}
                        </span>
                      )}
                    </div>
                    <button
                      onClick={clearAllFilters}
                      className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline"
                    >
                      Clear all filters
                    </button>
                  </div>
                )}

                {/* Streamlined Bookings Table */}
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-gray-50/80 border-b border-gray-200">
                      <tr>
                        <th className="px-5 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-gray-500">Guest</th>
                        <th className="px-5 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-gray-500">Room / Venue</th>
                        <th className="px-5 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-gray-500">Schedule</th>
                        <th className="px-5 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-gray-500">Amount</th>
                        <th className="px-5 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-gray-500">Payment</th>
                        <th className="px-5 py-3 text-left text-[11px] font-bold uppercase tracking-wider text-gray-500">Status</th>
                        <th className="px-5 py-3 text-right text-[11px] font-bold uppercase tracking-wider text-gray-500">Next Step</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {loading ? (
                        <tr>
                          <td colSpan={7} className="px-6 py-12 text-center text-sm text-gray-500">Loading bookings...</td>
                        </tr>
                      ) : sortedBookings.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-6 py-14 text-center">
                            <p className="text-sm font-semibold text-gray-700">No bookings match your current view</p>
                            <p className="text-xs text-gray-500 mt-1">Try adjusting your search or clearing filters.</p>
                            {hasActiveFilters && (
                              <button
                                onClick={clearAllFilters}
                                className="mt-3 px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                              >
                                Reset Filters
                              </button>
                            )}
                          </td>
                        </tr>
                      ) : (
                        paginatedBookings.map((booking) => {
                          const isEvent = booking.bookingCategory === 'event';
                          const hasReceiptToVerify = booking.status !== 'cancelled' && hasUnverifiedReceipt(booking);
                          const initials = (booking.touristName || 'G')
                            .split(' ')
                            .slice(0, 2)
                            .map((w: string) => w[0])
                            .join('')
                            .toUpperCase();

                          const nextActionLabel = hasReceiptToVerify
                            ? 'Verify Receipt'
                            : booking.status === 'pending' && (
                                booking.paymentStatus === 'VERIFIED' ||
                                booking.paymentStatus === 'PAID' ||
                                booking.paymentStatus === 'PARTIAL' ||
                                booking.bookingSource === 'walk-in'
                              )
                            ? 'Confirm'
                            : booking.status === 'confirmed'
                            ? 'Check In'
                            : booking.status === 'checked_in'
                            ? 'Check Out'
                            : 'Manage';

                          const nextActionClass = hasReceiptToVerify
                            ? 'bg-emerald-600 text-white group-hover:bg-emerald-700'
                            : booking.status === 'confirmed'
                            ? 'bg-slate-900 text-white group-hover:bg-slate-800'
                            : 'bg-gray-100 text-gray-700 group-hover:bg-slate-900 group-hover:text-white';

                          return (
                            <tr
                              key={booking.id}
                              onClick={() => openBookingDetail(booking)}
                              className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                            >
                              <td className="px-5 py-3.5">
                                <div className="flex items-center gap-3">
                                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                                    isEvent ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'
                                  }`}>
                                    {initials}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-sm font-semibold text-gray-900 truncate max-w-[180px]">{booking.touristName || 'N/A'}</p>
                                    <p className="text-xs text-gray-500 truncate max-w-[180px]">
                                      {booking.contactNumber || booking.touristEmail || 'No contact'}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-5 py-3.5">
                                {isEvent ? (
                                  <div>
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                      Function Room
                                    </span>
                                    <p className="text-[11px] text-gray-500 mt-0.5 capitalize">
                                      {booking.eventType || 'Event'} · {booking.expectedPax || booking.adults || '—'} pax
                                    </p>
                                  </div>
                                ) : (
                                  <div>
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold bg-slate-100 text-slate-800">
                                      {booking.roomNumber ? `Room ${booking.roomNumber}` : 'Unassigned'}
                                    </span>
                                    <p className="text-[11px] text-gray-500 mt-0.5">
                                      {booking.adults || 1} guest{(booking.adults || 1) > 1 ? 's' : ''}
                                      {booking.bookingSource === 'walk-in' ? ' · Walk-in' : ''}
                                    </p>
                                  </div>
                                )}
                              </td>
                              <td className="px-5 py-3.5">
                                {isEvent ? (
                                  <div>
                                    <p className="text-xs font-semibold text-gray-800">{booking.date?.split(' (')[0] || booking.date || 'N/A'}</p>
                                    <p className="text-[11px] text-gray-500 capitalize">
                                      {booking.timeSlot ? `${booking.timeSlot} (${booking.durationHours || 0}h)` : booking.date}
                                    </p>
                                  </div>
                                ) : (
                                  <div>
                                    <p className="text-xs font-semibold text-gray-800">{booking.date?.split(' - ')[0] || 'N/A'}</p>
                                    <p className="text-[11px] text-gray-500">to {booking.date?.split(' - ')[1] || 'N/A'}</p>
                                  </div>
                                )}
                              </td>
                              <td className="px-5 py-3.5 text-sm font-bold text-gray-900 tabular-nums">
                                <p>₱{getBookingTotal(booking).toLocaleString()}</p>
                                {booking.paymentStatus === 'PARTIAL' && (
                                  <p className="text-[10px] font-semibold text-amber-700 mt-0.5">
                                    Paid ₱{getBookingAmountPaid(booking).toLocaleString()} · Bal ₱{getBookingBalance(booking).toLocaleString()}
                                  </p>
                                )}
                              </td>
                              <td className="px-5 py-3.5">
                                {hasReceiptToVerify ? (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    Receipt Ready
                                  </span>
                                ) : (
                                  <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                    booking.paymentStatus === 'VERIFIED' ? 'bg-emerald-50 text-emerald-700'
                                    : booking.paymentStatus === 'PAID' ? 'bg-green-50 text-green-700'
                                    : booking.paymentStatus === 'PARTIAL' ? 'bg-amber-100 text-amber-800'
                                    : booking.paymentStatus === 'REFUNDED' ? 'bg-gray-100 text-gray-600'
                                    : 'bg-gray-100 text-gray-600'
                                  }`}>
                                    {booking.paymentStatus === 'PARTIAL' ? 'DOWNPAYMENT' : (booking.paymentStatus || 'UNPAID')}
                                  </span>
                                )}
                              </td>
                              <td className="px-5 py-3.5">
                                <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold capitalize ${getStatusColor(booking.status)}`}>
                                  {(booking.status || 'pending').replace('_', ' ')}
                                </span>
                              </td>
                              <td className="px-5 py-3.5 text-right">
                                <span className={`inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${nextActionClass}`}>
                                  {nextActionLabel} →
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {sortedBookings.length > 0 && (
                  <div className="px-5 py-3 border-t border-gray-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-gray-600 bg-gray-50/70">
                    <div>
                      Showing <span className="font-bold text-gray-900">{(currentPage - 1) * pageSize + 1}</span> to{' '}
                      <span className="font-bold text-gray-900">{Math.min(currentPage * pageSize, sortedBookings.length)}</span> of{' '}
                      <span className="font-bold text-gray-900">{sortedBookings.length}</span> bookings
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                        disabled={currentPage === 1}
                        className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white font-semibold hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        Previous
                      </button>
                      <span className="px-2 font-semibold text-gray-700">
                        {currentPage} / {totalPages}
                      </span>
                      <button
                        onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                        disabled={currentPage >= totalPages}
                        className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white font-semibold hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            renderSection()
          )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Action-First Booking Detail Modal */}
      <AnimatePresence>
        {selectedBooking && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-md"
            onClick={() => setSelectedBooking(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={MODAL_TRANSITION}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl shadow-2xl border border-gray-200/80 max-w-xl w-full max-h-[90vh] overflow-y-auto"
            >
            {/* Context-Rich Sticky Header */}
            <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-start justify-between gap-3 z-10">
              <div className="min-w-0">
                <div className="flex items-center flex-wrap gap-2">
                  <h3 className="font-bold text-gray-900 text-base truncate">{selectedBooking.touristName || 'Guest'}</h3>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold capitalize ${getStatusColor(selectedBooking.status)}`}>
                    {(selectedBooking.status || 'pending').replace('_', ' ')}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    selectedBooking.paymentStatus === 'VERIFIED' ? 'bg-emerald-100 text-emerald-700'
                    : selectedBooking.paymentStatus === 'PAID' ? 'bg-green-100 text-green-700'
                    : selectedBooking.paymentStatus === 'PARTIAL' ? 'bg-amber-100 text-amber-800'
                    : 'bg-gray-100 text-gray-600'
                  }`}>
                    {selectedBooking.paymentStatus === 'PARTIAL' ? 'DOWNPAYMENT' : (selectedBooking.paymentStatus || 'UNPAID')}
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  {selectedBooking.bookingCategory === 'event'
                    ? `Function Room · ${selectedBooking.date || ''}`
                    : `${selectedBooking.roomNumber ? `Room ${selectedBooking.roomNumber}` : 'Unassigned'} · ${selectedBooking.date || ''}`}
                </p>
              </div>
              <button onClick={() => setSelectedBooking(null)} className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors shrink-0">
                <UilTimes size="18" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* 1. PRIMARY NEXT ACTION (Always surfaced first) */}
              {selectedBooking.status !== 'cancelled' && hasUnverifiedReceipt(selectedBooking) && (() => {
                const extracted = selectedBooking.receiptExtracted;
                const expectedTotal = getBookingTotal(selectedBooking);
                const alreadyPaid = getBookingAmountPaid(selectedBooking);
                const remaining = getBookingBalance(selectedBooking);
                const expectedDp =
                  selectedBooking.paymentOption === 'downpayment' && selectedBooking.expectedDownpayment > 0 && alreadyPaid === 0
                    ? Math.min(remaining, Math.round(selectedBooking.expectedDownpayment))
                    : null;
                const expectedTarget =
                  selectedBooking.topUpRequestedAmount > 0
                    ? Math.min(remaining, Math.round(selectedBooking.topUpRequestedAmount))
                    : expectedDp || remaining;
                const refNum = selectedBooking.receiptReferenceNumber || extracted?.referenceNumber || '';
                const sender = selectedBooking.receiptSenderName || extracted?.senderName || '';
                const extractedAmt = typeof extracted?.amount === 'number' ? extracted.amount : null;
                const duplicateRefMatch = findDuplicateReceiptReference(bookings, selectedBooking.id, refNum);
                const mismatch = classifyReceiptMismatch(extractedAmt, expectedTarget, remaining, alreadyPaid);

                const verifiedAmtNum = Math.round(Number(verifiedReceiptAmountInput) || 0);
                const verifiedAmtValid = verifiedAmtNum > 0;
                const balanceAfterVerify = Math.max(0, remaining - (verifiedAmtValid ? verifiedAmtNum : 0));
                const overpaymentAfterVerify = Math.max(0, (verifiedAmtValid ? verifiedAmtNum : 0) - remaining);
                const shortfallFromTarget = verifiedAmtValid && verifiedAmtNum < expectedTarget
                  ? expectedTarget - verifiedAmtNum
                  : 0;

                return (
                  <div className="border-2 border-emerald-200 bg-emerald-50/70 rounded-xl p-4 space-y-3.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <p className="text-sm font-bold text-emerald-950">
                          {selectedBooking.topUpRequestedAmount > 0
                            ? 'Top-Up Receipt Ready'
                            : alreadyPaid > 0
                            ? 'Balance Payment Receipt Ready'
                            : expectedDp
                            ? 'Downpayment Receipt Ready'
                            : 'Payment Receipt Ready'}
                        </p>
                        <p className="text-[11px] text-emerald-700">
                          {selectedBooking.topUpRequestedAmount > 0
                            ? `Requested top-up: ₱${Math.round(selectedBooking.topUpRequestedAmount).toLocaleString()} · Paid ₱${alreadyPaid.toLocaleString()} so far`
                            : expectedDp
                            ? `Guest chose downpayment (₱${expectedDp.toLocaleString()} of ₱${expectedTotal.toLocaleString()})`
                            : alreadyPaid > 0
                            ? `Paid ₱${alreadyPaid.toLocaleString()} · Remaining ₱${remaining.toLocaleString()}`
                            : 'Click image to zoom · Verify & confirm in one step'}
                        </p>
                      </div>
                      <span className="text-base font-extrabold text-emerald-900">
                        ₱{expectedTarget.toLocaleString()}
                      </span>
                    </div>

                    {/* Duplicate Reference # Warning */}
                    {duplicateRefMatch && (
                      <div className="rounded-xl bg-red-50 border-2 border-red-300 px-3.5 py-2.5 text-xs text-red-900 space-y-0.5">
                        <p className="font-bold text-red-800">⚠ Duplicate Reference # Detected</p>
                        <p className="text-[11px] text-red-700">
                          Ref <span className="font-mono font-bold">{refNum}</span> was already used on booking{' '}
                          <span className="font-mono font-bold">#{duplicateRefMatch.id.slice(0, 8)}</span> ({duplicateRefMatch.touristName} · {duplicateRefMatch.date}). Double-check your bank statement before verifying.
                        </p>
                      </div>
                    )}

                    {/* Extracted / Customer Payment Metadata */}
                    <div className="bg-white rounded-xl border border-emerald-200/80 p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                          <span>
                            {scanningReceipt
                              ? 'Scanning receipt...'
                              : extracted
                              ? 'Auto-Extracted Receipt Info'
                              : 'Transfer Details'}
                          </span>
                          {!scanningReceipt && extracted?.source && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px] font-bold uppercase">
                              {extracted.source === 'ai' ? 'AI' : 'OCR'}
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleScanReceipt(selectedBooking, true)}
                          disabled={scanningReceipt}
                          className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 disabled:opacity-50"
                        >
                          {scanningReceipt ? 'Scanning...' : extracted ? 'Re-scan' : 'Auto-Scan'}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="col-span-2 sm:col-span-1">
                          <p className="text-[10px] text-gray-400 font-semibold">Reference #</p>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="font-mono font-bold text-gray-900 truncate">
                              {refNum || (scanningReceipt ? 'Reading...' : '—')}
                            </span>
                            {refNum && (
                              <button
                                type="button"
                                onClick={() => copyToClipboard(refNum, 'Reference #')}
                                className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[10px] font-bold text-slate-700 shrink-0"
                              >
                                Copy
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="col-span-2 sm:col-span-1">
                          <p className="text-[10px] text-gray-400 font-semibold">Detected Amount</p>
                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <span className="font-bold text-gray-900">
                              {extractedAmt !== null ? `₱${extractedAmt.toLocaleString()}` : (scanningReceipt ? 'Reading...' : '—')}
                            </span>
                            {extractedAmt !== null && (
                              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                                mismatch.tone === 'emerald'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : mismatch.tone === 'blue'
                                  ? 'bg-blue-100 text-blue-800'
                                  : mismatch.tone === 'amber'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}>
                                {mismatch.badge}
                              </span>
                            )}
                          </div>
                        </div>

                        {(extracted?.bankOrChannel || sender) && (
                          <div>
                            <p className="text-[10px] text-gray-400 font-semibold">Channel / Sender</p>
                            <p className="font-semibold text-gray-800 truncate mt-0.5">
                              {[extracted?.bankOrChannel, sender].filter(Boolean).join(' · ') || '—'}
                            </p>
                          </div>
                        )}
                        {extracted?.dateTime && (
                          <div>
                            <p className="text-[10px] text-gray-400 font-semibold">Transfer Date</p>
                            <p className="font-semibold text-gray-800 truncate mt-0.5">{extracted.dateTime}</p>
                          </div>
                        )}
                      </div>

                      {/* Smart Mismatch Guidance Callout */}
                      {extractedAmt !== null && mismatch.status !== 'exact' && mismatch.status !== 'dp_exact' && (
                        <div className={`rounded-lg px-2.5 py-2 text-[11px] flex items-start justify-between gap-2 ${
                          mismatch.tone === 'blue'
                            ? 'bg-blue-50 border border-blue-200 text-blue-900'
                            : mismatch.tone === 'amber'
                            ? 'bg-amber-50 border border-amber-200 text-amber-900'
                            : 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                        }`}>
                          <span>{mismatch.detail}</span>
                          {mismatch.suggestedAmount && mismatch.suggestedAmount !== verifiedAmtNum && (
                            <button
                              type="button"
                              onClick={() => setVerifiedReceiptAmountInput(String(mismatch.suggestedAmount))}
                              className="px-2 py-1 rounded-md bg-white border border-current/20 font-bold text-[10px] shrink-0 hover:opacity-80"
                            >
                              Use ₱{mismatch.suggestedAmount.toLocaleString()}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Editable Verified Amount (handles downpayments, off-amount transfers, bank fees, or overpayments) */}
                    <div className="bg-white rounded-xl border border-emerald-200/80 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <label className="text-[11px] font-bold text-slate-700">
                          Verified Amount Received (₱)
                        </label>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {expectedDp && expectedDp < remaining && (
                            <button
                              type="button"
                              onClick={() => setVerifiedReceiptAmountInput(String(expectedDp))}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                verifiedAmtNum === expectedDp
                                  ? 'bg-emerald-700 border-emerald-700 text-white'
                                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              DP ₱{expectedDp.toLocaleString()}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setVerifiedReceiptAmountInput(String(remaining))}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                              verifiedAmtNum === remaining
                                ? 'bg-emerald-700 border-emerald-700 text-white'
                                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {alreadyPaid > 0 ? `Balance ₱${remaining.toLocaleString()}` : `Full ₱${remaining.toLocaleString()}`}
                          </button>
                          {extractedAmt && extractedAmt > 0 && Math.round(extractedAmt) !== remaining && Math.round(extractedAmt) !== expectedDp && (
                            <button
                              type="button"
                              onClick={() => setVerifiedReceiptAmountInput(String(Math.round(extractedAmt)))}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                verifiedAmtNum === Math.round(extractedAmt)
                                  ? 'bg-emerald-700 border-emerald-700 text-white'
                                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              Scanned ₱{Math.round(extractedAmt).toLocaleString()}
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-gray-500">₱</span>
                        <input
                          type="number"
                          min={1}
                          value={verifiedReceiptAmountInput}
                          onChange={e => setVerifiedReceiptAmountInput(e.target.value)}
                          className="flex-1 px-3 py-1.5 border border-gray-200 rounded-lg text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                      <input
                        type="text"
                        value={verificationNote}
                        onChange={e => setVerificationNote(e.target.value)}
                        placeholder="Verification note (optional — e.g. 'Excluded ₱15 InstaPay fee' or 'Short ₱400')"
                        className="w-full px-3 py-1.5 bg-slate-50 border border-gray-200 rounded-lg text-[11px] focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <div className="flex items-center justify-between text-[11px] flex-wrap gap-1">
                        {!verifiedAmtValid ? (
                          <span className="text-red-600 font-semibold">
                            Enter a verified amount greater than ₱0
                          </span>
                        ) : overpaymentAfterVerify > 0 ? (
                          <>
                            <span className="text-slate-600">
                              Credits: <strong className="text-emerald-700">₱{verifiedAmtNum.toLocaleString()}</strong> (Paid in full)
                            </span>
                            <span className="text-blue-700 font-bold">
                              Overpayment credit: +₱{overpaymentAfterVerify.toLocaleString()} (refund/credit at check-in)
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="text-slate-600">
                              Credits: <strong className="text-emerald-700">₱{verifiedAmtNum.toLocaleString()}</strong>
                            </span>
                            <span className="text-slate-600">
                              Remaining after: <strong className={balanceAfterVerify > 0 ? 'text-amber-700' : 'text-emerald-700'}>
                                {balanceAfterVerify > 0 ? `₱${balanceAfterVerify.toLocaleString()} (on arrival)` : 'Settled (₱0)'}
                              </strong>
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Click-to-Zoom Receipt Preview */}
                    <button
                      type="button"
                      onClick={() => setZoomedReceiptUrl(selectedBooking.receiptImageUrl)}
                      className="w-full bg-white rounded-xl overflow-hidden border border-emerald-200 max-h-60 relative group block"
                      title="Click to open full-screen zoom"
                    >
                      <img
                        src={selectedBooking.receiptImageUrl}
                        alt="Receipt"
                        className="w-full max-h-60 object-contain"
                      />
                      <span className="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-slate-900/75 text-white text-[10px] font-bold opacity-90 group-hover:opacity-100">
                        Click to Zoom
                      </span>
                    </button>

                    <p className="text-[11px] text-emerald-800">
                      Landbank Account: <span className="font-mono font-bold">{LANDBANK_DETAILS.accountNumber}</span> ({LANDBANK_DETAILS.accountName})
                    </p>

                    {/* Primary 1-Click Action Row */}
                    {!showRejectForm ? (
                      <div className="space-y-2">
                        <div className="flex gap-2">
                          <button
                            disabled={!verifiedAmtValid}
                            onClick={() =>
                              selectedBooking.status === 'pending'
                                ? handleVerifyAndConfirm(selectedBooking.id, verifiedAmtNum)
                                : handleVerifyReceipt(selectedBooking.id, verifiedAmtNum)
                            }
                            className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition-all flex items-center justify-center gap-1.5 shadow-xs disabled:opacity-40"
                          >
                            <UilCheckCircle size="16" />
                            {selectedBooking.status === 'pending'
                              ? (balanceAfterVerify > 0
                                  ? `Verify ₱${verifiedAmtNum.toLocaleString()} & Confirm`
                                  : 'Verify & Confirm')
                              : `Verify ₱${verifiedAmtNum.toLocaleString()} Payment`}
                          </button>
                          <button
                            onClick={() => setShowRejectForm(true)}
                            className="px-4 py-2.5 rounded-xl bg-white border border-red-200 text-red-600 hover:bg-red-50 font-semibold text-sm transition-all flex items-center justify-center gap-1.5"
                          >
                            <UilTimes size="16" /> Reject
                          </button>
                        </div>

                        {shortfallFromTarget > 0 && selectedBooking.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleRequestTopUp(selectedBooking.id, verifiedAmtNum, shortfallFromTarget)}
                            className="w-full py-2 px-3 rounded-xl bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-950 text-xs font-bold transition-colors"
                          >
                            Credit ₱{verifiedAmtNum.toLocaleString()} &amp; Request ₱{shortfallFromTarget.toLocaleString()} Top-Up (Keep Pending)
                          </button>
                        )}

                        {selectedBooking.status === 'pending' && (
                          <button
                            type="button"
                            disabled={!verifiedAmtValid}
                            onClick={() => handleVerifyReceipt(selectedBooking.id, verifiedAmtNum)}
                            className="w-full py-1.5 text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 hover:underline disabled:opacity-40"
                          >
                            Verify ₱{verifiedAmtValid ? verifiedAmtNum.toLocaleString() : 0} payment only (confirm later)
                          </button>
                        )}
                      </div>
                    ) : (
                      /* Structured Rejection Reason Panel */
                      <div className="bg-white rounded-xl border border-red-200 p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-bold text-red-800">Select or enter rejection reason</p>
                          <button
                            type="button"
                            onClick={() => { setShowRejectForm(false); setRejectReason(''); }}
                            className="text-xs text-gray-400 hover:text-gray-700"
                          >
                            Cancel
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {REJECT_REASON_PRESETS.map(preset => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setRejectReason(preset)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all ${
                                rejectReason === preset
                                  ? 'bg-red-600 border-red-600 text-white'
                                  : 'bg-red-50/60 border-red-200 text-red-800 hover:bg-red-100'
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={rejectReason}
                          onChange={e => setRejectReason(e.target.value)}
                          placeholder="Or type a custom note for the guest..."
                          className="w-full px-3 py-2 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-red-400"
                        />
                        <button
                          type="button"
                          onClick={() => handleRejectReceipt(selectedBooking.id, rejectReason)}
                          className="w-full py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors"
                        >
                          Confirm Rejection &amp; Notify Guest
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Recorded Receipt Viewer (when already verified/confirmed) */}
              {selectedBooking.receiptImageUrl && selectedBooking.paymentStatus === 'VERIFIED' && (
                <div className="bg-emerald-50/50 border border-emerald-200 rounded-xl p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => setZoomedReceiptUrl(selectedBooking.receiptImageUrl)}
                      className="w-11 h-11 rounded-lg overflow-hidden border border-emerald-200 bg-white shrink-0"
                    >
                      <img src={selectedBooking.receiptImageUrl} alt="Verified receipt" className="w-full h-full object-cover" />
                    </button>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-emerald-900">Verified Payment Receipt</p>
                      {(selectedBooking.receiptReferenceNumber || selectedBooking.receiptExtracted?.referenceNumber) && (
                        <p className="text-[11px] font-mono text-emerald-800 truncate">
                          Ref #: {selectedBooking.receiptReferenceNumber || selectedBooking.receiptExtracted?.referenceNumber}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setZoomedReceiptUrl(selectedBooking.receiptImageUrl)}
                    className="px-3 py-1.5 rounded-lg bg-white border border-emerald-200 hover:bg-emerald-100 text-xs font-bold text-emerald-800 shrink-0"
                  >
                    View Receipt
                  </button>
                </div>
              )}

              {/* Walk-In / Front-Desk Payment & Downpayment Recording Card */}
              {selectedBooking.status !== 'cancelled' &&
                getBookingBalance(selectedBooking) > 0 &&
                !hasUnverifiedReceipt(selectedBooking) && (() => {
                  const total = getBookingTotal(selectedBooking);
                  const alreadyPaid = getBookingAmountPaid(selectedBooking);
                  const remaining = getBookingBalance(selectedBooking);
                  const amountToCollect = computePaymentAmount(
                    payCollectionMode,
                    remaining,
                    payDownpaymentPercent,
                    Number(payCustomAmount) || 0,
                  );
                  const balanceAfter = Math.max(0, remaining - amountToCollect);
                  const customExceeds = payCollectionMode === 'fixed' && Number(payCustomAmount) > remaining;
                  const canSubmitPayment =
                    !recordingPayment &&
                    amountToCollect > 0 &&
                    !customExceeds &&
                    (payCollectionMode !== 'percentage' || (payDownpaymentPercent > 0 && payDownpaymentPercent <= 100));

                  return (
                    <div className="border border-slate-200 bg-slate-50/80 rounded-xl p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-slate-900">
                            {alreadyPaid > 0 ? 'Collect Remaining Balance / Payment' : 'Record Front-Desk Payment / Downpayment'}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {alreadyPaid > 0
                              ? `Paid ₱${alreadyPaid.toLocaleString()} of ₱${total.toLocaleString()} so far`
                              : 'Take a full payment, percentage downpayment, or specific amount'}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 block">
                            {alreadyPaid > 0 ? 'Remaining' : 'Total Due'}
                          </span>
                          <span className="text-sm font-extrabold text-slate-900">
                            ₱{remaining.toLocaleString()}
                          </span>
                        </div>
                      </div>

                      {/* Payment Mode Toggle: Full / Percentage / Specific Amount */}
                      <div className="grid grid-cols-3 gap-1.5">
                        {([
                          { id: 'full', label: alreadyPaid > 0 ? 'Settle Balance' : 'Full Payment' },
                          { id: 'percentage', label: 'By Percent (%)' },
                          { id: 'fixed', label: 'Specific Amount' },
                        ] as const).map(opt => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setPayCollectionMode(opt.id)}
                            className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition-all ${
                              payCollectionMode === opt.id
                                ? 'bg-emerald-700 border-emerald-700 text-white shadow-xs'
                                : 'bg-white border-gray-200 text-gray-700 hover:border-gray-300'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      {/* Percentage Controls */}
                      {payCollectionMode === 'percentage' && (
                        <div className="bg-white border border-gray-200 rounded-xl p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              {DOWNPAYMENT_PERCENT_PRESETS.map(pct => (
                                <button
                                  key={pct}
                                  type="button"
                                  onClick={() => setPayDownpaymentPercent(pct)}
                                  className={`px-2.5 py-1 rounded-md text-xs font-bold border transition-colors ${
                                    payDownpaymentPercent === pct
                                      ? 'bg-slate-900 border-slate-900 text-white'
                                      : 'bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100'
                                  }`}
                                >
                                  {pct}%
                                </button>
                              ))}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={1}
                                max={100}
                                value={payDownpaymentPercent}
                                onChange={e => setPayDownpaymentPercent(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                                className="w-20 px-2.5 py-1 border border-gray-200 rounded-lg text-xs font-bold text-right focus:outline-none focus:ring-2 focus:ring-slate-500"
                              />
                              <span className="text-xs font-bold text-gray-500">%</span>
                            </div>
                          </div>
                          <div className="flex items-center justify-between text-[11px] pt-1 border-t border-gray-100">
                            <span className="text-gray-600">
                              Collect now: <strong className="text-emerald-700">₱{amountToCollect.toLocaleString()}</strong>
                            </span>
                            <span className="text-gray-600">
                              Balance after: <strong className={balanceAfter > 0 ? 'text-amber-700' : 'text-emerald-700'}>₱{balanceAfter.toLocaleString()}</strong>
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Specific Amount Controls */}
                      {payCollectionMode === 'fixed' && (
                        <div className="bg-white border border-gray-200 rounded-xl p-3 space-y-2">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-gray-500">₱</span>
                            <input
                              type="number"
                              min={1}
                              max={remaining}
                              value={payCustomAmount}
                              onChange={e => setPayCustomAmount(e.target.value)}
                              placeholder={`Enter amount (max ₱${remaining.toLocaleString()})`}
                              className="flex-1 px-3 py-1.5 border border-gray-200 rounded-lg text-sm font-bold focus:outline-none focus:ring-2 focus:ring-slate-500"
                            />
                          </div>
                          {customExceeds ? (
                            <p className="text-[11px] font-semibold text-red-600">
                              Amount cannot exceed remaining balance (₱{remaining.toLocaleString()}).
                            </p>
                          ) : (
                            <div className="flex items-center justify-between text-[11px] pt-1 border-t border-gray-100">
                              <span className="text-gray-600">
                                {total > 0 && amountToCollect > 0
                                  ? `${Math.round((amountToCollect / total) * 100)}% of total`
                                  : 'Enter exact peso amount'}
                              </span>
                              <span className="text-gray-600">
                                Balance after: <strong className={balanceAfter > 0 ? 'text-amber-700' : 'text-emerald-700'}>₱{balanceAfter.toLocaleString()}</strong>
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Payment Method */}
                      <div className="grid grid-cols-3 gap-1.5">
                        {([
                          { id: 'cash', label: 'Cash' },
                          { id: 'bank_transfer', label: 'Landbank' },
                          { id: 'gcash', label: 'GCash / Other' },
                        ] as const).map(m => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setWalkInPayMethod(m.id)}
                            className={`py-2 px-2 rounded-lg text-xs font-bold border transition-all ${
                              walkInPayMethod === m.id
                                ? 'bg-slate-900 border-slate-900 text-white'
                                : 'bg-white border-gray-200 text-gray-700 hover:border-gray-300'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={walkInPayRef}
                          onChange={e => setWalkInPayRef(e.target.value)}
                          placeholder="Receipt / Ref # (optional)"
                          className="flex-1 px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-slate-500"
                        />
                        <button
                          type="button"
                          onClick={() => handleRecordPayment(selectedBooking.id)}
                          disabled={!canSubmitPayment}
                          className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors disabled:opacity-50 shrink-0"
                        >
                          {recordingPayment
                            ? 'Saving...'
                            : balanceAfter <= 0
                            ? `Mark Paid (₱${amountToCollect.toLocaleString()})`
                            : `Record ₱${amountToCollect.toLocaleString()}`}
                        </button>
                      </div>
                    </div>
                  );
                })()}

              {selectedBooking.status === 'pending' && (
                selectedBooking.paymentStatus === 'VERIFIED' ||
                selectedBooking.paymentStatus === 'PAID' ||
                selectedBooking.paymentStatus === 'PARTIAL' ||
                selectedBooking.bookingSource === 'walk-in'
              ) && (
                <div className="border-2 border-emerald-200 bg-emerald-50/70 rounded-xl p-4 space-y-2.5">
                  <p className="text-sm font-bold text-emerald-900">
                    {selectedBooking.paymentStatus === 'PARTIAL'
                      ? 'Downpayment Recorded · Ready to Confirm'
                      : selectedBooking.paymentStatus === 'PAID'
                      ? 'Payment Recorded · Ready to Confirm'
                      : selectedBooking.bookingSource === 'walk-in'
                      ? 'Walk-In Ready to Confirm'
                      : 'Payment Verified · Ready to Confirm'}
                  </p>
                  <p className="text-xs text-emerald-800">
                    {selectedBooking.paymentStatus === 'PARTIAL'
                      ? `₱${getBookingAmountPaid(selectedBooking).toLocaleString()} downpayment collected (₱${getBookingBalance(selectedBooking).toLocaleString()} balance remaining). Confirm to lock in the reservation.`
                      : selectedBooking.bookingSource === 'walk-in'
                      ? 'Walk-in booking — collect payment or downpayment at the front desk.'
                      : 'Receipt has been verified. Confirm to lock in the reservation.'}
                  </p>
                  <button
                    onClick={() => handleConfirm(selectedBooking.id)}
                    className="w-full px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm transition-all"
                  >
                    {selectedBooking.bookingSource === 'walk-in' ? 'Confirm Walk-In Booking' : 'Confirm Booking'}
                  </button>
                </div>
              )}

              {selectedBooking.status === 'pending' &&
                !selectedBooking.receiptImageUrl &&
                selectedBooking.paymentStatus !== 'VERIFIED' &&
                selectedBooking.paymentStatus !== 'PAID' &&
                selectedBooking.paymentStatus !== 'PARTIAL' &&
                selectedBooking.bookingSource !== 'walk-in' && (
                <div className="border border-amber-200 bg-amber-50 rounded-xl px-4 py-3 text-xs text-amber-900">
                  <span className="font-bold">Awaiting Payment Proof:</span> Guest has not uploaded a Landbank receipt yet. You can wait for their upload or record a front-desk downpayment above.
                </div>
              )}

              {selectedBooking.status === 'confirmed' && (() => {
                const unpaidBalance = getBookingBalance(selectedBooking);
                return (
                  <div className={`border-2 rounded-xl p-4 space-y-3 ${
                    unpaidBalance > 0 ? 'border-amber-200 bg-amber-50/70' : 'border-emerald-200 bg-emerald-50/70'
                  }`}>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className={`text-sm font-bold ${unpaidBalance > 0 ? 'text-amber-950' : 'text-emerald-900'}`}>
                          {unpaidBalance > 0
                            ? `Ready for Arrival · ₱${unpaidBalance.toLocaleString()} Balance Due`
                            : 'Ready for Arrival'}
                        </p>
                        <p className={`text-xs ${unpaidBalance > 0 ? 'text-amber-800' : 'text-emerald-700'}`}>
                          {unpaidBalance > 0
                            ? `Guest paid ₱${getBookingAmountPaid(selectedBooking).toLocaleString()} downpayment. Collect the remaining balance on check-in.`
                            : 'Mark the guest as checked in once they arrive at the desk.'}
                        </p>
                      </div>
                      {unpaidBalance <= 0 && (
                        <button
                          onClick={() => handleCheckIn(selectedBooking.id)}
                          className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm transition-all flex items-center justify-center gap-1.5 shrink-0"
                        >
                          <UilCheckCircle size="16" /> Mark Checked In
                        </button>
                      )}
                    </div>
                    {unpaidBalance > 0 && (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <button
                          type="button"
                          disabled={recordingPayment}
                          onClick={() => handleCollectBalanceAndCheckIn(selectedBooking.id)}
                          className="flex-1 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          <UilCheckCircle size="15" />
                          {recordingPayment
                            ? 'Processing...'
                            : `Collect ₱${unpaidBalance.toLocaleString()} (${walkInPayMethod.replace('_', ' ')}) & Check In`}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCheckIn(selectedBooking.id)}
                          className="px-4 py-2.5 rounded-lg bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 font-semibold text-xs transition-all shrink-0"
                        >
                          Check In Without Settling
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

              {selectedBooking.status === 'checked_in' && (
                <div className="border-2 border-slate-200 bg-slate-50 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900">Currently Checked In</p>
                    <p className="text-xs text-slate-600">Close the stay to free the room while keeping the record.</p>
                  </div>
                  <button
                    onClick={() => handleCheckedOut(selectedBooking.id)}
                    className="px-5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-semibold text-sm transition-all flex items-center justify-center gap-1.5 shrink-0"
                  >
                    <UilSignOutAlt size="16" /> Mark Checked Out
                  </button>
                </div>
              )}

              {/* 2. RESERVATION DETAILS */}
              {selectedBooking.bookingCategory === 'event' ? (
                <div className="bg-amber-50/70 rounded-xl p-4 border border-amber-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wide">Function Room Event</span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-200/80 text-amber-900 capitalize">
                      {selectedBooking.timeSlot ? `${selectedBooking.timeSlot} Session` : 'Event'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <p className="text-gray-500">Contact</p>
                      <p className="font-semibold text-gray-900">{selectedBooking.contactNumber || '—'}</p>
                    </div>
                    <div>
                      <p className="text-gray-500">Expected Pax</p>
                      <p className="font-semibold text-gray-900">{selectedBooking.expectedPax || selectedBooking.adults || '—'} guests</p>
                    </div>
                    <div>
                      <p className="text-gray-500">Event Type</p>
                      <p className="font-semibold text-gray-900 capitalize">{selectedBooking.eventType || '—'}</p>
                    </div>
                    <div>
                      <p className="text-gray-500">Duration</p>
                      <p className="font-semibold text-gray-900">{selectedBooking.durationHours ? `${selectedBooking.durationHours} hrs` : '—'}</p>
                    </div>
                    <div className="col-span-2">
                      <p className="text-gray-500">Schedule</p>
                      <p className="font-semibold text-gray-900">{selectedBooking.date || '—'}</p>
                    </div>
                  </div>
                  {selectedBooking.addons && selectedBooking.addons.length > 0 && (
                    <div className="pt-2 border-t border-amber-200/80">
                      <p className="text-[11px] font-semibold text-amber-900 mb-1.5">Add-ons</p>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedBooking.addons.map((a: any, i: number) => (
                          <span key={i} className="px-2 py-0.5 bg-white border border-amber-200 rounded text-xs text-amber-900 font-medium">
                            {a.name} (+₱{(a.price || 0).toLocaleString()})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {selectedBooking.specialRequests && (
                    <div className="pt-2 border-t border-amber-200/80">
                      <p className="text-[11px] font-semibold text-amber-900 mb-1">Setup Notes</p>
                      <p className="text-xs text-gray-700 bg-white p-2.5 rounded-lg border border-amber-200/80">{selectedBooking.specialRequests}</p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-white rounded-xl p-4 border border-gray-200 text-xs">
                  <div>
                    <p className="text-gray-400 font-medium">Contact</p>
                    <p className="font-semibold text-gray-900 mt-0.5">{selectedBooking.contactNumber || '—'}</p>
                  </div>
                  <div>
                    <p className="text-gray-400 font-medium">Email</p>
                    <p className="font-semibold text-gray-900 mt-0.5 truncate">{selectedBooking.touristEmail || '—'}</p>
                  </div>
                  <div>
                    <p className="text-gray-400 font-medium">Guests</p>
                    <p className="font-semibold text-gray-900 mt-0.5">{selectedBooking.adults || 1} adult(s)</p>
                  </div>
                  <div>
                    <p className="text-gray-400 font-medium">Room{selectedBooking.roomCount > 1 ? `s (${selectedBooking.roomCount})` : ''}</p>
                    <p className="font-semibold text-gray-900 mt-0.5">{selectedBooking.roomNumber || 'Unassigned'}</p>
                  </div>
                  <div>
                    <p className="text-gray-400 font-medium">Country</p>
                    <p className="font-semibold text-gray-900 mt-0.5">{selectedBooking.country || '—'}</p>
                  </div>
                  <div>
                    <p className="text-gray-400 font-medium">ID Number</p>
                    <p className="font-semibold text-gray-900 mt-0.5">{selectedBooking.idNumber || '—'}</p>
                  </div>
                </div>
              )}

              {/* 3. BILLING SUMMARY */}
              <div className="bg-gray-50 rounded-xl p-4 space-y-2.5 border border-gray-200 text-sm">
                {selectedBooking.bookingCategory !== 'event' && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Stay Dates</span>
                    <span className="font-semibold text-gray-900">{selectedBooking.date}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-gray-500">Base Amount</span>
                  <span className="font-semibold text-gray-900">₱{(selectedBooking.amount || 0).toLocaleString()}</span>
                </div>
                {selectedBooking.extensionCharges > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Extension Charges</span>
                    <span className="font-semibold text-amber-700">+₱{selectedBooking.extensionCharges.toLocaleString()}</span>
                  </div>
                )}
                {selectedBooking.additionalCharges && selectedBooking.additionalCharges.length > 0 && (
                  <div className="pt-2 border-t border-gray-200 space-y-1">
                    {selectedBooking.additionalCharges.map((charge: any, idx: number) => (
                      <div key={idx} className="flex justify-between text-xs">
                        <span className="text-gray-500">Extra: {charge.description}</span>
                        <span className="font-semibold text-gray-800">+₱{charge.amount.toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="border-t border-gray-200 pt-2.5 flex justify-between items-center">
                  <span className="font-semibold text-gray-900">Total Price</span>
                  <span className="text-lg font-bold text-gray-900">₱{getBookingTotal(selectedBooking).toLocaleString()}</span>
                </div>
                {(() => {
                  const paidAmt = getBookingAmountPaid(selectedBooking);
                  const balanceAmt = getBookingBalance(selectedBooking);
                  const overpayAmt = getBookingOverpayment(selectedBooking);
                  return (
                    <>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-gray-500">
                          Amount Paid
                          {selectedBooking.downpaymentPercent ? ` (${selectedBooking.downpaymentPercent}% DP)` : ''}
                        </span>
                        <span className="font-bold text-emerald-700">₱{paidAmt.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-gray-500">Remaining Balance</span>
                        <span className={`font-bold ${balanceAmt > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                          {balanceAmt > 0 ? `₱${balanceAmt.toLocaleString()}` : 'Settled (₱0)'}
                        </span>
                      </div>
                      {overpayAmt > 0 && (
                        <div className="rounded-lg bg-blue-50 border border-blue-200 p-2.5 space-y-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-blue-900">
                              Overpayment Credit: ₱{overpayAmt.toLocaleString()}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                              {selectedBooking.overpaymentStatus === 'applied_credit' ? 'Applied Credit' : 'Refund / Credit Due'}
                            </span>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleResolveOverpayment(selectedBooking.id, 'refunded')}
                              className="flex-1 py-1.5 px-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-bold transition-colors"
                            >
                              Mark Refunded
                            </button>
                            {selectedBooking.overpaymentStatus !== 'applied_credit' && (
                              <button
                                type="button"
                                onClick={() => handleResolveOverpayment(selectedBooking.id, 'applied_credit')}
                                className="flex-1 py-1.5 px-2.5 rounded-lg bg-white border border-blue-300 text-blue-800 hover:bg-blue-100 text-[11px] font-bold transition-colors"
                              >
                                Apply as Stay Credit
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()}
                {Array.isArray(selectedBooking.paymentHistory) && selectedBooking.paymentHistory.length > 0 && (
                  <div className="pt-2.5 border-t border-gray-200 space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Payment History</p>
                    {selectedBooking.paymentHistory.map((p: PaymentHistoryEntry, idx: number) => (
                      <div key={idx} className="text-xs bg-white border border-gray-200/80 rounded-lg px-2.5 py-2 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-semibold text-gray-800 capitalize">
                              {p.type === 'downpayment'
                                ? `Downpayment${p.percent ? ` (${p.percent}%)` : ''}`
                                : p.type === 'balance'
                                ? 'Balance Settlement'
                                : p.type === 'full'
                                ? 'Full Payment'
                                : 'Partial Payment'}
                            </span>
                            <span className="text-gray-400 mx-1">·</span>
                            <span className="text-gray-600 capitalize">{(p.method || '').replace('_', ' ')}</span>
                            {p.referenceNumber && (
                              <span className="text-gray-500 font-mono text-[11px] ml-1.5">#{p.referenceNumber}</span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {p.receiptImageUrl && (
                              <button
                                type="button"
                                onClick={() => setZoomedReceiptUrl(p.receiptImageUrl || null)}
                                className="text-[10px] font-bold text-emerald-700 hover:underline"
                              >
                                Receipt
                              </button>
                            )}
                            <span className="font-bold text-emerald-700">+₱{(p.amount || 0).toLocaleString()}</span>
                          </div>
                        </div>
                        {p.note && (
                          <p className="text-[11px] text-gray-500 italic">{p.note}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 4. SECONDARY ADJUSTMENTS (Collapsible so they don't crowd the primary workflow) */}
              <div className="border border-gray-200 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowAdjustments(v => !v)}
                  className="w-full px-4 py-3 bg-gray-50 hover:bg-gray-100 flex items-center justify-between text-xs font-semibold text-gray-700 transition-colors cursor-pointer"
                >
                  <span>Stay Adjustments, Extra Charges & Early Checkout</span>
                  <motion.span
                    animate={{ rotate: showAdjustments ? 180 : 0 }}
                    transition={{ duration: 0.22, ease: APPLE_EASE }}
                    className="text-gray-400 inline-block"
                  >
                    ▼
                  </motion.span>
                </button>

                <AnimatePresence initial={false}>
                {showAdjustments && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.26, ease: APPLE_EASE }}
                    className="overflow-hidden"
                  >
                  <div className="p-4 space-y-4 bg-white border-t border-gray-200">
                    {selectedBooking.status !== 'departed' && selectedBooking.status !== 'checked_out' && selectedBooking.serviceType === 'stay' && selectedBooking.bookingCategory !== 'event' && (
                      <div className="space-y-2.5 pb-4 border-b border-gray-100">
                        <p className="text-xs font-bold text-gray-800 uppercase tracking-wide">Extend Stay</p>
                        <div className="flex items-end gap-2">
                          <div className="flex-1">
                            <label className="text-[11px] text-gray-500 font-medium mb-1 block">Additional Nights</label>
                            <input
                              type="number"
                              min="1"
                              value={extensionDays}
                              onChange={(e) => setExtensionDays(parseInt(e.target.value) || 1)}
                              className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-500"
                            />
                          </div>
                          <div className="px-3 py-2 text-xs font-bold text-slate-700 bg-slate-50 rounded-lg border border-slate-200">
                            +₱{((roomTypes[0]?.basePrice || 3800) * extensionDays).toLocaleString()}
                          </div>
                          <button
                            onClick={() => handleExtend(selectedBooking.id)}
                            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-semibold text-xs transition-all"
                          >
                            Extend
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="space-y-2.5">
                      <p className="text-xs font-bold text-gray-800 uppercase tracking-wide">Add Extra Charge</p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          placeholder="Reason (e.g. Late checkout)"
                          value={chargeDescription}
                          onChange={(e) => setChargeDescription(e.target.value)}
                          className="sm:col-span-2 px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-500"
                        />
                        <input
                          type="number"
                          placeholder="Amount (₱)"
                          value={additionalCharge}
                          onChange={(e) => setAdditionalCharge(e.target.value)}
                          className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-500"
                        />
                      </div>
                      <button
                        onClick={() => handleAddCharge(selectedBooking.id)}
                        className="w-full px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs transition-all"
                      >
                        Add Charge to Bill
                      </button>
                    </div>

                    {selectedBooking.status === 'confirmed' && (
                      <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
                        <span className="text-xs text-gray-500">Close booking without check-in?</span>
                        <button
                          onClick={() => handleCheckedOut(selectedBooking.id)}
                          className="px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-xs font-semibold text-gray-700"
                        >
                          Mark Checked Out
                        </button>
                      </div>
                    )}
                  </div>
                  </motion.div>
                )}
                </AnimatePresence>
              </div>

              {/* 5. AUDIT METADATA & SAFE FOOTER */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-400 pt-1">
                <span>Booked: {formatDateTs(selectedBooking.createdAt)}</span>
                <span className="font-mono">ID: {selectedBooking.id}</span>
              </div>

              <div className="border-t border-gray-200 pt-4 flex items-center justify-between">
                <button
                  onClick={(e) => { handleDelete(selectedBooking.id, e as any); setSelectedBooking(null); }}
                  className="px-3 py-2 rounded-lg text-red-600 hover:bg-red-50 font-semibold text-xs transition-all flex items-center gap-1.5"
                >
                  <UilTrashAlt size="14" /> Delete Booking
                </button>
                <button
                  onClick={() => setSelectedBooking(null)}
                  className="px-5 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 font-semibold text-xs transition-all"
                >
                  Close
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Full-Screen Receipt Zoom Lightbox */}
      <AnimatePresence>
        {zoomedReceiptUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-xl flex items-center justify-center p-4"
            onClick={() => setZoomedReceiptUrl(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.93, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={MODAL_TRANSITION}
              onClick={e => e.stopPropagation()}
              className="relative max-w-3xl w-full bg-white rounded-2xl overflow-hidden shadow-2xl"
            >
              <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
                <span className="text-xs font-bold text-gray-800">Payment Receipt — Full Resolution</span>
                <button
                  type="button"
                  onClick={() => setZoomedReceiptUrl(null)}
                  className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900 apple-press cursor-pointer"
                >
                  <UilTimes size="18" />
                </button>
              </div>
              <div className="p-4 bg-gray-950 flex items-center justify-center max-h-[82vh] overflow-auto">
                <img
                  src={zoomedReceiptUrl}
                  alt="Full receipt preview"
                  className="max-h-[76vh] w-auto object-contain rounded-lg"
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AddBookingModal
        isOpen={showAddBookingModal}
        onClose={() => { setShowAddBookingModal(false); setPreselectedRoom(null); setPreselectedCategory(null); }}
        bookings={bookings}
        occupancy={occupancy}
        preselectedRoom={preselectedRoom}
        preselectedDate={selectedDate}
        preselectedCategory={preselectedCategory}
      />
    </div>
  );
}
