(() => {
  'use strict';

  const anchors = [
    '#ff5362', '#ff9237', '#ffdb47', '#8ef044', '#25c887',
    '#4cddfa', '#508dff', '#b16aff', '#ff86d7'
  ];
  const minDistance = 14;

  function oklab(hex) {
    const [r, g, b] = hex.slice(1).match(/../g).map(pair => {
      const v = parseInt(pair, 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
    ];
  }

  function distance(first, second) {
    const [l1, a1, b1] = oklab(first);
    const [l2, a2, b2] = oklab(second);
    return 100 * Math.hypot(l1 - l2, a1 - a2, b1 - b2);
  }

  function vary(hex) {
    return hex.replace(/[\da-f]{2}/g, pair => {
      const channel = parseInt(pair, 16) + Math.floor(Math.random() * 47) - 23;
      return Math.max(0, Math.min(255, channel)).toString(16).padStart(2, '0');
    });
  }

  function generate() {
    const colors = anchors.slice();
    for (let i = colors.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [colors[i], colors[j]] = [colors[j], colors[i]];
    }

    // Keep every unmodified anchor available as a safe fallback, even on the last draw.
    for (let i = 0; i < colors.length; i++) {
      for (let attempt = 0; attempt < 24; attempt++) {
        const candidate = vary(colors[i]);
        if (colors.every((c, j) => i === j || distance(c, candidate) >= minDistance)) {
          colors[i] = candidate;
          break;
        }
      }
    }
    return colors;
  }

  globalThis.ColordokuPalette = { generate, distance };
  if (typeof module !== 'undefined') module.exports = globalThis.ColordokuPalette;
})();
