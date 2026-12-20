import type { Transition } from 'motion/react';

export const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const TRANSITION_VIEW: Transition = {
  duration: 0.24,
  ease: EASE_OUT_EXPO,
};

export const TRANSITION_PANEL: Transition = {
  duration: 0.26,
  ease: EASE_OUT_EXPO,
};

export const TRANSITION_POPOVER: Transition = {
  duration: 0.16,
  ease: EASE_OUT_EXPO,
};

export const TRANSITION_ROW: Transition = {
  duration: 0.2,
  ease: EASE_OUT_EXPO,
};

export const SPRING_PILL: Transition = {
  type: 'spring',
  stiffness: 440,
  damping: 36,
  mass: 0.85,
};

export const SPRING_SHEET: Transition = {
  type: 'spring',
  stiffness: 360,
  damping: 34,
  mass: 0.9,
};
