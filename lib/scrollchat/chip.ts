/**
 * Geometry of the resting chip — the glass orb's landing spot inside the chat
 * input. Shared by PageWarp's handoff and the visible ChatChip.
 */

/** Diameter (px) the glass orb shrinks to once it lands as the chip.
 * Matches ChatChip's SIZE (30) — this constant only feeds PageWarp's fallback
 * landing slot when the chip isn't mounted (e.g. the name gate is showing). */
export const CHIP_DIAMETER = 30;

/** Chip CENTER, in px above the viewport bottom (sits just above the input). */
export const CHIP_CENTER_FROM_BOTTOM = 132;
