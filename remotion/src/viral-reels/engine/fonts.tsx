// Fonts for the viral reels: Inter (variable, weight 900 = Inter Black) and JetBrains Mono, from remotion/public/fonts.
// The composition holds the render until both faces are ready, so no frame ever paints a fallback font.
import { useEffect, useState } from "react";
import { continueRender, delayRender } from "remotion";

export const FONT_DISPLAY = "'InterDisplay', 'Arial Black', Impact, sans-serif";
export const FONT_MONO = "'JetBrainsMono', Consolas, monospace";

export function useFontsReady() {
  const [handle] = useState(() => delayRender("viral-reel fonts"));
  useEffect(() => {
    let done = false;
    const finish = () => { if (!done) { done = true; continueRender(handle); } };
    Promise.all([document.fonts.load("900 80px InterDisplay"), document.fonts.load("700 30px JetBrainsMono")]).then(finish, finish);
    const guard = setTimeout(finish, 8000);
    return () => clearTimeout(guard);
  }, [handle]);
}
