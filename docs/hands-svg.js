// Infinitely-sharp 1:1 Vector SVG trace of the exact Gol ya Pooch Figma Gameplay hands (zero pixelation on 4x DPR Note 9!)
(function () {
  const SLEEVE_SVG = `
    <!-- Rolled Teal Comic Sleeve (exact folds & stitch ticks from Figma design!) -->
    <path d="M22,-4 L112,-4 L102,42 C78,48 44,48 24,40 Z" fill="#46817e" stroke="#18120c" stroke-width="3.4" stroke-linejoin="round"/>
    <path d="M10,48 C22,30 46,24 88,28 C108,30 120,42 122,60 C123,76 112,94 98,94 C86,94 82,82 84,72 C68,66 44,68 34,76 C22,74 14,62 10,48 Z" fill="#46817e" stroke="#18120c" stroke-width="3.4" stroke-linejoin="round"/>
    <!-- Inner dark sleeve shadow fold -->
    <path d="M24,62 C36,52 72,52 98,66 C104,70 104,80 96,86 C86,80 86,68 88,62 C70,56 44,58 34,68 Z" fill="#2c5755" stroke="#18120c" stroke-width="2.6" stroke-linejoin="round"/>
    <!-- Hand-drawn comic fold & stitch lines on sleeve -->
    <path d="M26,28 C44,20 74,20 100,26 M20,46 C44,38 78,38 106,48 M18,16 L28,18 M100,14 L116,12 M96,24 L114,22 M12,56 L22,60" fill="none" stroke="#18120c" stroke-width="2.4" stroke-linecap="round"/>
  `;

  function buildFistArt(_sleeveColor = '#46817e', hasSecretGol = false, mirror = false) {
    return `
      <div class="comic-hand-svg hand-art-wrap ${mirror ? 'hand-mirrored' : ''}" aria-hidden="true">
        <svg class="hand-art-img" viewBox="0 0 130 225" xmlns="http://www.w3.org/2000/svg">
          ${SLEEVE_SVG}
          <!-- Forearm (exact proportions & diagonal scratch lines) -->
          <path d="M36,64 C52,58 74,60 88,68 L88,144 L36,144 Z" fill="#f4be8c" stroke="#18120c" stroke-width="3.4" stroke-linejoin="round"/>
          <path d="M74,82 L58,96 M70,112 L62,118 M54,136 L52,162 M64,130 L64,160 M74,138 L76,162" fill="none" stroke="#18120c" stroke-width="2.4" stroke-linecap="round"/>
          <!-- Iconic Blocky Clenched Fist with Protruding Left Thumb -->
          <path d="M36,142 L16,134 C6,132 2,144 4,158 C6,170 16,176 26,178 L26,184 L12,184 C10,196 14,210 22,216 L58,216 L58,194 L72,194 L72,208 L104,208 L104,166 C104,154 96,146 88,142 Z"
                fill="#f4be8c" stroke="#18120c" stroke-width="3.6" stroke-linejoin="round"/>
          <!-- Thumb inner fold & knuckle detail -->
          <path d="M22,152 C14,154 14,164 22,168 L28,208 M58,186 L58,214 M72,192 L82,204" fill="none" stroke="#18120c" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
          <!-- Iconic Sharp Zigzag Knuckle Line -->
          <path d="M44,180 L52,188 L60,178 L69,188 L78,178 L86,184" fill="none" stroke="#18120c" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
          <!-- Motion ticks around fist -->
          <path d="M4,188 Q2,198 8,206 M112,174 Q116,184 110,194" fill="none" stroke="#18120c" stroke-width="2.2" stroke-linecap="round" opacity="0.75"/>
        </svg>
        ${
          hasSecretGol
            ? `<svg class="hand-gol-coin secret" viewBox="0 0 44 44" aria-hidden="true">
                <circle cx="22" cy="22" r="17" fill="#f4b838" stroke="#18120c" stroke-width="3.2"/>
                <circle cx="22" cy="22" r="11" fill="none" stroke="#c98916" stroke-width="2"/>
                <circle cx="17" cy="16" r="4" fill="#fff2b8"/>
              </svg>`
            : ''
        }
      </div>`;
  }

  function buildOpenHandArt(_sleeveColor = '#46817e', hasGol = false, mirror = false) {
    return `
      <div class="comic-hand-svg hand-art-wrap ${mirror ? 'hand-mirrored' : ''}" aria-hidden="true">
        <svg class="hand-art-img" viewBox="0 0 130 225" xmlns="http://www.w3.org/2000/svg">
          ${SLEEVE_SVG}
          <!-- Forearm + Open 5-Finger Palm (exact silhouette from Figma design!) -->
          <path d="M42,64 C58,58 80,60 94,68 L94,116 C104,122 108,136 102,152 L116,174 C122,182 114,192 104,186 L90,170 L94,204 C95,214 82,216 78,206 L72,174 L68,212 C66,222 54,222 52,212 L52,174 L42,208 C38,218 26,214 28,202 L40,162 L24,174 C14,182 2,176 4,166 C6,158 18,150 26,140 C32,126 42,118 48,112 Z"
                fill="#f4be8c" stroke="#18120c" stroke-width="3.6" stroke-linejoin="round"/>
          <!-- Palm & forearm comic ink lines -->
          <path d="M56,78 L62,84 M56,106 L48,114 M42,154 C54,148 68,142 74,126 M52,164 C62,165 74,164 84,160 M14,154 L20,160" fill="none" stroke="#18120c" stroke-width="2.6" stroke-linecap="round"/>
        </svg>
        ${
          hasGol
            ? `<svg class="hand-gol-coin revealed" viewBox="0 0 54 54" aria-hidden="true">
                <circle cx="27" cy="27" r="17" fill="#3a867c" stroke="#18120c" stroke-width="3.2"/>
                <circle cx="27" cy="27" r="11" fill="none" stroke="#245d56" stroke-width="2"/>
                <circle cx="21" cy="20" r="4.5" fill="#9cf2e6"/>
              </svg>`
            : ''
        }
      </div>`;
  }

  function buildChoppedBoneSVG(sleeveColor = '#46817e') {
    return `
      <div class="comic-hand-svg hand-art-wrap" aria-hidden="true">
        <svg class="hand-art-img" viewBox="0 0 130 225" xmlns="http://www.w3.org/2000/svg">
          ${SLEEVE_SVG}
          <path d="M38,64 C54,58 76,60 90,68 L90,126 L38,126 Z" fill="#f4be8c" stroke="#18120c" stroke-width="3.4" stroke-linejoin="round"/>
          <ellipse cx="64" cy="126" rx="26" ry="8" fill="#c93636" stroke="#18120c" stroke-width="3"/>
          <path d="M57,126 L57,178 C48,178 44,186 50,192 C55,197 62,193 64,188 C66,193 73,197 78,192 C84,186 80,178 71,178 L71,126 Z"
                fill="#fffdf7" stroke="#18120c" stroke-width="3.4" stroke-linejoin="round"/>
        </svg>
      </div>`;
  }

  window.HandsArt = {
    fist: buildFistArt,
    openPooch: (sleeve, mirror) => buildOpenHandArt(sleeve, false, mirror),
    openGol: (sleeve, mirror) => buildOpenHandArt(sleeve, true, mirror),
    choppedBone: buildChoppedBoneSVG,
  };
})();
