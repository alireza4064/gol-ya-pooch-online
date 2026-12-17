// Hand-drawn comic SVG illustrations matching the exact Gol ya Pooch APK art style
(function () {
  function buildFistSVG(sleeveColor = '#3b7a6c', hasSecretGol = false) {
    return `
      <svg class="comic-hand-svg" width="110" height="155" viewBox="0 0 110 155" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- Rolled-up sleeve -->
        <path d="M26 0 L84 0 L88 38 C80 44, 30 44, 22 38 Z" fill="${sleeveColor}" stroke="#231f20" stroke-width="3" stroke-linejoin="round"/>
        <path d="M22 24 C36 30, 74 30, 88 24 L92 42 C74 49, 36 49, 18 42 Z" fill="${sleeveColor}" stroke="#231f20" stroke-width="3" stroke-linejoin="round"/>
        <path d="M30 10 L38 14 M72 12 L82 9 M28 34 L38 37" stroke="#231f20" stroke-width="2" stroke-linecap="round"/>

        <!-- Forearm -->
        <path d="M34 42 L76 42 L79 98 L31 98 Z" fill="#f7be8c" stroke="#231f20" stroke-width="3" stroke-linejoin="round"/>
        <path d="M40 54 L46 62 M68 58 L62 66 M44 78 L44 90 M64 76 L64 89" stroke="#231f20" stroke-width="1.8" stroke-linecap="round" opacity="0.65"/>

        <!-- Closed Comic Fist -->
        <path d="M24 94 C18 94, 15 104, 17 118 C18 134, 24 142, 36 142 L78 142 C90 142, 96 132, 95 114 C94 98, 86 92, 78 94 Z"
              fill="#f7be8c" stroke="#231f20" stroke-width="3.2" stroke-linejoin="round"/>
        <!-- Thumb curled on side -->
        <path d="M78 96 C92 94, 98 106, 94 118 C90 126, 80 126, 74 120" fill="#f2ad73" stroke="#231f20" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <!-- Zigzag knuckles (signature comic style!) -->
        <path d="M28 118 L36 112 L44 120 L54 112 L63 120 L72 114" fill="none" stroke="#231f20" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M35 128 L35 141 M52 128 L52 141 M68 128 L68 141" stroke="#231f20" stroke-width="2.4" stroke-linecap="round"/>

        <!-- Shake motion lines -->
        <path d="M12 126 Q9 134 15 142 M98 126 Q102 134 96 142" fill="none" stroke="#231f20" stroke-width="1.8" stroke-linecap="round" opacity="0.7"/>

        ${
          hasSecretGol
            ? `<g class="secret-gol-badge">
                <circle cx="55" cy="116" r="16" fill="#f4b838" stroke="#231f20" stroke-width="2.8"/>
                <circle cx="51" cy="111" r="5" fill="#ffe89e"/>
              </g>`
            : ''
        }
      </svg>`;
  }

  function buildOpenHandSVG(sleeveColor = '#3b7a6c', hasGol = false) {
    return `
      <svg class="comic-hand-svg" width="110" height="155" viewBox="0 0 110 155" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- Rolled-up sleeve -->
        <path d="M26 0 L84 0 L88 38 C80 44, 30 44, 22 38 Z" fill="${sleeveColor}" stroke="#231f20" stroke-width="3" stroke-linejoin="round"/>
        <path d="M22 24 C36 30, 74 30, 88 24 L92 42 C74 49, 36 49, 18 42 Z" fill="${sleeveColor}" stroke="#231f20" stroke-width="3" stroke-linejoin="round"/>

        <!-- Forearm -->
        <path d="M35 42 L75 42 L77 86 L33 86 Z" fill="#f7be8c" stroke="#231f20" stroke-width="3" stroke-linejoin="round"/>

        <!-- Open 5-finger Palm -->
        <path d="M33 84 L17 104 C12 110, 18 117, 25 111 L34 102 L26 135 C24 142, 34 145, 38 137 L46 112 L46 143 C46 150, 56 150, 57 143 L58 113 L66 141 C68 148, 78 145, 76 137 L69 110 L82 130 C87 137, 96 131, 91 124 L77 92 Z"
              fill="#f7be8c" stroke="#231f20" stroke-width="3" stroke-linejoin="round"/>
        <!-- Palm crease -->
        <path d="M40 98 Q55 104 70 97" fill="none" stroke="#231f20" stroke-width="2" stroke-linecap="round" opacity="0.6"/>

        ${
          hasGol
            ? `<g class="gol-coin-reveal">
                <circle cx="55" cy="100" r="20" fill="#f4b838" stroke="#231f20" stroke-width="3"/>
                <circle cx="55" cy="100" r="14" fill="none" stroke="#c98916" stroke-width="2"/>
                <circle cx="49" cy="93" r="5" fill="#fff0b3"/>
                <path d="M55 70 L55 76 M28 96 L33 98 M82 96 L77 98 M35 78 L39 83 M75 78 L71 83" stroke="#f4b838" stroke-width="3" stroke-linecap="round"/>
              </g>`
            : ''
        }
      </svg>`;
  }

  function buildChoppedBoneSVG(sleeveColor = '#3b7a6c') {
    return `
      <svg class="comic-hand-svg" width="110" height="155" viewBox="0 0 110 155" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- Rolled-up sleeve -->
        <path d="M26 0 L84 0 L88 38 C80 44, 30 44, 22 38 Z" fill="${sleeveColor}" stroke="#231f20" stroke-width="3" stroke-linejoin="round"/>
        <path d="M22 24 C36 30, 74 30, 88 24 L92 42 C74 49, 36 49, 18 42 Z" fill="${sleeveColor}" stroke="#231f20" stroke-width="3" stroke-linejoin="round"/>
        <!-- Stump forearm -->
        <path d="M35 42 L75 42 L76 82 L34 82 Z" fill="#f7be8c" stroke="#231f20" stroke-width="3" stroke-linejoin="round"/>
        <!-- Cartoon red cut cross-section -->
        <ellipse cx="55" cy="82" rx="21" ry="7" fill="#c93636" stroke="#231f20" stroke-width="2.8"/>
        <!-- Cartoon white bone sticking out -->
        <path d="M49 82 L49 124 C42 124, 38 131, 43 136 C47 140, 53 137, 55 133 C57 137, 63 140, 67 136 C72 131, 68 124, 61 124 L61 82 Z"
              fill="#fffdf7" stroke="#231f20" stroke-width="3" stroke-linejoin="round"/>
      </svg>`;
  }

  window.HandsArt = {
    fist: buildFistSVG,
    openPooch: (sleeve) => buildOpenHandSVG(sleeve, false),
    openGol: (sleeve) => buildOpenHandSVG(sleeve, true),
    choppedBone: buildChoppedBoneSVG,
  };
})();
