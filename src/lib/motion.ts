import type { Transition } from 'motion/react';

/**
 * Apple-inspired motion physics & curves.
 * Fast, interruptible, critically-damped springs and silky deceleration curves.
 */
export const APPLE_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const IOS_SHEET_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];

export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 36,
  mass: 0.8,
};

export const SPRING_GENTLE: Transition = {
  type: 'spring',
  stiffness: 320,
  damping: 32,
  mass: 0.9,
};

export const SPRING_TAB: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 38,
  mass: 0.7,
};

export const SHEET_TRANSITION: Transition = {
  duration: 0.38,
  ease: IOS_SHEET_EASE,
};

export const MODAL_TRANSITION: Transition = {
  duration: 0.26,
  ease: APPLE_EASE,
};

export const SECTION_TRANSITION: Transition = {
  duration: 0.22,
  ease: APPLE_EASE,
};

export const REVEAL_TRANSITION: Transition = {
  duration: 0.55,
  ease: APPLE_EASE,
};

export const TAP_SCALE = { scale: 0.97 };
export const TAP_TILE = { scale: 0.94 };
export const HOVER_LIFT = { y: -3 };
