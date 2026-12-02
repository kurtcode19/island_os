import { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import {
  collection,
  addDoc,
  serverTimestamp,
  onSnapshot,
  query,
  where,
  doc,
} from 'firebase/firestore';
import { toast } from 'sonner';
import {
  UilBedDouble,
  UilBuilding,
  UilCalendarAlt,
  UilCheckCircle,
  UilClock,
  UilMapMarker,
  UilMinus,
  UilMoon,
  UilMusic,
  UilPhone,
  UilPlus,
  UilSignInAlt,
  UilSignOutAlt,
  UilSun,
  UilTennisBall,
  UilTimes,
  UilUsersAlt,
  UilArrowRight,
} from '@/icons';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType, Timestamp } from '../firebase';
import {
  DININGGASAN_BUSINESS_ID,
  DININGGASAN_IMAGES,
  DININGGASAN_ROOM_COUNT,
  dininggasanData,
} from '../data/dininggasanData';
import {
  DEFAULT_DOWNPAYMENT_POLICY,
  calculateRequiredDownpayment,
  resolveDownpaymentPolicy,
  type DownpaymentPolicy,
} from '../lib/paymentUtils';
import {
  dayKey,
  getAvailableRoomNumbers,
  pickFreeRoomNumber,
  pickFreeRoomNumbers,
  subscribeOccupancy,
  writeOccupancies,
} from '../lib/roomAssignment';
import { OnboardingHero } from '../components/mobile/OnboardingHero';
import { BottomNav } from '../components/mobile/BottomNav';
import ReceiptUploadPanel from '../components/shared/ReceiptUploadPanel';

const AMENITIES = [
  'Free Wi-Fi',
  'Air Conditioning',
  'Hot & Cold Shower',
  'Parking',
  'CCTV',
  'Event-ready Space',
];

const GALLERY_IMAGES = [
  { src: DININGGASAN_IMAGES.roomInterior, label: 'Riverside Room' },
  { src: DININGGASAN_IMAGES.buildingExterior, label: 'Dininggasan Inn' },
  { src: DININGGASAN_IMAGES.aerialTower, label: 'Riverside View' },
  { src: DININGGASAN_IMAGES.complexAerial, label: 'Property Grounds' },
];

const DEFAULT_ROOM_PRICE = 3800;
const MAX_ADULTS_PER_ROOM = 8;

type MobileTab = 'home' | 'venue' | 'bookings' | 'account';

export default function MobileAppView() {
  const { user, profile, login, logout } = useAuth();
  const navigate = useNavigate();

  const [showOnboarding, setShowOnboarding] = useState(true);
  const [activeTab, setActiveTab] = useState<MobileTab>('home');
  const [isDesktop, setIsDesktop] = useState(() => window.innerWidth >= 768);

  // Live Dininggasan property state
  const [roomPrice, setRoomPrice] = useState(DEFAULT_ROOM_PRICE);
  const [downpaymentPolicy, setDownpaymentPolicy] = useState<DownpaymentPolicy>(
    DEFAULT_DOWNPAYMENT_POLICY,
  );
  const [occupancy, setOccupancy] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);

  // Room booking sheet state
  const [showBookingSheet, setShowBookingSheet] = useState(false);
  const today = useMemo(() => new Date(), []);
  const tomorrow = useMemo(
    () => new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1),
    [today],
  );
  const [checkIn, setCheckIn] = useState<Date>(tomorrow);
  const [checkOut, setCheckOut] = useState<Date>(
    () => new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate() + 1, 12),
  );
  const [roomCount, setRoomCount] = useState(1);
  const [adults, setAdults] = useState(2);
  const [contactNumber, setContactNumber] = useState('');
  const [paymentOption, setPaymentOption] = useState<'downpayment' | 'full'>('downpayment');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [createdBooking, setCreatedBooking] = useState<{
    id: string;
    amount: number;
    amountDueNow: number;
    paymentOption: 'downpayment' | 'full';
    paymentLabel: string;
    roomNumber: string;
  } | null>(null);

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab && ['home', 'venue', 'bookings', 'account'].includes(tab)) {
      setActiveTab(tab as MobileTab);
      setShowOnboarding(false);
    }
  }, []);

  useEffect(() => {
    return subscribeOccupancy(setOccupancy);
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'businesses', DININGGASAN_BUSINESS_ID),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        const basePrice = data.roomTypes?.[0]?.basePrice;
        if (basePrice) setRoomPrice(basePrice);
        setDownpaymentPolicy(resolveDownpaymentPolicy(data.downpaymentPolicy));
      },
      () => {},
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) {
      setBookings([]);
      return;
    }
    const q = query(collection(db, 'bookings'), where('userId', '==', user.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a: any, b: any) => {
            const ta = a.createdAt?.toMillis?.() || 0;
            const tb = b.createdAt?.toMillis?.() || 0;
            return tb - ta;
          });
        setBookings(list);
      },
      () => {},
    );
    return () => unsub();
  }, [user]);

  const availableRoomNumbers = useMemo(
    () => getAvailableRoomNumbers(occupancy, dayKey(checkIn), dayKey(checkOut)),
    [occupancy, checkIn, checkOut],
  );

  useEffect(() => {
    if (availableRoomNumbers.length > 0 && roomCount > availableRoomNumbers.length) {
      setRoomCount(availableRoomNumbers.length);
    }
  }, [availableRoomNumbers.length, roomCount]);

  const nights = Math.max(
    1,
    Math.round((checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24)),
  );
  const maxAdults = Math.max(MAX_ADULTS_PER_ROOM, roomCount * MAX_ADULTS_PER_ROOM);
  const roomTotal = roomPrice * nights * roomCount;
  const dpInfo = useMemo(
    () => calculateRequiredDownpayment(roomTotal, 'room', downpaymentPolicy),
    [roomTotal, downpaymentPolicy],
  );
  const effectivePayOption: 'downpayment' | 'full' = dpInfo.allowed ? paymentOption : 'full';
  const amountDueNow = effectivePayOption === 'downpayment' ? dpInfo.amount : roomTotal;
  const balanceOnArrival = Math.max(0, roomTotal - amountDueNow);

  const handleBookRoom = async () => {
    if (!user) {
      toast.info('Please sign in with Google to complete your reservation.');
      await login();
      return;
    }
    if (!contactNumber.trim()) {
      toast.error('Please enter your contact number.');
      return;
    }
    if (availableRoomNumbers.length < roomCount) {
      toast.error('Not enough rooms available for the selected dates.');
      return;
    }
    if (submittingRef.current) return;

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const checkInStr = dayKey(checkIn);
      const checkOutStr = dayKey(checkOut);
      let assignedRoomNumber = '';
      let assignedRoomNumbers: string[] = [];

      if (roomCount > 1) {
        assignedRoomNumbers = pickFreeRoomNumbers(occupancy, checkInStr, checkOutStr, roomCount);
        if (assignedRoomNumbers.length < roomCount) {
          toast.error('Selected rooms are no longer available.');
          return;
        }
        assignedRoomNumber = assignedRoomNumbers.join(', ');
      } else {
        const picked = pickFreeRoomNumber(occupancy, checkInStr, checkOutStr);
        if (!picked) {
          toast.error('No rooms available for the selected dates.');
          return;
        }
        assignedRoomNumber = picked;
        assignedRoomNumbers = [picked];
      }

      const ref = await addDoc(collection(db, 'bookings'), {
        userId: user.uid,
        touristUid: user.uid,
        touristName: user.displayName || profile?.name || 'Guest',
        touristEmail: user.email || '',
        contactNumber: contactNumber.trim(),
        businessId: DININGGASAN_BUSINESS_ID,
        businessName: dininggasanData.name,
        serviceName:
          roomCount > 1
            ? `Dininggasan Room (${roomCount} rooms)`
            : 'Dininggasan Room',
        serviceType: 'stay',
        roomNumber: assignedRoomNumber,
        roomNumbers: assignedRoomNumbers,
        roomCount,
        checkIn: checkInStr,
        checkOut: checkOutStr,
        nights,
        guests: adults,
        amount: roomTotal,
        paymentOption: effectivePayOption,
        requiredDownpayment: dpInfo.allowed ? dpInfo.amount : roomTotal,
        amountDueNow,
        balanceOnArrival,
        status: 'pending',
        paymentStatus: 'UNPAID',
        receiptStatus: 'none',
        createdAt: serverTimestamp(),
      });

      await writeOccupancies(ref.id, assignedRoomNumbers, {
        businessId: DININGGASAN_BUSINESS_ID,
        start: checkInStr,
        end: checkOutStr,
        status: 'pending',
        touristUid: user.uid,
      });

      setCreatedBooking({
        id: ref.id,
        amount: roomTotal,
        amountDueNow,
        paymentOption: effectivePayOption,
        paymentLabel:
          effectivePayOption === 'downpayment' ? dpInfo.label : 'Full Payment',
        roomNumber: assignedRoomNumber,
      });
      toast.success('Reservation created! Upload your payment receipt to confirm.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'bookings');
      toast.error('Could not create reservation. Please try again.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const resetBookingSheet = () => {
    setShowBookingSheet(false);
    setCreatedBooking(null);
  };

  const appShell = (
    <div className="relative h-full w-full flex flex-col bg-[#fafaf9] overflow-hidden text-[#1d1d1f]">
      <AnimatePresence mode="wait">
        {showOnboarding && (
          <OnboardingHero
            imageUrl={DININGGASAN_IMAGES.buildingExterior}
            badge="Catarman, Camiguin"
            title={'Dininggasan\nRiverside Inn'}
            subtitle="Comfortable riverside rooms, scenic function room for events, and pickleball — all in one place."
            ctaLabel="Explore Dininggasan"
            onExplore={() => setShowOnboarding(false)}
            onBack={() => navigate('/')}
          />
        )}
      </AnimatePresence>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto no-scrollbar pb-28">
        {/* STAY / HOME TAB */}
        {activeTab === 'home' && (
          <motion.div
            key="home"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-col"
          >
            {/* Top Brand Bar */}
            <div className="sticky top-0 z-20 bg-[#fafaf9]/95 backdrop-blur-md px-5 pt-5 pb-3 border-b border-stone-200/70 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white border border-stone-200 flex items-center justify-center shadow-xs">
                  <img
                    src="/images/weblogo.png"
                    alt="Dininggasan"
                    className="w-7 h-7 object-contain"
                  />
                </div>
                <div>
                  <p className="font-montserrat text-xs font-bold uppercase tracking-[0.2em] text-[#1d1d1f]">
                    Dininggasan
                  </p>
                  <p className="text-[11px] text-stone-500 flex items-center gap-1">
                    <UilMapMarker size="12" /> Catarman, Camiguin
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                {availableRoomNumbers.length}/{DININGGASAN_ROOM_COUNT} Free
              </span>
            </div>

            <div className="px-5 pt-5 space-y-6">
              {/* Featured Accommodation Card */}
              <div className="bg-white rounded-3xl overflow-hidden border border-stone-200/80 shadow-sm">
                <div className="relative h-48">
                  <img
                    src={DININGGASAN_IMAGES.roomInterior}
                    alt="Dininggasan Room"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                  <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-black/55 backdrop-blur-md text-white text-[10px] font-bold uppercase tracking-wider">
                    12 Riverside Rooms
                  </span>
                  <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between text-white">
                    <div>
                      <h1 className="text-xl font-bold tracking-tight !text-white">Dininggasan Room</h1>
                      <p className="text-xs text-white/85">Up to 8 guests · Free Wi-Fi · A/C</p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-extrabold leading-none text-white">
                        ₱{roomPrice.toLocaleString()}
                      </p>
                      <p className="text-[10px] text-white/80">per night</p>
                    </div>
                  </div>
                </div>

                <div className="p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs text-stone-500">
                    <span>Bulk multi-room booking</span>
                    <span className="font-semibold text-[#8b7355]">
                      {dpInfo.allowed ? dpInfo.label : 'Pay in Full'}
                    </span>
                  </div>
                  <button
                    onClick={() => setShowBookingSheet(true)}
                    className="w-full h-12 rounded-2xl bg-[#1d1d1f] hover:bg-black text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
                  >
                    <UilBedDouble size="18" />
                    Book a Room
                  </button>
                </div>
              </div>

              {/* Venue & Pickleball Quick Actions */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => setActiveTab('venue')}
                  className="bg-white rounded-2xl p-4 border border-stone-200/80 text-left space-y-2 shadow-xs active:scale-[0.98] transition-all"
                >
                  <div className="w-9 h-9 rounded-xl bg-[#8b7355]/10 text-[#8b7355] flex items-center justify-center">
                    <UilBuilding size="18" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#1d1d1f]">Function Room</p>
                    <p className="text-[11px] text-stone-500">From ₱2,000 · 80 pax</p>
                  </div>
                </button>

                <button
                  onClick={() => setActiveTab('venue')}
                  className="bg-white rounded-2xl p-4 border border-stone-200/80 text-left space-y-2 shadow-xs active:scale-[0.98] transition-all"
                >
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                    <UilTennisBall size="18" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#1d1d1f]">Pickleball Court</p>
                    <p className="text-[11px] text-stone-500">₱150/hr · Non-guests</p>
                  </div>
                </button>
              </div>

              {/* Amenities */}
              <div className="space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-stone-400">
                  Amenities Included
                </h2>
                <div className="grid grid-cols-2 gap-2">
                  {AMENITIES.map((item) => (
                    <div
                      key={item}
                      className="flex items-center gap-2 px-3 py-2.5 bg-white rounded-xl border border-stone-200/70 text-xs font-medium text-stone-700"
                    >
                      <UilCheckCircle size="15" className="text-emerald-600 shrink-0" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Property Gallery */}
              <div className="space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-stone-400">
                  Our Place
                </h2>
                <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
                  {GALLERY_IMAGES.map((img) => (
                    <div
                      key={img.label}
                      className="w-44 shrink-0 rounded-2xl overflow-hidden border border-stone-200/80 bg-white"
                    >
                      <img
                        src={img.src}
                        alt={img.label}
                        className="w-full h-28 object-cover"
                      />
                      <p className="px-3 py-2 text-[11px] font-semibold text-stone-700">
                        {img.label}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* VENUE TAB */}
        {activeTab === 'venue' && (
          <motion.div
            key="venue"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="px-5 pt-6 space-y-5"
          >
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#8b7355]">
                Dininggasan Events
              </p>
              <h1 className="text-2xl font-bold tracking-tight mt-0.5">Function Room</h1>
              <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                Air-conditioned riverside venue for seminars, weddings, reunions, and celebrations
                for up to 80 guests. Tables and chairs included.
              </p>
            </div>

            <div className="rounded-3xl overflow-hidden border border-stone-200/80 h-44">
              <img
                src={DININGGASAN_IMAGES.buildingExterior}
                alt="Dininggasan Function Room"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="space-y-3">
              <div className="bg-white rounded-2xl p-4 border border-stone-200/80 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                    <UilSun size="20" />
                  </div>
                  <div>
                    <p className="text-sm font-bold">Morning Session</p>
                    <p className="text-xs text-stone-500">First 3 hrs · Until 5:00 PM · +₱200/hr</p>
                  </div>
                </div>
                <span className="text-sm font-extrabold text-[#1d1d1f]">₱2,000</span>
              </div>

              <div className="bg-white rounded-2xl p-4 border border-stone-200/80 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                    <UilMoon size="20" />
                  </div>
                  <div>
                    <p className="text-sm font-bold">Night Session</p>
                    <p className="text-xs text-stone-500">First 3 hrs · Until 12:00 AM · +₱300/hr</p>
                  </div>
                </div>
                <span className="text-sm font-extrabold text-[#1d1d1f]">₱3,000</span>
              </div>
            </div>

            <div className="space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-stone-400">
                Optional Add-Ons
              </h2>
              <div className="bg-white rounded-2xl p-3.5 border border-stone-200/80 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <UilMusic size="18" className="text-[#8b7355]" />
                  <div>
                    <p className="text-xs font-bold">Sound System</p>
                    <p className="text-[11px] text-stone-500">Full event duration</p>
                  </div>
                </div>
                <span className="text-xs font-bold">₱1,800</span>
              </div>
              <div className="bg-white rounded-2xl p-3.5 border border-stone-200/80 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <UilTennisBall size="18" className="text-emerald-700" />
                  <div>
                    <p className="text-xs font-bold">Pickleball Court</p>
                    <p className="text-[11px] text-stone-500">Non-guests / event add-on</p>
                  </div>
                </div>
                <span className="text-xs font-bold">₱150/hr</span>
              </div>
            </div>

            <button
              onClick={() => navigate('/function-room')}
              className="w-full h-12 rounded-2xl bg-[#8b7355] hover:bg-[#7a6448] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
            >
              Reserve Function Room
              <UilArrowRight size="16" />
            </button>
          </motion.div>
        )}

        {/* BOOKINGS TAB */}
        {activeTab === 'bookings' && (
          <motion.div
            key="bookings"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="px-5 pt-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#8b7355]">
                  Dininggasan
                </p>
                <h1 className="text-2xl font-bold tracking-tight mt-0.5">My Bookings</h1>
              </div>
              {user && (
                <button
                  onClick={() => navigate('/my-bookings')}
                  className="text-xs font-semibold text-[#8b7355] hover:underline"
                >
                  Full View
                </button>
              )}
            </div>

            {!user ? (
              <div className="bg-white rounded-3xl p-6 border border-stone-200/80 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[#1d1d1f] text-white flex items-center justify-center mx-auto">
                  <UilCalendarAlt size="22" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-bold">Sign in to view reservations</h2>
                  <p className="text-xs text-stone-500">
                    Track your Dininggasan stays, upload payment receipts, and access booking QR
                    codes.
                  </p>
                </div>
                <button
                  onClick={login}
                  className="w-full h-11 rounded-xl bg-[#1d1d1f] text-white text-xs font-semibold flex items-center justify-center gap-2"
                >
                  <UilSignInAlt size="16" /> Sign In with Google
                </button>
              </div>
            ) : bookings.length === 0 ? (
              <div className="bg-white rounded-3xl p-6 border border-stone-200/80 text-center space-y-3">
                <p className="text-sm font-semibold text-stone-700">No reservations yet</p>
                <p className="text-xs text-stone-500">
                  Book a riverside room or function room to see your upcoming stays here.
                </p>
                <button
                  onClick={() => {
                    setActiveTab('home');
                    setShowBookingSheet(true);
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#1d1d1f] text-white text-xs font-semibold"
                >
                  Book a Room
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {bookings.map((b) => (
                  <div
                    key={b.id}
                    className="bg-white rounded-2xl p-4 border border-stone-200/80 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold">{b.serviceName || 'Dininggasan Stay'}</p>
                        <p className="text-xs text-stone-500">
                          {b.checkIn && b.checkOut
                            ? `${b.checkIn} → ${b.checkOut}`
                            : b.date || 'Scheduled'}
                          {b.roomNumber ? ` · Room ${b.roomNumber}` : ''}
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-stone-100 text-stone-700 text-[10px] font-bold uppercase">
                        {b.status || 'pending'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-stone-100">
                      <span className="text-sm font-extrabold">
                        ₱{(b.amount || 0).toLocaleString()}
                      </span>
                      <button
                        onClick={() => navigate('/my-bookings')}
                        className="text-xs font-semibold text-[#8b7355] flex items-center gap-1"
                      >
                        Receipt & QR <UilArrowRight size="14" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {/* ACCOUNT TAB */}
        {activeTab === 'account' && (
          <motion.div
            key="account"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="px-5 pt-6 space-y-5"
          >
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#8b7355]">
                Guest Profile
              </p>
              <h1 className="text-2xl font-bold tracking-tight mt-0.5">Account & Info</h1>
            </div>

            <div className="bg-white rounded-3xl p-5 border border-stone-200/80 space-y-4">
              {user ? (
                <>
                  <div>
                    <p className="text-base font-bold">{user.displayName || profile?.name}</p>
                    <p className="text-xs text-stone-500">{user.email}</p>
                  </div>
                  <button
                    onClick={logout}
                    className="w-full h-11 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-semibold flex items-center justify-center gap-2"
                  >
                    <UilSignOutAlt size="16" /> Sign Out
                  </button>
                </>
              ) : (
                <>
                  <p className="text-xs text-stone-500">
                    Sign in to book rooms, upload payment receipts, and manage your Dininggasan
                    reservations.
                  </p>
                  <button
                    onClick={login}
                    className="w-full h-11 rounded-xl bg-[#1d1d1f] text-white text-xs font-semibold flex items-center justify-center gap-2"
                  >
                    <UilSignInAlt size="16" /> Sign In with Google
                  </button>
                </>
              )}
            </div>

            <div className="bg-white rounded-3xl p-5 border border-stone-200/80 space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-stone-400">
                Property Details
              </h2>
              <div className="space-y-2.5 text-xs text-stone-600">
                <p className="flex items-center gap-2.5">
                  <UilMapMarker size="16" className="text-[#8b7355] shrink-0" />
                  <span>Dininggasan Riverside Inn, Catarman, Camiguin</span>
                </p>
                <p className="flex items-center gap-2.5">
                  <UilPhone size="16" className="text-[#8b7355] shrink-0" />
                  <span>{dininggasanData.contact}</span>
                </p>
                <p className="flex items-center gap-2.5">
                  <UilClock size="16" className="text-[#8b7355] shrink-0" />
                  <span>Check-in 2:00 PM · Check-out 12:00 PM</span>
                </p>
              </div>
            </div>

            <button
              onClick={() => navigate('/')}
              className="w-full h-11 rounded-2xl border border-stone-300 bg-white text-stone-700 text-xs font-semibold"
            >
              Open Full Desktop Website
            </button>
          </motion.div>
        )}
      </div>

      {/* Bottom Navigation */}
      {!showOnboarding && !showBookingSheet && (
        <BottomNav activeTab={activeTab} onTabChange={(t) => setActiveTab(t as MobileTab)} />
      )}

      {/* Mobile Room Booking Sheet */}
      <AnimatePresence>
        {showBookingSheet && (
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 260 }}
            className="absolute inset-0 z-40 bg-white flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">Book Dininggasan Room</h2>
                <p className="text-[11px] text-stone-500">
                  ₱{roomPrice.toLocaleString()}/night · Up to 8 guests/room
                </p>
              </div>
              <button
                onClick={resetBookingSheet}
                aria-label="Close booking"
                className="w-9 h-9 rounded-full bg-stone-100 flex items-center justify-center text-stone-600"
              >
                <UilTimes size="18" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
              {createdBooking ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-1">
                    <p className="text-xs font-bold text-emerald-800 uppercase">
                      Reservation Created · Room {createdBooking.roomNumber}
                    </p>
                    <p className="text-lg font-extrabold text-emerald-950">
                      Amount Due Now: ₱{createdBooking.amountDueNow.toLocaleString()}
                    </p>
                    <p className="text-xs text-emerald-700">{createdBooking.paymentLabel}</p>
                  </div>

                  <ReceiptUploadPanel
                    bookingId={createdBooking.id}
                    amount={createdBooking.amountDueNow}
                    serviceName="Dininggasan Room"
                    paymentLabel={createdBooking.paymentLabel}
                    receiptType={createdBooking.paymentOption}
                    showBankDetails
                    onUploaded={() => {
                      toast.success('Receipt uploaded! Awaiting admin verification.');
                      resetBookingSheet();
                      setActiveTab('bookings');
                    }}
                  />
                </div>
              ) : (
                <>
                  {/* Dates */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold uppercase text-stone-400">
                        Check-in
                      </label>
                      <input
                        type="date"
                        value={dayKey(checkIn)}
                        min={dayKey(today)}
                        onChange={(e) => {
                          const d = new Date(`${e.target.value}T14:00:00`);
                          if (!isNaN(d.getTime())) {
                            setCheckIn(d);
                            if (d >= checkOut) {
                              setCheckOut(new Date(d.getTime() + 86400000));
                            }
                          }
                        }}
                        className="w-full px-3 py-2.5 rounded-xl border border-stone-200 text-xs font-semibold"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold uppercase text-stone-400">
                        Check-out
                      </label>
                      <input
                        type="date"
                        value={dayKey(checkOut)}
                        min={dayKey(new Date(checkIn.getTime() + 86400000))}
                        onChange={(e) => {
                          const d = new Date(`${e.target.value}T12:00:00`);
                          if (!isNaN(d.getTime()) && d > checkIn) setCheckOut(d);
                        }}
                        className="w-full px-3 py-2.5 rounded-xl border border-stone-200 text-xs font-semibold"
                      />
                    </div>
                  </div>

                  {/* Bulk Rooms Counter */}
                  <div className="p-3.5 rounded-2xl border border-stone-200 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold">Rooms</p>
                      <p className="text-[11px] text-stone-500">
                        {availableRoomNumbers.length} available · Bulk booking supported
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => setRoomCount((c) => Math.max(1, c - 1))}
                        className="w-8 h-8 rounded-full border border-stone-200 flex items-center justify-center"
                      >
                        <UilMinus size="14" />
                      </button>
                      <span className="text-sm font-bold w-4 text-center">{roomCount}</span>
                      <button
                        onClick={() =>
                          setRoomCount((c) => Math.min(Math.max(1, availableRoomNumbers.length), c + 1))
                        }
                        className="w-8 h-8 rounded-full border border-stone-200 flex items-center justify-center"
                      >
                        <UilPlus size="14" />
                      </button>
                    </div>
                  </div>

                  {/* Guests Counter */}
                  <div className="p-3.5 rounded-2xl border border-stone-200 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <UilUsersAlt size="16" className="text-stone-500" />
                      <div>
                        <p className="text-xs font-bold">Guests</p>
                        <p className="text-[11px] text-stone-500">Max {maxAdults} guests</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => setAdults((a) => Math.max(1, a - 1))}
                        className="w-8 h-8 rounded-full border border-stone-200 flex items-center justify-center"
                      >
                        <UilMinus size="14" />
                      </button>
                      <span className="text-sm font-bold w-4 text-center">{adults}</span>
                      <button
                        onClick={() => setAdults((a) => Math.min(maxAdults, a + 1))}
                        className="w-8 h-8 rounded-full border border-stone-200 flex items-center justify-center"
                      >
                        <UilPlus size="14" />
                      </button>
                    </div>
                  </div>

                  {/* Contact Number */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase text-stone-400">
                      Contact Number
                    </label>
                    <input
                      type="tel"
                      value={contactNumber}
                      onChange={(e) => setContactNumber(e.target.value)}
                      placeholder="e.g. 0917 123 4567"
                      className="w-full px-3.5 py-3 rounded-xl bg-stone-50 border border-stone-200 text-xs font-semibold outline-none focus:border-[#8b7355]"
                    />
                  </div>

                  {/* Payment Option */}
                  <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-3">
                    <div className="flex items-center justify-between text-xs text-stone-500">
                      <span>
                        ₱{roomPrice.toLocaleString()} × {nights} night{nights > 1 ? 's' : ''} ×{' '}
                        {roomCount} room{roomCount > 1 ? 's' : ''}
                      </span>
                      <span className="font-bold text-[#1d1d1f]">
                        ₱{roomTotal.toLocaleString()}
                      </span>
                    </div>

                    {dpInfo.allowed && (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => setPaymentOption('downpayment')}
                          className={`p-3 rounded-xl border text-left transition-all ${
                            effectivePayOption === 'downpayment'
                              ? 'border-[#8b7355] bg-[#8b7355]/10'
                              : 'border-stone-200 bg-white'
                          }`}
                        >
                          <p className="text-xs font-bold">{dpInfo.label}</p>
                          <p className="text-xs text-stone-600">
                            ₱{dpInfo.amount.toLocaleString()} now
                          </p>
                        </button>
                        <button
                          onClick={() => setPaymentOption('full')}
                          className={`p-3 rounded-xl border text-left transition-all ${
                            effectivePayOption === 'full'
                              ? 'border-[#8b7355] bg-[#8b7355]/10'
                              : 'border-stone-200 bg-white'
                          }`}
                        >
                          <p className="text-xs font-bold">Pay in Full</p>
                          <p className="text-xs text-stone-600">
                            ₱{roomTotal.toLocaleString()} now
                          </p>
                        </button>
                      </div>
                    )}

                    {balanceOnArrival > 0 && (
                      <p className="text-[11px] text-stone-500">
                        Remaining balance on arrival: ₱{balanceOnArrival.toLocaleString()}
                      </p>
                    )}
                  </div>

                  <button
                    onClick={handleBookRoom}
                    disabled={submitting || availableRoomNumbers.length < roomCount}
                    className="w-full h-12 rounded-2xl bg-[#1d1d1f] text-white font-semibold text-sm disabled:opacity-50"
                  >
                    {submitting
                      ? 'Creating Reservation...'
                      : `Confirm & Pay ₱${amountDueNow.toLocaleString()}`}
                  </button>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  if (isDesktop) {
    return (
      <div className="min-h-screen bg-stone-100 flex items-center justify-center p-6">
        <div className="w-[390px] h-[844px] rounded-[3rem] overflow-hidden shadow-2xl border-[10px] border-[#1d1d1f] bg-white">
          {appShell}
        </div>
      </div>
    );
  }

  return <div className="h-[100dvh] w-full overflow-hidden">{appShell}</div>;
}
