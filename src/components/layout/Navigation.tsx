import { useState, useEffect, useRef } from 'react';
import { AnimatePresence, motion, useScroll, useSpring } from 'motion/react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { UilBuilding, UilCalendarAlt, UilSignOutAlt, UilSignInAlt, UilUser } from '@/icons';
import { useAuth } from '../../context/AuthContext';
import { APPLE_EASE, IOS_SHEET_EASE, SPRING_SNAPPY, TAP_SCALE } from '../../lib/motion';

const menuItems = [
  { id: 'rooms', label: 'Rooms', to: '/#rooms' },
  { id: 'function-room', label: 'Events', to: '/function-room' },
  { id: 'facilities', label: 'Amenities', to: '/#facilities' },
  { id: 'gallery', label: 'Gallery', to: '/#gallery' },
  { id: 'contact', label: 'Location', to: '/#contact' },
];

export function Navigation() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, login, logout } = useAuth();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, { stiffness: 260, damping: 32, restDelta: 0.001 });

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 40);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setIsUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const isManagementRoute =
    location.pathname.startsWith('/admin') ||
    location.pathname.startsWith('/business') ||
    location.pathname.startsWith('/government');

  if (isManagementRoute) {
    return null;
  }

  const isHomeHero = location.pathname === '/' && !isScrolled;

  const handleNavClick = (item: { id: string; label: string; to: string }) => {
    if (item.id === 'function-room') {
      navigate('/function-room');
    } else {
      if (location.pathname !== '/') {
        navigate('/');
        setTimeout(() => document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth' }), 180);
      } else {
        document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth' });
      }
    }
  };

  const handleReserveClick = () => {
    setIsMenuOpen(false);
    if (location.pathname === '/') {
      window.dispatchEvent(new CustomEvent('dininggasan:open-room-booking'));
    } else {
      navigate('/');
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('dininggasan:open-room-booking'));
      }, 240);
    }
  };

  return (
    <>
      <nav
        className={`fixed top-0 left-0 right-0 z-50 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isHomeHero
            ? 'bg-gradient-to-b from-[#0E0D0B]/90 via-[#0E0D0B]/62 to-transparent backdrop-blur-[6px] border-b border-white/15'
            : 'bg-[#FAF8F4]/88 backdrop-blur-2xl backdrop-saturate-180 border-b border-[#E6DFD3]/80 shadow-[0_8px_30px_rgba(28,27,25,0.06)]'
        }`}
      >
        {/* Subtle reading progress hairline when scrolled */}
        {location.pathname === '/' && (
          <motion.div
            style={{ scaleX: smoothProgress }}
            className={`absolute bottom-0 left-0 right-0 h-[1.5px] origin-left pointer-events-none transition-opacity duration-300 ${
              isScrolled ? 'opacity-100 bg-[#8B7355]/75' : 'opacity-0 bg-transparent'
            }`}
          />
        )}
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12">
          <div className="flex justify-between h-20 items-center gap-4">
            {/* Engraved Typographic Wordmark */}
            <button
              type="button"
              onClick={() => {
                if (location.pathname === '/') {
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                } else {
                  navigate('/');
                }
              }}
              aria-label="Dininggasan Home"
              className="relative py-1 group cursor-pointer text-left"
            >
              <span
                className={`inline-flex items-baseline font-hero text-base sm:text-lg font-semibold uppercase tracking-[0.2em] sm:tracking-[0.24em] leading-none transition-colors duration-300 ${
                  isHomeHero
                    ? 'text-white group-hover:text-[#F5E7CE] hero-subtext-shadow'
                    : 'text-[#1C1B19] group-hover:text-[#8B7355]'
                }`}
              >
                <span className="text-[1.24em] leading-none">D</span>
                <span>ininggasan</span>
              </span>
              <span
                className={`block h-px mt-1.5 w-full scale-x-0 group-hover:scale-x-100 origin-left transition-transform duration-300 ${
                  isHomeHero ? 'bg-[#F5E7CE]/80' : 'bg-[#8B7355]/75'
                }`}
              />
            </button>

            {/* Center Editorial Nav Links */}
            <div className="hidden lg:flex items-center gap-1">
              {menuItems.map((item) => {
                const isActive =
                  item.id === 'function-room' && location.pathname === '/function-room';

                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => handleNavClick(item)}
                    className={`relative px-4 py-2 font-sans text-xs font-semibold uppercase tracking-[0.15em] apple-press cursor-pointer group ${
                      isActive
                        ? isHomeHero
                          ? 'text-[#F5E7CE] hero-subtext-shadow'
                          : 'text-[#8B7355]'
                        : isHomeHero
                          ? 'text-white/95 hover:text-[#F5E7CE] hero-subtext-shadow'
                          : 'text-[#4A453E] hover:text-[#1C1B19]'
                    }`}
                  >
                    <span className="whitespace-nowrap">{item.label}</span>
                    <span
                      className={`absolute left-4 right-4 bottom-0.5 h-px transition-transform duration-300 origin-left ${
                        isActive ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
                      } ${isHomeHero ? 'bg-[#F5E7CE]' : 'bg-[#8B7355]'}`}
                    />
                  </button>
                );
              })}
            </div>

            {/* Right: Persistent Primary Reserve CTA + Account */}
            <div className="hidden md:flex items-center gap-4">
              {user ? (
                <div className="relative" ref={userMenuRef}>
                  <button
                    type="button"
                    onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
                    aria-label="Account menu"
                    className={`w-10 h-10 rounded-full flex items-center justify-center border transition-all duration-300 cursor-pointer ${
                      isHomeHero
                        ? 'bg-black/35 border-white/40 text-white hover:bg-black/55 backdrop-blur-md shadow-md shadow-black/25'
                        : 'border-[#E6DFD3] text-[#1C1B19] hover:border-[#8B7355] hover:text-[#8B7355]'
                    }`}
                  >
                    <UilUser size="18" />
                  </button>

                  <AnimatePresence>
                    {isUserMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.94 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.94 }}
                        transition={{ duration: 0.2, ease: APPLE_EASE }}
                        style={{ transformOrigin: 'top right' }}
                        className="absolute right-0 mt-3 w-72 rounded-2xl shadow-2xl shadow-black/14 p-4 z-50 apple-glass border border-[#E6DFD3]"
                      >
                        <div className="px-3 pb-3 mb-3 border-b border-[#E6DFD3]">
                          <p className="text-sm font-semibold text-[#1C1B19] truncate">{user.displayName}</p>
                          <p className="text-[11px] text-[#8A8378] truncate mt-0.5">{user.email}</p>
                        </div>
                        <div className="space-y-1">
                          <Link
                            to="/my-bookings"
                            onClick={() => setIsUserMenuOpen(false)}
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#1C1B19] hover:bg-[#F3EFE8] hover:text-[#8B7355] transition-colors"
                          >
                            <UilCalendarAlt size="16" />
                            My Reservations
                          </Link>
                          <Link
                            to="/admin"
                            onClick={() => setIsUserMenuOpen(false)}
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#1C1B19] hover:bg-[#F3EFE8] hover:text-[#8B7355] transition-colors"
                          >
                            <UilBuilding size="16" />
                            Management Dashboard
                          </Link>
                          <button
                            type="button"
                            onClick={() => {
                              logout();
                              setIsUserMenuOpen(false);
                            }}
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#5C574F] hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer"
                          >
                            <UilSignOutAlt size="16" />
                            Sign Out
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={login}
                  className={`font-sans text-xs font-semibold uppercase tracking-[0.14em] px-3 py-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                    isHomeHero
                      ? 'text-white/95 hover:text-[#F5E7CE] hero-subtext-shadow'
                      : 'text-[#4A453E] hover:text-[#1C1B19]'
                  }`}
                >
                  <UilSignInAlt size="15" />
                  <span>Sign In</span>
                </button>
              )}

              {/* Persistent Primary CTA */}
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={TAP_SCALE}
                transition={SPRING_SNAPPY}
                onClick={handleReserveClick}
                className={`px-6 py-2.5 rounded-full font-montserrat text-[11px] font-semibold uppercase tracking-[0.18em] transition-colors duration-300 cursor-pointer ${
                  isHomeHero
                    ? 'bg-[#FAF8F4] text-[#1C1B19] hover:bg-white shadow-lg shadow-black/25'
                    : 'bg-[#1C1B19] text-[#FAF8F4] hover:bg-[#8B7355] shadow-md shadow-black/10'
                }`}
              >
                Book Now
              </motion.button>
            </div>

            {/* Mobile Right Controls */}
            <div className="flex md:hidden items-center gap-2.5">
              <button
                type="button"
                onClick={handleReserveClick}
                className={`px-4 py-2 rounded-full font-montserrat text-[10px] font-semibold uppercase tracking-[0.16em] transition-all ${
                  isHomeHero
                    ? 'bg-[#FAF8F4] text-[#1C1B19]'
                    : 'bg-[#1C1B19] text-[#FAF8F4]'
                }`}
              >
                Book Now
              </button>
              <button
                type="button"
                aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
                onClick={() => setIsMenuOpen(!isMenuOpen)}
                className={`w-10 h-10 rounded-full flex items-center justify-center border transition-colors ${
                  isHomeHero
                    ? 'border-white/40 text-white bg-black/40 backdrop-blur-md'
                    : 'border-[#E6DFD3] text-[#1C1B19] bg-[#F3EFE8]'
                }`}
              >
                {isMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </nav>

      {/* Mobile Luxury Slide-Out Menu */}
      <AnimatePresence>
        {isMenuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/45 backdrop-blur-xs z-40 md:hidden"
              onClick={() => setIsMenuOpen(false)}
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.36, ease: IOS_SHEET_EASE }}
              className="fixed top-0 right-0 bottom-0 w-80 max-w-[85vw] bg-[#FAF8F4]/96 backdrop-blur-2xl z-50 md:hidden shadow-2xl border-l border-[#E6DFD3] flex flex-col justify-between"
            >
              <div className="px-6 pt-6 pb-4">
                <div className="flex items-center justify-between pb-6 mb-4 border-b border-[#E6DFD3]">
                  <p className="inline-flex items-baseline font-hero text-lg font-semibold uppercase tracking-[0.2em] text-[#1C1B19] leading-none">
                    <span className="text-[1.24em] leading-none">D</span>
                    <span>ininggasan</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsMenuOpen(false)}
                    className="w-9 h-9 rounded-full bg-[#F3EFE8] flex items-center justify-center text-[#1C1B19]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-1">
                  {menuItems.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        handleNavClick(item);
                      }}
                      className="flex items-center justify-between px-3 py-3.5 rounded-xl font-montserrat text-xs font-medium uppercase tracking-[0.16em] w-full text-left text-[#1C1B19] hover:bg-[#F3EFE8] hover:text-[#8B7355] transition-colors"
                    >
                      <span>{item.label}</span>
                    </button>
                  ))}
                  {user && (
                    <>
                      <Link
                        to="/my-bookings"
                        onClick={() => setIsMenuOpen(false)}
                        className="flex items-center gap-3 px-3 py-3.5 rounded-xl font-montserrat text-xs font-medium uppercase tracking-[0.16em] text-[#5C574F] hover:bg-[#F3EFE8]"
                      >
                        My Reservations
                      </Link>
                      <Link
                        to="/admin"
                        onClick={() => setIsMenuOpen(false)}
                        className="flex items-center gap-3 px-3 py-3.5 rounded-xl font-montserrat text-xs font-medium uppercase tracking-[0.16em] text-[#5C574F] hover:bg-[#F3EFE8]"
                      >
                        Dashboard
                      </Link>
                    </>
                  )}
                </div>
              </div>

              <div className="p-6 border-t border-[#E6DFD3] space-y-2.5 bg-[#F3EFE8]/60">
                <button
                  type="button"
                  onClick={handleReserveClick}
                  className="w-full py-3.5 rounded-full bg-[#1C1B19] text-[#FAF8F4] font-montserrat text-[11px] font-semibold uppercase tracking-[0.18em]"
                >
                  Book a Room
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    navigate('/function-room');
                  }}
                  className="w-full py-3 rounded-full bg-white border border-[#E6DFD3] text-[#1C1B19] font-montserrat text-[11px] font-semibold uppercase tracking-[0.18em]"
                >
                  Book an Event
                </button>
                {!user ? (
                  <button
                    type="button"
                    onClick={() => {
                      login();
                      setIsMenuOpen(false);
                    }}
                    className="w-full py-2.5 text-xs font-semibold text-[#8B7355]"
                  >
                    Sign In / Register
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      setIsMenuOpen(false);
                    }}
                    className="w-full py-2.5 text-xs font-semibold text-[#5C574F]"
                  >
                    Sign Out ({user.displayName})
                  </button>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
