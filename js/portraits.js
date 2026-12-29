/* Legends Diamond - Procedural Retro Baseball-Card SVG Portraits */
window.LD = window.LD || {};

(function (LD) {
  function darken(hex, amt = 0.22) {
    const c = hex.replace('#', '');
    const n = parseInt(c, 16);
    const r = Math.max(0, Math.round(((n >> 16) & 255) * (1 - amt)));
    const g = Math.max(0, Math.round(((n >> 8) & 255) * (1 - amt)));
    const b = Math.max(0, Math.round((n & 255) * (1 - amt)));
    return `rgb(${r},${g},${b})`;
  }

  function renderPortraitSVG(player, team, size = 'card') {
    const isPitcher = player.isPitcher;
    const primary = team.primary;
    const secondary = team.secondary;
    const cream = team.cream || '#f4ecda';
    const skin = player.skin || '#d9ae89';
    const skinDark = darken(skin, 0.2);
    const isLefty = isPitcher ? player.throws === 'L' : player.bats === 'L';
    const build = player.build || 'athletic';
    const shoulderW = build === 'broad' ? 46 : build === 'stocky' ? 44 : build === 'tall' ? 38 : 40;
    const gradId = `sun-${player.id}-${size}`;
    const clipId = `clip-${player.id}-${size}`;
    const jerseyBase = team.id === 'titans' ? cream : '#f3ebd8';
    const trimColor = primary;

    // Hair SVG layers
    let hairBack = '';
    if (player.hair === 'long') {
      hairBack = `<path d="M26 42 Q22 58 28 66 L36 62 L32 45 Z" fill="#3a281d"/>
                  <path d="M74 42 Q78 58 72 66 L64 62 L68 45 Z" fill="#3a281d"/>`;
    } else if (player.hair === 'wavy') {
      hairBack = `<path d="M27 42 Q25 50 30 53 L34 45 Z" fill="#6b442a"/>
                  <path d="M73 42 Q75 50 70 53 L66 45 Z" fill="#6b442a"/>`;
    } else if (player.hair === 'classic' || player.hair === 'short') {
      const hCol = '#2a1c14';
      hairBack = `<path d="M29 41 Q29 48 32 50 L34 42 Z" fill="${hCol}"/>
                  <path d="M71 41 Q71 48 68 50 L66 42 Z" fill="${hCol}"/>`;
    }

    // Facial hair
    let facial = '';
    if (player.facial === 'mustache') {
      const fCol = player.hair === 'wavy' ? '#5c3a22' : '#241812';
      facial = `<path d="M40 59 Q45 55 50 58 Q55 55 60 59 Q56 62 50 60 Q44 62 40 59 Z" fill="${fCol}"/>`;
    } else if (player.facial === 'goatee') {
      facial = `<path d="M43 60 Q50 57 57 60 Q54 62 50 61 Q46 62 43 60 Z" fill="#231711"/>
                <path d="M44 66 Q50 72 56 66 Q54 64 50 65 Q46 64 44 66 Z" fill="#231711"/>`;
    } else if (player.facial === 'sideburns') {
      facial = `<path d="M31 44 L34 44 L34 59 Q31 59 31 55 Z" fill="#231711"/>
                <path d="M66 44 L69 44 L69 59 Q66 59 66 55 Z" fill="#231711"/>`;
    }

    // Equipment prop (bat or glove)
    let prop = '';
    if (isPitcher) {
      const gx = isLefty ? 76 : 24;
      prop = `<g transform="translate(${gx}, 77) rotate(${isLefty ? 14 : -14})">
        <ellipse cx="0" cy="0" rx="11" ry="12" fill="#7c4724" stroke="#42220f" stroke-width="1.6"/>
        <path d="M-7 -4 Q0 -11 7 -4" stroke="#42220f" stroke-width="1.4" fill="none"/>
        <path d="M-8 1 L8 1 M-6 6 L6 6" stroke="#c88d4b" stroke-width="1.1"/>
      </g>`;
    } else {
      const bx = isLefty ? 18 : 82;
      const rot = isLefty ? -28 : 28;
      prop = `<g transform="translate(${bx}, 68) rotate(${rot})">
        <path d="M-2.2 26 L-1.6 0 L-3.6 -32 Q0 -36 3.6 -32 L1.6 0 L2.2 26 Z" fill="#d8aa6a" stroke="#6f4c23" stroke-width="1.2"/>
        <rect x="-2.4" y="12" width="4.8" height="14" rx="1" fill="#261914" opacity="0.72"/>
      </g>`;
    }

    // Optional jersey pinstripes
    let stripes = '';
    if (team.pinstripes) {
      for (let x = 22; x <= 78; x += 7) {
        stripes += `<line x1="${x}" y1="68" x2="${x}" y2="108" stroke="${primary}" stroke-width="1.05" opacity="0.32"/>`;
      }
    }

    const capBrimDir = player.bats === 'S' ? 0 : (isLefty ? -4 : 4);
    const viewClass = size === 'avatar' ? 'ld-portrait-svg ld-portrait-avatar' : 'ld-portrait-svg';

    return `
      <svg class="${viewClass}" viewBox="0 0 100 108" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${player.name}">
        <defs>
          <radialGradient id="${gradId}" cx="50%" cy="40%" r="72%">
            <stop offset="0%" stop-color="#f7edd6"/>
            <stop offset="58%" stop-color="${team.accent}" stop-opacity="0.38"/>
            <stop offset="100%" stop-color="${primary}" stop-opacity="0.92"/>
          </radialGradient>
          <clipPath id="${clipId}">
            <rect x="4" y="4" width="92" height="100" rx="6"/>
          </clipPath>
        </defs>

        <!-- Outer Vintage Card Frame -->
        <rect x="1" y="1" width="98" height="106" rx="8" fill="#efe3c7" stroke="${secondary}" stroke-width="2.2"/>
        <g clip-path="url(#${clipId})">
          <!-- Sunburst Backdrop -->
          <rect x="4" y="4" width="92" height="100" fill="url(#${gradId})"/>
          <g opacity="0.18" fill="${secondary}">
            <polygon points="50,56 4,14 26,4"/>
            <polygon points="50,56 44,4 58,4"/>
            <polygon points="50,56 76,4 96,14"/>
            <polygon points="50,56 96,38 96,60"/>
            <polygon points="50,56 4,38 4,60"/>
          </g>

          <!-- Faint vintage baseball diamond arc -->
          <circle cx="50" cy="58" r="38" fill="none" stroke="${cream}" stroke-width="0.9" stroke-dasharray="3 3" opacity="0.38"/>

          <!-- Shoulders & Retro Jersey -->
          <path d="M${50 - shoulderW} 106 Q${50 - shoulderW + 4} 75 34 69 L66 69 Q${50 + shoulderW - 4} 75 ${50 + shoulderW} 106 Z"
                fill="${jerseyBase}" stroke="${primary}" stroke-width="1.8"/>
          ${stripes}
          <!-- Piping & Placket -->
          <path d="M35 69 L50 86 L65 69" fill="none" stroke="${trimColor}" stroke-width="3.2" stroke-linejoin="round"/>
          <line x1="50" y1="84" x2="50" y2="106" stroke="${trimColor}" stroke-width="2"/>
          <circle cx="50" cy="91" r="1.4" fill="${secondary}"/>
          <circle cx="50" cy="99" r="1.4" fill="${secondary}"/>
          <!-- Jersey Team Script Mark -->
          <text x="36" y="96" font-family="Georgia, serif" font-weight="900" font-size="11" fill="${primary}" text-anchor="middle" opacity="0.88">${team.abbr}</text>
          <text x="64" y="98" font-family="'Courier New', monospace" font-weight="900" font-size="10" fill="${trimColor}" text-anchor="middle">${player.num}</text>

          <!-- Neck -->
          <rect x="42" y="61" width="16" height="14" rx="4" fill="${skinDark}"/>
          <path d="M42 66 Q50 71 58 66 L58 61 L42 61 Z" fill="#000" opacity="0.14"/>

          <!-- Bat or Glove Prop -->
          ${prop}

          <!-- Hair Behind Head -->
          ${hairBack}

          <!-- Ears -->
          <ellipse cx="30.5" cy="49" rx="3.4" ry="5.5" fill="${skin}" stroke="${skinDark}" stroke-width="0.9"/>
          <ellipse cx="69.5" cy="49" rx="3.4" ry="5.5" fill="${skin}" stroke="${skinDark}" stroke-width="0.9"/>

          <!-- Head / Jawline -->
          <path d="M31 38 Q31 24 50 24 Q69 24 69 38 L68 51 Q67 66 50 69 Q33 66 32 51 Z"
                fill="${skin}" stroke="${skinDark}" stroke-width="1.3"/>
          <!-- Subtle cheek & chin shading -->
          <path d="M34 52 Q36 65 50 68 Q64 65 66 52 Q61 62 50 63 Q39 62 34 52 Z" fill="${skinDark}" opacity="0.22"/>

          <!-- Eyes & Brows -->
          <path d="M38 43 Q42 40.5 46 42.5" stroke="#221712" stroke-width="1.8" fill="none" stroke-linecap="round"/>
          <path d="M54 42.5 Q58 40.5 62 43" stroke="#221712" stroke-width="1.8" fill="none" stroke-linecap="round"/>
          <ellipse cx="42" cy="46.5" rx="2.6" ry="1.9" fill="#fff"/>
          <ellipse cx="58" cy="46.5" rx="2.6" ry="1.9" fill="#fff"/>
          <circle cx="42.4" cy="46.5" r="1.4" fill="#1d1410"/>
          <circle cx="58.4" cy="46.5" r="1.4" fill="#1d1410"/>

          <!-- Nose -->
          <path d="M50 45 L48.5 54 Q50 56 52.5 54" stroke="${skinDark}" stroke-width="1.4" fill="none" stroke-linecap="round"/>

          <!-- Confident smile / expression -->
          <path d="M43 60 Q50 63.2 57 59.8" stroke="#6d3a2f" stroke-width="1.6" fill="none" stroke-linecap="round"/>
          ${facial}

          <!-- Retro Baseball Cap -->
          <path d="M29 37 Q29 18 50 18 Q71 18 71 37 Z" fill="${primary}" stroke="#081220" stroke-width="1.3"/>
          <!-- Cap seams -->
          <path d="M41 20 Q43 29 41 36 M59 20 Q57 29 59 36" stroke="${cream}" stroke-width="0.6" opacity="0.25" fill="none"/>
          <!-- Cap button -->
          <circle cx="50" cy="18" r="2.2" fill="${secondary}"/>
          <!-- Cap brim -->
          <path d="M28 35 Q${50 + capBrimDir} 30 72 35 Q${50 + capBrimDir} 41 28 35 Z" fill="${darken(primary, 0.28)}" stroke="#081220" stroke-width="1.1"/>
          <path d="M31 35 Q${50 + capBrimDir} 38.6 69 35" stroke="${secondary}" stroke-width="0.8" opacity="0.55" fill="none"/>
          <!-- Team Emblem on Cap -->
          <text x="50" y="30.5" font-family="Georgia, serif" font-weight="900" font-size="11.5" fill="${secondary}" text-anchor="middle" letter-spacing="-0.4">${team.abbr}</text>

          <!-- Top Corner Pos & Jersey Badge -->
          <rect x="6" y="6" width="23" height="13" rx="3" fill="${primary}" opacity="0.92"/>
          <text x="17.5" y="15.2" font-family="'Courier New', monospace" font-weight="700" font-size="8.2" fill="${secondary}" text-anchor="middle">${player.pos}</text>
          <rect x="74" y="6" width="20" height="13" rx="3" fill="${cream}" stroke="${primary}" stroke-width="1"/>
          <text x="84" y="15.2" font-family="'Courier New', monospace" font-weight="800" font-size="8.2" fill="${primary}" text-anchor="middle">#${player.num}</text>
        </g>

        <!-- Inner hairline gold border -->
        <rect x="4" y="4" width="92" height="100" rx="6" fill="none" stroke="${secondary}" stroke-width="1.2" opacity="0.78"/>
      </svg>
    `;
  }

  LD.renderPortraitSVG = renderPortraitSVG;
})(window.LD);
