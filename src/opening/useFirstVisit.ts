/** The opening plays once per browser: this key is set when it ends or is skipped. */
export const SEEN_KEY = "focalpass.opening.seen";
export const MUTE_KEY = "focalpass.opening.muted";

const read = (k: string) => {
  try {
    return window.localStorage.getItem(k);
  } catch {
    return null;
  }
};
const store = (k: string, v: string) => {
  try {
    window.localStorage.setItem(k, v);
  } catch {
    // private mode: the opening may play again next time, which is fine
  }
};

export const hasSeenOpening = () => read(SEEN_KEY) === "1";
export const markOpeningSeen = () => store(SEEN_KEY, "1");
export const openingMuted = () => read(MUTE_KEY) === "1";
export const setOpeningMuted = (m: boolean) => store(MUTE_KEY, m ? "1" : "0");
export const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
