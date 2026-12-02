import { motion } from 'motion/react';
import { UilBedDouble, UilBuilding, UilCalendarAlt, UilUser } from '@/icons';

interface BottomNavProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
}

const navItems = [
  { id: 'home', icon: UilBedDouble, label: 'Stay' },
  { id: 'venue', icon: UilBuilding, label: 'Venue' },
  { id: 'bookings', icon: UilCalendarAlt, label: 'Bookings' },
  { id: 'account', icon: UilUser, label: 'Account' },
];

export function BottomNav({ activeTab, onTabChange }: BottomNavProps) {
  return (
    <nav
      className="flex items-center justify-around w-[calc(100%-2rem)] max-w-[358px] h-16 bg-[#1d1d1f] rounded-2xl mx-auto absolute bottom-5 left-1/2 -translate-x-1/2 px-2 shadow-xl border border-white/10 z-30"
      aria-label="Dininggasan mobile navigation"
    >
      {navItems.map((item) => {
        const isActive = activeTab === item.id;
        return (
          <button
            key={item.id}
            onClick={() => onTabChange(item.id)}
            aria-label={item.label}
            className="relative flex flex-col items-center justify-center gap-0.5 flex-1 h-12 rounded-xl transition-all duration-200 cursor-pointer outline-none border-none"
          >
            {isActive && (
              <motion.div
                layoutId="mobileActiveTab"
                className="absolute inset-0 bg-[#8b7355]/25 border border-[#8b7355]/40 rounded-xl"
                transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              />
            )}
            <motion.div
              whileTap={{ scale: 0.9 }}
              className={`relative z-10 transition-colors duration-200 ${
                isActive ? 'text-[#d4b896]' : 'text-white/55'
              }`}
            >
              <item.icon size="20" />
            </motion.div>
            <span
              className={`relative z-10 text-[10px] font-semibold tracking-tight transition-colors duration-200 ${
                isActive ? 'text-white' : 'text-white/45'
              }`}
            >
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
