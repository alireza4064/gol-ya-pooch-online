// Official 1:1 Figma Gameplay Hand Assets (crisp transparent PNGs: closed fist, open palm, gol coin, chopped bone!)
(function () {
  function buildFistArt(_sleeveColor = '#46817e', hasSecretGol = false, mirror = false) {
    return `
      <div class="comic-hand-svg hand-art-wrap ${mirror ? 'hand-mirrored' : ''}" aria-hidden="true">
        <img class="hand-art-img" src="./assets/figma/hand-close.png" alt="" draggable="false" />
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
        <img class="hand-art-img" src="./assets/figma/hand-open.png" alt="" draggable="false" />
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

  function buildChoppedBoneSVG(_sleeveColor = '#46817e') {
    return `
      <div class="comic-hand-svg hand-art-wrap" aria-hidden="true">
        <img class="hand-art-img" src="./assets/figma/hand-cut.png" alt="" draggable="false" />
      </div>`;
  }

  window.HandsArt = {
    fist: buildFistArt,
    openPooch: (sleeve, mirror) => buildOpenHandArt(sleeve, false, mirror),
    openGol: (sleeve, mirror) => buildOpenHandArt(sleeve, true, mirror),
    choppedBone: buildChoppedBoneSVG,
  };
})();
