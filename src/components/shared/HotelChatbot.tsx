import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useLocation, useNavigate } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  MessageCircle,
  X,
  Send,
  Calculator,
  Sparkles,
  BedDouble,
  Building2,
  Calendar,
  Users,
  RotateCcw,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Clock,
  Volume2,
  Trophy,
  Minus,
  Plus,
} from 'lucide-react';
import { db } from '../../firebase';
import { DININGGASAN_BUSINESS_ID } from '../../data/dininggasanData';
import { dayKey, subscribeOccupancy } from '../../lib/roomAssignment';
import {
  askHotelChatbot,
  addDaysIso,
  buildHotelContext,
  calculateFunctionRoomQuote,
  calculateHotelRoomRate,
  calculatePickleballQuote,
  checkHotelRoomAvailability,
  formatPeso,
  type ChatAction,
  type ChatCard,
  type HotelLiveContext,
  type OccupancyRecord,
} from '../../lib/hotelChatbotService';
import type { Business } from '../../types';

interface UIMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  cards?: ChatCard[];
  actions?: ChatAction[];
  timestamp: string;
}

const QUICK_PROMPTS = [
  'How many rooms are available tomorrow?',
  'Calculate rate for 2 nights, 6 guests',
  'Function room night session 5 hrs with sound system',
  'Check-in time, amenities & payment details',
];

function nowTimeLabel() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Lightweight safe rich-text renderer supporting **bold** and bullet lines without HTML injection.
 */
function RichMessageText({ text }: { text: string }) {
  const lines = text.split('\n');

  const renderInline = (line: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong key={i} className="font-semibold text-[#1d1d1f]">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <React.Fragment key={i}>{part}</React.Fragment>;
    });
  };

  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed">
      {lines.map((rawLine, idx) => {
        const trimmed = rawLine.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        const isBullet = /^[•\-*]\s+/.test(trimmed);
        if (isBullet) {
          const content = trimmed.replace(/^[•\-*]\s+/, '');
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#8b7355] shrink-0" />
              <span className="flex-1">{renderInline(content)}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInline(rawLine)}</p>;
      })}
    </div>
  );
}

function ChatCardRenderer({ card }: { card: ChatCard }) {
  if (card.kind === 'availability') {
    const d = card.data;
    const isSoldOut = d.availableCount === 0;
    return (
      <div className="mt-2.5 rounded-xl border border-[#e8e8ed] bg-[#fafafa] p-3 text-xs">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="font-bold text-[#1d1d1f] flex items-center gap-1.5">
            <BedDouble className="w-3.5 h-3.5 text-[#8b7355]" />
            Live Room Availability
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              isSoldOut
                ? 'bg-red-100 text-red-700'
                : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            {d.availableCount} / {d.totalRooms} free
          </span>
        </div>
        <p className="text-[11px] text-[#6e6e73] mb-2">
          {d.checkIn} → {d.checkOut} ({d.nights} night{d.nights > 1 ? 's' : ''})
        </p>
        {d.availableRoomNumbers.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-2">
            {d.availableRoomNumbers.map(num => (
              <span
                key={num}
                className="px-1.5 py-0.5 rounded bg-white border border-[#e8e8ed] font-mono text-[10px] font-semibold text-[#1d1d1f]"
              >
                #{num}
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between text-[10px] text-[#6e6e73] pt-1.5 border-t border-[#e8e8ed]">
          <span>Booked: {d.bookedCount} · Pending: {d.pendingCount}</span>
          <span>Max {d.maxGuestsAvailable} guests</span>
        </div>
      </div>
    );
  }

  if (card.kind === 'room_rate') {
    const d = card.data;
    return (
      <div className="mt-2.5 rounded-xl border border-[#8b7355]/25 bg-[#fafafa] p-3 text-xs space-y-1.5">
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#e8e8ed]">
          <span className="font-bold text-[#1d1d1f] flex items-center gap-1.5">
            <Calculator className="w-3.5 h-3.5 text-[#8b7355]" />
            Room Rate Estimate
          </span>
          <span className="text-[11px] text-[#6e6e73]">
            {d.roomCount} rm · {d.nights} nt{d.nights > 1 ? 's' : ''} · {d.guests} pax
          </span>
        </div>
        <div className="flex justify-between text-[#6e6e73]">
          <span>{formatPeso(d.nightlyRate)} × {d.nights} night(s) × {d.roomCount} room(s)</span>
          <span className="font-semibold text-[#1d1d1f]">{formatPeso(d.subtotal)}</span>
        </div>
        {d.downpaymentAllowed && (
          <>
            <div className="flex justify-between text-[#8b7355] font-semibold">
              <span>{d.downpaymentLabel} (Due Now)</span>
              <span>{formatPeso(d.downpaymentAmount)}</span>
            </div>
            <div className="flex justify-between text-[#6e6e73] text-[11px]">
              <span>Balance on Arrival</span>
              <span>{formatPeso(d.balanceOnArrival)}</span>
            </div>
          </>
        )}
        {d.availability && (
          <div className="pt-1.5 border-t border-[#e8e8ed] flex items-center justify-between text-[11px]">
            <span className="text-[#6e6e73]">{d.availability.checkIn} → {d.availability.checkOut}</span>
            <span className={`font-bold ${d.availability.availableCount >= d.roomCount ? 'text-emerald-700' : 'text-red-600'}`}>
              {d.availability.availableCount} room(s) available
            </span>
          </div>
        )}
        {d.capacityWarning && (
          <div className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-amber-50 border border-amber-200 p-2 text-[11px] text-amber-900">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
            <span>{d.capacityWarning}</span>
          </div>
        )}
      </div>
    );
  }

  if (card.kind === 'function_room_rate') {
    const d = card.data;
    return (
      <div className="mt-2.5 rounded-xl border border-[#8b7355]/25 bg-[#fafafa] p-3 text-xs space-y-1.5">
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#e8e8ed]">
          <span className="font-bold text-[#1d1d1f] flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-[#8b7355]" />
            {d.sessionLabel} Quote
          </span>
          <span className="text-[11px] text-[#6e6e73]">{d.durationHours} hr(s)</span>
        </div>
        <div className="flex justify-between text-[#6e6e73]">
          <span>Base Rate ({d.baseHours} hrs)</span>
          <span className="font-medium text-[#1d1d1f]">{formatPeso(d.baseCost)}</span>
        </div>
        {d.extraHours > 0 && (
          <div className="flex justify-between text-[#6e6e73]">
            <span>Extra {d.extraHours} hr × {formatPeso(d.succeedingRate)}</span>
            <span className="font-medium text-[#1d1d1f]">{formatPeso(d.extraCost)}</span>
          </div>
        )}
        {d.includeSoundSystem && (
          <div className="flex justify-between text-[#6e6e73]">
            <span>Sound System (flat)</span>
            <span className="font-medium text-[#1d1d1f]">{formatPeso(d.soundSystemCost)}</span>
          </div>
        )}
        {d.pickleballHours > 0 && (
          <div className="flex justify-between text-[#6e6e73]">
            <span>Pickleball ({d.pickleballHours} hr)</span>
            <span className="font-medium text-[#1d1d1f]">{formatPeso(d.pickleballCost)}</span>
          </div>
        )}
        <div className="flex justify-between pt-1.5 border-t border-[#e8e8ed] font-bold text-[#1d1d1f]">
          <span>Grand Total</span>
          <span>{formatPeso(d.grandTotal)}</span>
        </div>
        {d.downpaymentAllowed && (
          <div className="flex justify-between text-[11px] text-[#8b7355] font-semibold">
            <span>{d.downpaymentLabel}</span>
            <span>{formatPeso(d.downpaymentAmount)}</span>
          </div>
        )}
      </div>
    );
  }

  const d = card.data;
  return (
    <div className="mt-2.5 rounded-xl border border-[#e8e8ed] bg-[#fafafa] p-3 text-xs space-y-1">
      <div className="flex items-center justify-between">
        <span className="font-bold text-[#1d1d1f] flex items-center gap-1.5">
          <Trophy className="w-3.5 h-3.5 text-[#8b7355]" />
          Pickleball Court
        </span>
        <span className={`font-bold ${d.total === 0 ? 'text-emerald-700' : 'text-[#1d1d1f]'}`}>
          {d.total === 0 ? 'FREE' : formatPeso(d.total)}
        </span>
      </div>
      <p className="text-[11px] text-[#6e6e73]">
        {d.isHotelGuest ? 'Registered Room Guest' : `Non-Guest · ${d.hours} hr(s) × ${formatPeso(d.hourlyRate)}/hr`}
      </p>
      <p className="text-[10px] text-[#6e6e73]">Hours: {d.courtHours}</p>
    </div>
  );
}

export default function HotelChatbot() {
  const navigate = useNavigate();
  const location = useLocation();

  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'calculator'>('chat');

  // Live hotel state from Firestore (public-read collections)
  const [businessDoc, setBusinessDoc] = useState<(Partial<Business> & { downpaymentPolicy?: any }) | null>(null);
  const [occupancy, setOccupancy] = useState<OccupancyRecord[]>([]);

  useEffect(() => {
    const unsubBiz = onSnapshot(
      doc(db, 'businesses', DININGGASAN_BUSINESS_ID),
      snap => {
        if (snap.exists()) setBusinessDoc(snap.data() as any);
      },
      () => {},
    );
    const unsubOcc = subscribeOccupancy(rows => setOccupancy(rows));
    return () => {
      unsubBiz();
      unsubOcc();
    };
  }, []);

  const hotelCtx: HotelLiveContext = useMemo(
    () => buildHotelContext(businessDoc, occupancy),
    [businessDoc, occupancy],
  );

  // Live availability for tonight (shown subtly in header)
  const tonightAvailability = useMemo(() => {
    const todayIso = dayKey(new Date());
    return checkHotelRoomAvailability(hotelCtx, todayIso, addDaysIso(todayIso, 1));
  }, [hotelCtx]);

  // Chat state
  const createWelcomeMessage = (): UIMessage => ({
    id: 'welcome',
    role: 'assistant',
    text: `Hello! I'm the **${hotelCtx.businessName}** AI Concierge. I answer questions exclusively about our hotel — including live room availability, stay & function room rate calculations, pickleball court access, amenities, and booking/payment details.\n\nHow can I assist you today?`,
    timestamp: nowTimeLabel(),
  });

  const [messages, setMessages] = useState<UIMessage[]>(() => [createWelcomeMessage()]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && activeTab === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isSending, isOpen, activeTab]);

  useEffect(() => {
    if (isOpen && activeTab === 'chat') {
      setTimeout(() => inputRef.current?.focus(), 180);
    }
  }, [isOpen, activeTab]);

  // Interactive Rate Calculator state
  const todayIso = dayKey(new Date());
  const tomorrowIso = addDaysIso(todayIso, 1);
  const dayAfterIso = addDaysIso(todayIso, 2);

  const [calcMode, setCalcMode] = useState<'room' | 'function' | 'pickleball'>('room');
  const [calcCheckIn, setCalcCheckIn] = useState(tomorrowIso);
  const [calcCheckOut, setCalcCheckOut] = useState(dayAfterIso);
  const [calcRooms, setCalcRooms] = useState(1);
  const [calcGuests, setCalcGuests] = useState(2);

  const [calcSession, setCalcSession] = useState<'morning' | 'night'>('morning');
  const [calcDuration, setCalcDuration] = useState(3);
  const [calcSound, setCalcSound] = useState(false);
  const [calcPickleAddonHrs, setCalcPickleAddonHrs] = useState(0);

  const [calcIsGuest, setCalcIsGuest] = useState(false);
  const [calcPickleHours, setCalcPickleHours] = useState(2);

  const liveRoomQuote = useMemo(
    () =>
      calculateHotelRoomRate(hotelCtx, {
        checkIn: calcCheckIn,
        checkOut: calcCheckOut,
        roomCount: calcRooms,
        guests: calcGuests,
      }),
    [hotelCtx, calcCheckIn, calcCheckOut, calcRooms, calcGuests],
  );

  const liveFunctionQuote = useMemo(
    () =>
      calculateFunctionRoomQuote(hotelCtx, {
        session: calcSession,
        durationHours: calcDuration,
        includeSoundSystem: calcSound,
        pickleballHours: calcPickleAddonHrs,
      }),
    [hotelCtx, calcSession, calcDuration, calcSound, calcPickleAddonHrs],
  );

  const livePickleQuote = useMemo(
    () =>
      calculatePickleballQuote(hotelCtx, {
        isHotelGuest: calcIsGuest,
        hours: calcPickleHours,
      }),
    [hotelCtx, calcIsGuest, calcPickleHours],
  );

  const handleAction = (target: ChatAction['target']) => {
    if (target === 'open-calculator') {
      setActiveTab('calculator');
      return;
    }
    if (target === 'book-function-room') {
      setIsOpen(false);
      navigate('/function-room');
      return;
    }
    if (target === 'book-room') {
      setIsOpen(false);
      if (location.pathname !== '/') {
        navigate('/');
        setTimeout(() => document.getElementById('rooms')?.scrollIntoView({ behavior: 'smooth' }), 220);
      } else {
        document.getElementById('rooms')?.scrollIntoView({ behavior: 'smooth' });
      }
    }
  };

  const handleSend = async (customText?: string) => {
    const queryText = (customText ?? input).trim();
    if (!queryText || isSending) return;

    const userMsg: UIMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: queryText,
      timestamp: nowTimeLabel(),
    };

    const historyTurns = messages
      .filter(m => m.id !== 'welcome')
      .map(m => ({ role: m.role, text: m.text }));

    setMessages(prev => [...prev, userMsg]);
    if (!customText) setInput('');
    setIsSending(true);
    setActiveTab('chat');

    try {
      const reply = await askHotelChatbot(historyTurns, queryText, hotelCtx);
      const botMsg: UIMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: reply.text,
        cards: reply.cards,
        actions: reply.actions,
        timestamp: nowTimeLabel(),
      };
      setMessages(prev => [...prev, botMsg]);
    } catch {
      setMessages(prev => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: `Sorry, I couldn't process that right now. You can use the **Calculator** tab above for instant Dininggasan room & function room rates, or call our front desk at **${hotelCtx.phone}**.`,
          actions: [{ label: 'Open Rate Calculator', target: 'open-calculator' }],
          timestamp: nowTimeLabel(),
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleResetChat = () => {
    setMessages([createWelcomeMessage()]);
    setInput('');
  };

  const handleAskAboutCalcQuote = () => {
    if (calcMode === 'room') {
      handleSend(
        `Can you confirm availability and rates for ${calcRooms} room(s) for ${calcGuests} guests from ${calcCheckIn} to ${calcCheckOut}?`,
      );
    } else if (calcMode === 'function') {
      handleSend(
        `Please summarize my Function Room ${calcSession} session quote for ${calcDuration} hours${calcSound ? ' with sound system' : ''}${calcPickleAddonHrs > 0 ? ` and ${calcPickleAddonHrs} hours of pickleball` : ''}, including payment instructions.`,
      );
    } else {
      handleSend(
        `Tell me about the Pickleball Court rate for ${calcPickleHours} hour(s) as a ${calcIsGuest ? 'registered hotel guest' : 'non-guest'}.`,
      );
    }
  };

  return (
    <>
      {/* Floating Launcher */}
      <AnimatePresence>
        {!isOpen && (
          <motion.button
            initial={{ opacity: 0, scale: 0.85, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.85, y: 12 }}
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => setIsOpen(true)}
            aria-label="Open Dininggasan Hotel Concierge"
            className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 pl-3.5 pr-5 py-2.5 rounded-full bg-[#1C1B19]/95 backdrop-blur-xl text-[#FAF8F4] shadow-2xl shadow-black/30 border border-[#C7B293]/35 hover:bg-[#1C1B19] hover:border-[#C7B293]/70 transition-all cursor-pointer"
          >
            <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#8B7355] to-[#B0956E] text-white shrink-0">
              <MessageCircle className="w-4 h-4" />
              <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400 border border-[#1C1B19]" />
              </span>
            </span>
            <div className="text-left leading-tight">
              <span className="block font-montserrat text-[10px] font-semibold uppercase tracking-[0.18em] text-[#FAF8F4]">
                Concierge
              </span>
              <span className="block text-[10px] text-[#E4D5BE]/85 font-medium">
                Live Rooms &amp; Rates
              </span>
            </div>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Chat & Rate Calculator Drawer */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-[415px] h-[82vh] sm:h-[625px] max-h-[calc(100vh-2rem)] z-50 flex flex-col rounded-3xl bg-[#FAF8F4] shadow-2xl shadow-black/30 border border-[#E6DFD3] overflow-hidden"
          >
            {/* Header */}
            <div className="bg-[#141311] text-[#FAF8F4] px-4 pt-4 pb-3 shrink-0">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#8B7355] to-[#B0956E] flex items-center justify-center shrink-0 shadow-md">
                    <Sparkles className="w-4 h-4 text-white" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-editorial text-lg font-medium text-[#FAF8F4] leading-tight truncate">
                      Dininggasan Concierge
                    </h3>
                    <div className="flex items-center gap-1.5 text-[10px] text-[#E4D5BE]/80">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
                      <span>
                        {tonightAvailability.availableCount}/{hotelCtx.roomCount} rooms free tonight · Hotel Q&amp;A only
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {activeTab === 'chat' && (
                    <button
                      onClick={handleResetChat}
                      title="Reset conversation"
                      aria-label="Reset conversation"
                      className="p-2 rounded-full text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    onClick={() => setIsOpen(false)}
                    title="Close concierge"
                    aria-label="Close concierge"
                    className="p-2 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Segmented Mode Toggle */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/10">
                <button
                  onClick={() => setActiveTab('chat')}
                  className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    activeTab === 'chat'
                      ? 'bg-white text-[#1d1d1f] shadow-sm'
                      : 'text-white/75 hover:text-white'
                  }`}
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  AI Hotel Chat
                </button>
                <button
                  onClick={() => setActiveTab('calculator')}
                  className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    activeTab === 'calculator'
                      ? 'bg-white text-[#1d1d1f] shadow-sm'
                      : 'text-white/75 hover:text-white'
                  }`}
                >
                  <Calculator className="w-3.5 h-3.5" />
                  Rate Calculator
                </button>
              </div>
            </div>

            {/* BODY: AI CHAT */}
            {activeTab === 'chat' ? (
              <>
                <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5 bg-[#fafafa]">
                  {messages.map(msg => {
                    const isUser = msg.role === 'user';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 shadow-sm ${
                            isUser
                              ? 'bg-[#1d1d1f] text-white rounded-br-md'
                              : 'bg-white text-[#3a3a3c] border border-[#e8e8ed] rounded-bl-md'
                          }`}
                        >
                          {isUser ? (
                            <p className="text-[13px] leading-relaxed">{msg.text}</p>
                          ) : (
                            <RichMessageText text={msg.text} />
                          )}

                          {!isUser && msg.cards && msg.cards.length > 0 && (
                            <div>
                              {msg.cards.map((card, i) => (
                                <ChatCardRenderer key={i} card={card} />
                              ))}
                            </div>
                          )}

                          {!isUser && msg.actions && msg.actions.length > 0 && (
                            <div className="mt-2.5 pt-2 border-t border-[#e8e8ed] flex flex-wrap gap-1.5">
                              {msg.actions.map((action, i) => (
                                <button
                                  key={i}
                                  onClick={() => handleAction(action.target)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#8b7355]/10 hover:bg-[#8b7355] text-[#8b7355] hover:text-white text-[11px] font-semibold transition-colors cursor-pointer"
                                >
                                  <span>{action.label}</span>
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        <span className="text-[10px] text-[#86868b] mt-1 px-1">
                          {msg.timestamp}
                        </span>
                      </div>
                    );
                  })}

                  {/* Quick Prompt Chips (shown when conversation is fresh) */}
                  {messages.length <= 1 && !isSending && (
                    <div className="pt-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#86868b] mb-2 px-0.5">
                        Try asking
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_PROMPTS.map((q, idx) => (
                          <button
                            key={idx}
                            onClick={() => handleSend(q)}
                            className="text-left text-[11px] font-medium px-3 py-1.5 rounded-xl bg-white border border-[#e8e8ed] text-[#1d1d1f] hover:border-[#8b7355] hover:text-[#8b7355] transition-colors shadow-xs cursor-pointer"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Typing Indicator */}
                  {isSending && (
                    <div className="flex items-start">
                      <div className="bg-white border border-[#e8e8ed] rounded-2xl rounded-bl-md px-4 py-3 shadow-sm flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#8b7355] animate-bounce [animation-delay:-0.2s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-[#8b7355] animate-bounce [animation-delay:-0.1s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-[#8b7355] animate-bounce" />
                      </div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Input Footer */}
                <form
                  onSubmit={e => {
                    e.preventDefault();
                    handleSend();
                  }}
                  className="p-3 bg-white border-t border-[#e8e8ed] shrink-0"
                >
                  <div className="flex items-center gap-2 bg-[#f5f5f7] rounded-2xl pl-3.5 pr-1.5 py-1.5 border border-transparent focus-within:border-[#8b7355] focus-within:bg-white transition-all">
                    <input
                      ref={inputRef}
                      type="text"
                      value={input}
                      onChange={e => setInput(e.target.value)}
                      placeholder="Ask about rooms, rates, dates..."
                      disabled={isSending}
                      className="flex-1 bg-transparent text-[13px] text-[#1d1d1f] placeholder:text-[#86868b] outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!input.trim() || isSending}
                      aria-label="Send message"
                      className="w-8 h-8 rounded-xl bg-[#8b7355] hover:bg-[#725e45] disabled:opacity-40 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-[10px] text-center text-[#86868b] mt-1.5">
                    Answers Dininggasan hotel questions only · Live availability & rates
                  </p>
                </form>
              </>
            ) : (
              /* BODY: INTERACTIVE RATE CALCULATOR */
              <div className="flex-1 overflow-y-auto p-4 bg-[#fafafa] space-y-4">
                {/* Service sub-tabs */}
                <div className="grid grid-cols-3 gap-1.5 bg-white p-1 rounded-xl border border-[#e8e8ed]">
                  <button
                    onClick={() => setCalcMode('room')}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                      calcMode === 'room'
                        ? 'bg-[#8b7355] text-white'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    <BedDouble className="w-3.5 h-3.5" />
                    Rooms
                  </button>
                  <button
                    onClick={() => setCalcMode('function')}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                      calcMode === 'function'
                        ? 'bg-[#8b7355] text-white'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    Function
                  </button>
                  <button
                    onClick={() => setCalcMode('pickleball')}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                      calcMode === 'pickleball'
                        ? 'bg-[#8b7355] text-white'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    Pickleball
                  </button>
                </div>

                {/* ROOMS CALCULATOR */}
                {calcMode === 'room' && (
                  <div className="space-y-3">
                    <div className="bg-white rounded-2xl border border-[#e8e8ed] p-3.5 space-y-3">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="text-[10px] font-bold uppercase tracking-wider text-[#6e6e73] mb-1 flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-[#8b7355]" />
                            Check-in
                          </label>
                          <input
                            type="date"
                            min={todayIso}
                            value={calcCheckIn}
                            onChange={e => {
                              const nextIn = e.target.value;
                              if (!nextIn) return;
                              setCalcCheckIn(nextIn);
                              if (calcCheckOut <= nextIn) {
                                setCalcCheckOut(addDaysIso(nextIn, 1));
                              }
                            }}
                            className="w-full px-2.5 py-2 rounded-xl bg-[#f5f5f7] border border-[#e8e8ed] text-xs font-semibold text-[#1d1d1f] outline-none focus:border-[#8b7355]"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold uppercase tracking-wider text-[#6e6e73] mb-1 flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-[#8b7355]" />
                            Check-out
                          </label>
                          <input
                            type="date"
                            min={addDaysIso(calcCheckIn, 1)}
                            value={calcCheckOut}
                            onChange={e => {
                              const nextOut = e.target.value;
                              if (!nextOut) return;
                              setCalcCheckOut(nextOut > calcCheckIn ? nextOut : addDaysIso(calcCheckIn, 1));
                            }}
                            className="w-full px-2.5 py-2 rounded-xl bg-[#f5f5f7] border border-[#e8e8ed] text-xs font-semibold text-[#1d1d1f] outline-none focus:border-[#8b7355]"
                          />
                        </div>
                      </div>

                      {/* Live Availability Status Bar */}
                      {liveRoomQuote.availability && (
                        <div
                          className={`flex items-center justify-between px-3 py-2 rounded-xl text-[11px] font-semibold ${
                            liveRoomQuote.availability.availableCount >= calcRooms
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200/70'
                              : 'bg-red-50 text-red-700 border border-red-200/70'
                          }`}
                        >
                          <span className="flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            {liveRoomQuote.availability.availableCount} of {hotelCtx.roomCount} rooms available
                          </span>
                          <span>
                            {liveRoomQuote.nights} night{liveRoomQuote.nights > 1 ? 's' : ''}
                          </span>
                        </div>
                      )}

                      {/* Steppers */}
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="p-2.5 rounded-xl bg-[#fafafa] border border-[#e8e8ed]">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#6e6e73] block mb-1.5">
                            Rooms
                          </span>
                          <div className="flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() => setCalcRooms(r => Math.max(1, r - 1))}
                              className="w-7 h-7 rounded-lg bg-white border border-[#e8e8ed] flex items-center justify-center text-[#1d1d1f] hover:bg-[#f5f5f7] cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-sm font-bold text-[#1d1d1f]">{calcRooms}</span>
                            <button
                              type="button"
                              onClick={() => setCalcRooms(r => Math.min(hotelCtx.roomCount, r + 1))}
                              className="w-7 h-7 rounded-lg bg-white border border-[#e8e8ed] flex items-center justify-center text-[#1d1d1f] hover:bg-[#f5f5f7] cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="p-2.5 rounded-xl bg-[#fafafa] border border-[#e8e8ed]">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#6e6e73] mb-1.5 flex items-center gap-1">
                            <Users className="w-3 h-3 text-[#8b7355]" />
                            Guests
                          </span>
                          <div className="flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() => setCalcGuests(g => Math.max(1, g - 1))}
                              className="w-7 h-7 rounded-lg bg-white border border-[#e8e8ed] flex items-center justify-center text-[#1d1d1f] hover:bg-[#f5f5f7] cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-sm font-bold text-[#1d1d1f]">{calcGuests}</span>
                            <button
                              type="button"
                              onClick={() => setCalcGuests(g => Math.min(hotelCtx.roomCount * hotelCtx.maxGuestsPerRoom, g + 1))}
                              className="w-7 h-7 rounded-lg bg-white border border-[#e8e8ed] flex items-center justify-center text-[#1d1d1f] hover:bg-[#f5f5f7] cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {liveRoomQuote.capacityWarning && (
                        <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-900 space-y-1.5">
                          <div className="flex items-start gap-1.5">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                            <span>{liveRoomQuote.capacityWarning}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setCalcRooms(Math.min(hotelCtx.roomCount, liveRoomQuote.recommendedRoomCount))}
                            className="text-[11px] font-bold text-[#8b7355] hover:underline cursor-pointer"
                          >
                            Set to {liveRoomQuote.recommendedRoomCount} room(s) →
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Room Breakdown Card */}
                    <div className="bg-white rounded-2xl border border-[#8b7355]/25 p-4 space-y-2 text-xs">
                      <div className="flex justify-between text-[#6e6e73]">
                        <span>
                          {formatPeso(liveRoomQuote.nightlyRate)} × {liveRoomQuote.nights} night(s) × {liveRoomQuote.roomCount} room(s)
                        </span>
                        <span className="font-semibold text-[#1d1d1f]">{formatPeso(liveRoomQuote.subtotal)}</span>
                      </div>
                      <div className="flex justify-between items-baseline pt-2 border-t border-[#e8e8ed]">
                        <span className="font-bold text-[#1d1d1f]">Estimated Total</span>
                        <span className="text-lg font-bold text-[#1d1d1f]">{formatPeso(liveRoomQuote.subtotal)}</span>
                      </div>
                      {liveRoomQuote.downpaymentAllowed && (
                        <div className="pt-1 space-y-1 text-[11px]">
                          <div className="flex justify-between text-[#8b7355] font-semibold">
                            <span>{liveRoomQuote.downpaymentLabel} (Due Now)</span>
                            <span>{formatPeso(liveRoomQuote.downpaymentAmount)}</span>
                          </div>
                          <div className="flex justify-between text-[#6e6e73]">
                            <span>Balance on Arrival</span>
                            <span>{formatPeso(liveRoomQuote.balanceOnArrival)}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* FUNCTION ROOM CALCULATOR */}
                {calcMode === 'function' && (
                  <div className="space-y-3">
                    <div className="bg-white rounded-2xl border border-[#e8e8ed] p-3.5 space-y-3">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#6e6e73] block mb-1.5">
                          Session Type
                        </span>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setCalcSession('morning')}
                            className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                              calcSession === 'morning'
                                ? 'border-[#8b7355] bg-[#8b7355]/8'
                                : 'border-[#e8e8ed] bg-[#fafafa]'
                            }`}
                          >
                            <p className="text-xs font-bold text-[#1d1d1f]">Morning</p>
                            <p className="text-[10px] text-[#6e6e73]">
                              {formatPeso(hotelCtx.functionRoom.morning.basePrice)}/3h · +{formatPeso(hotelCtx.functionRoom.morning.succeedingRate)}/h
                            </p>
                            <p className="text-[10px] text-[#8b7355] font-medium">
                              Ends by {hotelCtx.functionRoom.morning.endTimeLabel}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => setCalcSession('night')}
                            className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                              calcSession === 'night'
                                ? 'border-[#8b7355] bg-[#8b7355]/8'
                                : 'border-[#e8e8ed] bg-[#fafafa]'
                            }`}
                          >
                            <p className="text-xs font-bold text-[#1d1d1f]">Night</p>
                            <p className="text-[10px] text-[#6e6e73]">
                              {formatPeso(hotelCtx.functionRoom.night.basePrice)}/3h · +{formatPeso(hotelCtx.functionRoom.night.succeedingRate)}/h
                            </p>
                            <p className="text-[10px] text-[#8b7355] font-medium">
                              Until {hotelCtx.functionRoom.night.endTimeLabel}
                            </p>
                          </button>
                        </div>
                      </div>

                      {/* Duration */}
                      <div className="p-2.5 rounded-xl bg-[#fafafa] border border-[#e8e8ed] flex items-center justify-between">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#6e6e73] flex items-center gap-1">
                            <Clock className="w-3 h-3 text-[#8b7355]" />
                            Duration (Hours)
                          </span>
                          <span className="text-[10px] text-[#6e6e73]">
                            Base covers first {liveFunctionQuote.baseHours} hrs
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => setCalcDuration(h => Math.max(3, h - 1))}
                            className="w-7 h-7 rounded-lg bg-white border border-[#e8e8ed] flex items-center justify-center text-[#1d1d1f] cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-sm font-bold text-[#1d1d1f] w-6 text-center">{calcDuration}h</span>
                          <button
                            type="button"
                            onClick={() => setCalcDuration(h => Math.min(10, h + 1))}
                            className="w-7 h-7 rounded-lg bg-white border border-[#e8e8ed] flex items-center justify-center text-[#1d1d1f] cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Add-ons */}
                      <div className="space-y-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#6e6e73] block">
                          Optional Add-ons
                        </span>
                        <button
                          type="button"
                          onClick={() => setCalcSound(s => !s)}
                          className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-xs transition-all cursor-pointer ${
                            calcSound
                              ? 'border-[#8b7355] bg-[#8b7355]/8 text-[#1d1d1f]'
                              : 'border-[#e8e8ed] bg-[#fafafa] text-[#6e6e73]'
                          }`}
                        >
                          <span className="flex items-center gap-2 font-semibold">
                            <Volume2 className="w-3.5 h-3.5 text-[#8b7355]" />
                            Sound System (whole duration)
                          </span>
                          <span className="font-bold">+{formatPeso(hotelCtx.functionRoom.soundSystemPrice)}</span>
                        </button>

                        <div className="flex items-center justify-between p-2.5 rounded-xl border border-[#e8e8ed] bg-[#fafafa] text-xs">
                          <div>
                            <p className="font-semibold text-[#1d1d1f]">Pickleball Add-on</p>
                            <p className="text-[10px] text-[#6e6e73]">
                              +{formatPeso(hotelCtx.functionRoom.pickleballAddonRate)}/hr
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setCalcPickleAddonHrs(h => Math.max(0, h - 1))}
                              className="w-7 h-7 rounded-lg bg-white border border-[#e8e8ed] flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-xs font-bold w-6 text-center">{calcPickleAddonHrs}h</span>
                            <button
                              type="button"
                              onClick={() => setCalcPickleAddonHrs(h => Math.min(8, h + 1))}
                              className="w-7 h-7 rounded-lg bg-white border border-[#e8e8ed] flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Function Room Breakdown */}
                    <div className="bg-white rounded-2xl border border-[#8b7355]/25 p-4 space-y-1.5 text-xs">
                      <div className="flex justify-between text-[#6e6e73]">
                        <span>{liveFunctionQuote.sessionLabel} Base ({liveFunctionQuote.baseHours} hrs)</span>
                        <span className="font-medium text-[#1d1d1f]">{formatPeso(liveFunctionQuote.baseCost)}</span>
                      </div>
                      {liveFunctionQuote.extraHours > 0 && (
                        <div className="flex justify-between text-[#6e6e73]">
                          <span>Succeeding ({liveFunctionQuote.extraHours} hr × {formatPeso(liveFunctionQuote.succeedingRate)})</span>
                          <span className="font-medium text-[#1d1d1f]">{formatPeso(liveFunctionQuote.extraCost)}</span>
                        </div>
                      )}
                      {liveFunctionQuote.includeSoundSystem && (
                        <div className="flex justify-between text-[#6e6e73]">
                          <span>Sound System</span>
                          <span className="font-medium text-[#1d1d1f]">{formatPeso(liveFunctionQuote.soundSystemCost)}</span>
                        </div>
                      )}
                      {liveFunctionQuote.pickleballHours > 0 && (
                        <div className="flex justify-between text-[#6e6e73]">
                          <span>Pickleball ({liveFunctionQuote.pickleballHours} hr)</span>
                          <span className="font-medium text-[#1d1d1f]">{formatPeso(liveFunctionQuote.pickleballCost)}</span>
                        </div>
                      )}
                      <div className="flex justify-between items-baseline pt-2 border-t border-[#e8e8ed]">
                        <span className="font-bold text-[#1d1d1f]">Grand Total</span>
                        <span className="text-lg font-bold text-[#1d1d1f]">{formatPeso(liveFunctionQuote.grandTotal)}</span>
                      </div>
                      {liveFunctionQuote.downpaymentAllowed && (
                        <div className="flex justify-between text-[11px] text-[#8b7355] font-semibold">
                          <span>{liveFunctionQuote.downpaymentLabel}</span>
                          <span>{formatPeso(liveFunctionQuote.downpaymentAmount)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* PICKLEBALL CALCULATOR */}
                {calcMode === 'pickleball' && (
                  <div className="space-y-3">
                    <div className="bg-white rounded-2xl border border-[#e8e8ed] p-3.5 space-y-3">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#6e6e73] block mb-1.5">
                          Player Type
                        </span>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setCalcIsGuest(true)}
                            className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                              calcIsGuest
                                ? 'border-emerald-500 bg-emerald-50'
                                : 'border-[#e8e8ed] bg-[#fafafa]'
                            }`}
                          >
                            <p className="text-xs font-bold text-[#1d1d1f]">Room Guest</p>
                            <p className="text-[11px] font-semibold text-emerald-700">FREE / Included</p>
                          </button>
                          <button
                            type="button"
                            onClick={() => setCalcIsGuest(false)}
                            className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                              !calcIsGuest
                                ? 'border-[#8b7355] bg-[#8b7355]/8'
                                : 'border-[#e8e8ed] bg-[#fafafa]'
                            }`}
                          >
                            <p className="text-xs font-bold text-[#1d1d1f]">Non-Guest</p>
                            <p className="text-[11px] font-semibold text-[#6e6e73]">
                              {formatPeso(hotelCtx.pickleball.nonGuestHourlyRate)}/hour
                            </p>
                          </button>
                        </div>
                      </div>

                      <div className="p-2.5 rounded-xl bg-[#fafafa] border border-[#e8e8ed] flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#1d1d1f]">Hours to Play</span>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => setCalcPickleHours(h => Math.max(1, h - 1))}
                            className="w-7 h-7 rounded-lg bg-white border border-[#e8e8ed] flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-sm font-bold w-6 text-center">{calcPickleHours}h</span>
                          <button
                            type="button"
                            onClick={() => setCalcPickleHours(h => Math.min(8, h + 1))}
                            className="w-7 h-7 rounded-lg bg-white border border-[#e8e8ed] flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="bg-white rounded-2xl border border-[#8b7355]/25 p-4 space-y-2 text-xs">
                      <div className="flex justify-between items-baseline">
                        <span className="font-bold text-[#1d1d1f]">Court Fee</span>
                        <span className={`text-lg font-bold ${livePickleQuote.total === 0 ? 'text-emerald-700' : 'text-[#1d1d1f]'}`}>
                          {livePickleQuote.total === 0 ? 'FREE' : formatPeso(livePickleQuote.total)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#6e6e73]">
                        Open {livePickleQuote.courtHours}. {livePickleQuote.equipmentNote}
                      </p>
                    </div>
                  </div>
                )}

                {/* Calculator CTAs */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleAskAboutCalcQuote}
                    className="py-2.5 px-3 rounded-xl bg-white border border-[#e8e8ed] hover:border-[#8b7355] text-[#1d1d1f] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#8b7355]" />
                    Ask Concierge
                  </button>
                  {calcMode === 'function' ? (
                    <button
                      type="button"
                      onClick={() => handleAction('book-function-room')}
                      className="py-2.5 px-3 rounded-xl bg-[#1d1d1f] hover:bg-[#2d2d2f] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <span>Reserve Venue</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleAction('book-room')}
                      className="py-2.5 px-3 rounded-xl bg-[#1d1d1f] hover:bg-[#2d2d2f] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <span>Book a Room</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
