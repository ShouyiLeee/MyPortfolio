export type Graphics = "auto" | "high" | "medium" | "low" | "off";

export const GRAPHICS: { value: Graphics; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
  { value: "off", label: "Off" },
];

const KEY = "graphics";
const EVENT = "graphics-change";

export function readGraphics(): Graphics {
  try {
    const stored = localStorage.getItem(KEY);
    if (GRAPHICS.some((g) => g.value === stored)) return stored as Graphics;
  } catch {
    // Storage can be blocked; fall through to the default.
  }
  return "auto";
}

export function writeGraphics(value: Graphics) {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    // The choice just will not be remembered.
  }
  dispatchEvent(new Event(EVENT));
}

export function subscribeGraphics(listener: () => void) {
  addEventListener(EVENT, listener);
  return () => removeEventListener(EVENT, listener);
}
