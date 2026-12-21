// Exact original designed hand artwork from Gol ya Pooch Figma/APK (100% consistent!)
(function () {
  function buildFistArt(_sleeveColor = '#3b7a6c', hasSecretGol = false, mirror = false) {
    return `
      <div class="comic-hand-svg hand-art-wrap ${mirror ? 'hand-mirrored' : ''}" aria-hidden="true">
        <img src="./assets/apk/table-hand-fist.png" alt="" class="hand-art-img" draggable="false" />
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

  function buildOpenHandArt(_sleeveColor = '#3b7a6c', hasGol = false, mirror = false) {
    return `
      <div class="comic-hand-svg hand-art-wrap ${mirror ? 'hand-mirrored' : ''}" aria-hidden="true">
        <img src="./assets/apk/table-hand-open.png" alt="" class="hand-art-img" draggable="false" />
        ${
          hasGol
            ? `<svg class="hand-gol-coin revealed" viewBox="0 0 54 54" aria-hidden="true">
                <circle cx="27" cy="27" r="17" fill="#f4b838" stroke="#18120c" stroke-width="3.2"/>
                <circle cx="27" cy="27" r="11" fill="none" stroke="#c98916" stroke-width="2"/>
                <circle cx="22" cy="21" r="4.5" fill="#fff2b8"/>
                <path d="M27,3 L27,8 M27,46 L27,51 M3,27 L8,27 M46,27 L51,27 M10,10 L14,14 M40,40 L44,44 M44,10 L40,14 M14,40 L10,44" stroke="#f4b838" stroke-width="3" stroke-linecap="round"/>
              </svg>`
            : ''
        }
      </div>`;
  }

  function buildChoppedBoneSVG(sleeveColor = '#3b7a6c') {
    return `
      <svg class="comic-hand-svg" width="110" height="155" viewBox="0 0 110 155" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M26 0 L84 0 L88 38 C80 44, 30 44, 22 38 Z" fill="${sleeveColor}" stroke="#231f20" stroke-width="3" stroke-linejoin="round"/>
        <path d="M22 24 C36 30, 74 30, 88 24 L92 42 C74 49, 36 49, 18 42 Z" fill="${sleeveColor}" stroke="#231f20" stroke-width="3" stroke-linejoin="round"/>
        <path d="M35 42 L75 42 L76 82 L34 82 Z" fill="#f7be8c" stroke="#231f20" stroke-width="3" stroke-linejoin="round"/>
        <ellipse cx="55" cy="82" rx="21" ry="7" fill="#c93636" stroke="#231f20" stroke-width="2.8"/>
        <path d="M49 82 L49 124 C42 124, 38 131, 43 136 C47 140, 53 137, 55 133 C57 137, 63 140, 67 136 C72 131, 68 124, 61 124 L61 82 Z"
              fill="#fffdf7" stroke="#231f20" stroke-width="3" stroke-linejoin="round"/>
      </svg>`;
  }

  window.HandsArt = {
    fist: buildFistArt,
    openPooch: (sleeve, mirror) => buildOpenHandArt(sleeve, false, mirror),
    openGol: (sleeve, mirror) => buildOpenHandArt(sleeve, true, mirror),
    choppedBone: buildChoppedBoneSVG,
  };
})();
