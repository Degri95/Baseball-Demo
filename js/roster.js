/* Legends Diamond - All-Time Legends Roster & Ratings */
window.LD = window.LD || {};

(function (LD) {
  // Pitch physics metadata: horizontal break (inches, + = glove-side for RHP? We normalize by handedness inside engine)
  // breakX: + = arm-side run for RHP, - = glove-side cut/sweep for RHP (mirrored for LHP)
  // breakZ: + = ride/rise relative to gravity, - = sharp drop
  const PITCH_META = {
    '4-Seam Fastball': { code: 'FF', color: '#e0533c', avgDrop: 0.14, breakX: 6, breakZ: 12, spin: 2350, whiffMod: 1.0, groundMod: -0.05 },
    'Rising Fastball': { code: 'RF', color: '#f25a38', avgDrop: 0.11, breakX: 7, breakZ: 16, spin: 2520, whiffMod: 1.15, groundMod: -0.08 },
    'Two-Seam Sinker': { code: 'SI', color: '#d97a32', avgDrop: 0.24, breakX: 14, breakZ: 3, spin: 2150, whiffMod: 0.88, groundMod: 0.22 },
    'Cutter':          { code: 'FC', color: '#e8a838', avgDrop: 0.20, breakX: -9, breakZ: 6, spin: 2450, whiffMod: 1.18, groundMod: 0.12 },
    'Slider':          { code: 'SL', color: '#45b8d9', avgDrop: 0.34, breakX: -12, breakZ: -2, spin: 2650, whiffMod: 1.28, groundMod: 0.04 },
    'Sweeper':         { code: 'SW', color: '#2dc9b8', avgDrop: 0.32, breakX: -17, breakZ: 1, spin: 2800, whiffMod: 1.32, groundMod: 0.02 },
    'Curveball':       { code: 'CU', color: '#6b8ef5', avgDrop: 0.52, breakX: -8, breakZ: -15, spin: 2900, whiffMod: 1.22, groundMod: 0.08 },
    '12-6 Curve':      { code: 'CB', color: '#7c7cf7', avgDrop: 0.56, breakX: -2, breakZ: -19, spin: 3000, whiffMod: 1.26, groundMod: 0.10 },
    'Hammer Curve':    { code: 'HC', color: '#8f6ef5', avgDrop: 0.54, breakX: -5, breakZ: -18, spin: 2950, whiffMod: 1.30, groundMod: 0.09 },
    'Changeup':        { code: 'CH', color: '#66c96e', avgDrop: 0.36, breakX: 12, breakZ: -2, spin: 1750, whiffMod: 1.24, groundMod: 0.14 },
    'Circle Change':   { code: 'CC', color: '#50bf7e', avgDrop: 0.38, breakX: 15, breakZ: -4, spin: 1680, whiffMod: 1.34, groundMod: 0.16 },
    'Splitter':        { code: 'FS', color: '#b978e6', avgDrop: 0.44, breakX: 5, breakZ: -11, spin: 1450, whiffMod: 1.30, groundMod: 0.20 },
    'Wipeout Slider':  { code: 'WS', color: '#27c2e8', avgDrop: 0.36, breakX: -16, breakZ: -5, spin: 2780, whiffMod: 1.38, groundMod: 0.05 },
  };

  function makeBatter(data) {
    return {
      ...data,
      isPitcher: false,
      stats: createEmptyBattingStats(),
    };
  }

  function makePitcher(data) {
    return {
      ...data,
      isPitcher: true,
      stats: createEmptyBattingStats(),
      pStats: createEmptyPitchingStats(),
    };
  }

  function createEmptyBattingStats() {
    return {
      pa: 0, ab: 0, r: 0, h: 0, doubles: 0, triples: 0, hr: 0,
      rbi: 0, bb: 0, hbp: 0, k: 0, sf: 0, sh: 0, sb: 0, cs: 0, e: 0,
    };
  }

  function createEmptyPitchingStats() {
    return {
      outs: 0, h: 0, r: 0, er: 0, bb: 0, hbp: 0, k: 0, hr: 0,
      pitches: 0, strikes: 0, balls: 0, bf: 0,
    };
  }

  function buildTeams() {
    const americanTitans = {
      id: 'titans',
      name: 'American Titans',
      shortName: 'TITANS',
      abbr: 'AT',
      city: 'Bronx',
      primary: '#0e2545',
      secondary: '#d4a84b',
      cream: '#f4ecda',
      accent: '#2c5da3',
      pinstripes: true,
      lineup: [
        makeBatter({
          id: 'henderson', name: 'Rickey Henderson', short: 'R. Henderson', nickname: 'Man of Steal',
          num: 24, pos: 'LF', bats: 'R', throws: 'L', era: '1979–2003',
          contact: 86, power: 72, eye: 97, speed: 99, fielding: 84, arm: 76,
          skin: '#7c4d32', hair: 'short', facial: 'mustache', stance: 'crouch',
        }),
        makeBatter({
          id: 'jeter', name: 'Derek Jeter', short: 'D. Jeter', nickname: 'The Captain',
          num: 2, pos: 'SS', bats: 'R', throws: 'R', era: '1995–2014',
          contact: 92, power: 68, eye: 79, speed: 84, fielding: 84, arm: 85,
          skin: '#c48f68', hair: 'buzz', facial: 'clean', stance: 'upright',
        }),
        makeBatter({
          id: 'ruth', name: 'Babe Ruth', short: 'B. Ruth', nickname: 'The Sultan of Swat',
          num: 3, pos: 'RF', bats: 'L', throws: 'L', era: '1914–1935',
          contact: 94, power: 99, eye: 98, speed: 62, fielding: 76, arm: 88,
          skin: '#e7c1a0', hair: 'classic', facial: 'clean', stance: 'wide', build: 'broad',
        }),
        makeBatter({
          id: 'williams', name: 'Ted Williams', short: 'T. Williams', nickname: 'The Splendid Splinter',
          num: 9, pos: 'DH', bats: 'L', throws: 'R', era: '1939–1960',
          contact: 97, power: 95, eye: 99, speed: 58, fielding: 72, arm: 82,
          skin: '#ebd0b5', hair: 'classic', facial: 'clean', stance: 'open',
        }),
        makeBatter({
          id: 'gehrig', name: 'Lou Gehrig', short: 'L. Gehrig', nickname: 'The Iron Horse',
          num: 4, pos: '1B', bats: 'L', throws: 'L', era: '1923–1939',
          contact: 95, power: 96, eye: 94, speed: 64, fielding: 82, arm: 80,
          skin: '#e4be9c', hair: 'classic', facial: 'clean', stance: 'balanced', build: 'broad',
        }),
        makeBatter({
          id: 'griffey', name: 'Ken Griffey Jr.', short: 'K. Griffey Jr.', nickname: 'The Kid',
          num: 24, pos: 'CF', bats: 'L', throws: 'L', era: '1989–2010',
          contact: 88, power: 93, eye: 84, speed: 86, fielding: 96, arm: 90,
          skin: '#8b573a', hair: 'short', facial: 'goatee', stance: 'smooth', capStyle: 'standard',
        }),
        makeBatter({
          id: 'berra', name: 'Yogi Berra', short: 'Y. Berra', nickname: 'Yogi',
          num: 8, pos: 'C', bats: 'L', throws: 'R', era: '1946–1965',
          contact: 88, power: 82, eye: 88, speed: 56, fielding: 93, arm: 88,
          skin: '#e0b896', hair: 'short', facial: 'clean', stance: 'compact', build: 'stocky',
        }),
        makeBatter({
          id: 'carew', name: 'Rod Carew', short: 'R. Carew', nickname: 'Sir Rodney',
          num: 29, pos: '2B', bats: 'L', throws: 'R', era: '1967–1985',
          contact: 96, power: 58, eye: 86, speed: 86, fielding: 82, arm: 78,
          skin: '#7e4e34', hair: 'short', facial: 'sideburns', stance: 'crouch',
        }),
        makeBatter({
          id: 'brooks', name: 'Brooks Robinson', short: 'B. Robinson', nickname: 'The Human Vacuum',
          num: 5, pos: '3B', bats: 'R', throws: 'R', era: '1955–1977',
          contact: 80, power: 69, eye: 76, speed: 60, fielding: 99, arm: 96,
          skin: '#e5c1a1', hair: 'classic', facial: 'clean', stance: 'balanced',
        }),
      ],
      pitchers: [
        makePitcher({
          id: 'pedro', name: 'Pedro Martinez', short: 'P. Martinez', nickname: 'El Grande',
          num: 45, pos: 'SP', role: 'SP', bats: 'R', throws: 'R', era: '1992–2009',
          velocity: 97, stuff: 99, control: 94, stamina: 95,
          fielding: 80, arm: 94, speed: 62, contact: 32, power: 25, eye: 38,
          skin: '#8e5a3b', hair: 'short', facial: 'mustache', stance: 'highkick',
          arsenal: [
            { name: '4-Seam Fastball', mph: 97 },
            { name: 'Circle Change', mph: 83 },
            { name: 'Curveball', mph: 81 },
            { name: 'Slider', mph: 86 },
          ],
        }),
        makePitcher({
          id: 'ryan', name: 'Nolan Ryan', short: 'N. Ryan', nickname: 'The Ryan Express',
          num: 34, pos: 'RP', role: 'RP', bats: 'R', throws: 'R', era: '1966–1993',
          velocity: 100, stuff: 96, control: 72, stamina: 90,
          fielding: 78, arm: 98, speed: 58, contact: 28, power: 30, eye: 30,
          skin: '#e3bc9a', hair: 'classic', facial: 'clean', stance: 'highkick',
          arsenal: [
            { name: 'Rising Fastball', mph: 100 },
            { name: '12-6 Curve', mph: 78 },
            { name: 'Changeup', mph: 85 },
          ],
        }),
        makePitcher({
          id: 'ohtani', name: 'Shohei Ohtani', short: 'S. Ohtani', nickname: 'Shotime',
          num: 17, pos: 'RP', role: 'RP', bats: 'L', throws: 'R', era: '2018–Pres.',
          velocity: 99, stuff: 97, control: 84, stamina: 82,
          fielding: 85, arm: 96, speed: 88, contact: 90, power: 96, eye: 86,
          skin: '#e8c4a0', hair: 'short', facial: 'clean', stance: 'upright',
          arsenal: [
            { name: '4-Seam Fastball', mph: 99 },
            { name: 'Sweeper', mph: 85 },
            { name: 'Splitter', mph: 90 },
            { name: 'Cutter', mph: 92 },
          ],
        }),
        makePitcher({
          id: 'rivera', name: 'Mariano Rivera', short: 'M. Rivera', nickname: 'Sandman',
          num: 42, pos: 'CL', role: 'CL', bats: 'R', throws: 'R', era: '1995–2013',
          velocity: 94, stuff: 99, control: 97, stamina: 42,
          fielding: 84, arm: 91, speed: 60, contact: 25, power: 20, eye: 30,
          skin: '#7e4e34', hair: 'buzz', facial: 'clean', stance: 'balanced',
          arsenal: [
            { name: 'Cutter', mph: 94 },
            { name: '4-Seam Fastball', mph: 95 },
            { name: 'Two-Seam Sinker', mph: 92 },
          ],
        }),
      ],
      activePitcherIdx: 0,
      batterIdx: 0,
      shift: 'normal',
      inningRuns: [],
      score: 0,
      hits: 0,
      errors: 0,
    };

    const nationalMonarchs = {
      id: 'monarchs',
      name: 'National Monarchs',
      shortName: 'MONARCHS',
      abbr: 'NM',
      city: 'Midtown',
      primary: '#6e1d26',
      secondary: '#d9ab50',
      cream: '#f7f0e2',
      accent: '#9c2d3a',
      pinstripes: false,
      lineup: [
        makeBatter({
          id: 'robinson', name: 'Jackie Robinson', short: 'J. Robinson', nickname: 'Trailblazer',
          num: 42, pos: '2B', bats: 'R', throws: 'R', era: '1947–1956',
          contact: 92, power: 76, eye: 90, speed: 95, fielding: 92, arm: 85,
          skin: '#6e422a', hair: 'short', facial: 'clean', stance: 'crouch',
        }),
        makeBatter({
          id: 'gwynn', name: 'Tony Gwynn', short: 'T. Gwynn', nickname: 'Mr. Padre',
          num: 19, pos: 'RF', bats: 'L', throws: 'L', era: '1982–2001',
          contact: 99, power: 60, eye: 92, speed: 78, fielding: 88, arm: 86,
          skin: '#6f432b', hair: 'short', facial: 'mustache', stance: 'compact', build: 'stocky',
        }),
        makeBatter({
          id: 'mays', name: 'Willie Mays', short: 'W. Mays', nickname: 'The Say Hey Kid',
          num: 24, pos: 'CF', bats: 'R', throws: 'R', era: '1951–1973',
          contact: 93, power: 95, eye: 88, speed: 94, fielding: 99, arm: 97,
          skin: '#7c4c30', hair: 'short', facial: 'clean', stance: 'balanced',
        }),
        makeBatter({
          id: 'aaron', name: 'Hank Aaron', short: 'H. Aaron', nickname: 'Hammerin’ Hank',
          num: 44, pos: 'LF', bats: 'R', throws: 'R', era: '1954–1976',
          contact: 93, power: 97, eye: 87, speed: 78, fielding: 90, arm: 89,
          skin: '#75462b', hair: 'short', facial: 'clean', stance: 'balanced',
        }),
        makeBatter({
          id: 'bonds', name: 'Barry Bonds', short: 'B. Bonds', nickname: 'King of Splash',
          num: 25, pos: 'DH', bats: 'L', throws: 'L', era: '1986–2007',
          contact: 92, power: 99, eye: 99, speed: 84, fielding: 89, arm: 84,
          skin: '#885336', hair: 'buzz', facial: 'goatee', stance: 'upright', build: 'broad',
        }),
        makeBatter({
          id: 'musial', name: 'Stan Musial', short: 'S. Musial', nickname: 'Stan the Man',
          num: 6, pos: '1B', bats: 'L', throws: 'L', era: '1941–1963',
          contact: 96, power: 88, eye: 95, speed: 74, fielding: 85, arm: 82,
          skin: '#e6c09d', hair: 'classic', facial: 'clean', stance: 'crouch',
        }),
        makeBatter({
          id: 'schmidt', name: 'Mike Schmidt', short: 'M. Schmidt', nickname: 'Schmitty',
          num: 20, pos: '3B', bats: 'R', throws: 'R', era: '1972–1989',
          contact: 81, power: 94, eye: 91, speed: 72, fielding: 96, arm: 94,
          skin: '#e4be9d', hair: 'wavy', facial: 'mustache', stance: 'wide',
        }),
        makeBatter({
          id: 'bench', name: 'Johnny Bench', short: 'J. Bench', nickname: 'Little General',
          num: 5, pos: 'C', bats: 'R', throws: 'R', era: '1967–1983',
          contact: 82, power: 89, eye: 83, speed: 60, fielding: 98, arm: 98,
          skin: '#e0b794', hair: 'classic', facial: 'clean', stance: 'upright', build: 'broad',
        }),
        makeBatter({
          id: 'ozzie', name: 'Ozzie Smith', short: 'O. Smith', nickname: 'The Wizard',
          num: 1, pos: 'SS', bats: 'S', throws: 'R', era: '1978–1996',
          contact: 83, power: 42, eye: 84, speed: 92, fielding: 99, arm: 92,
          skin: '#7c4c31', hair: 'short', facial: 'mustache', stance: 'compact',
        }),
      ],
      pitchers: [
        makePitcher({
          id: 'koufax', name: 'Sandy Koufax', short: 'S. Koufax', nickname: 'Left Arm of God',
          num: 32, pos: 'SP', role: 'SP', bats: 'R', throws: 'L', era: '1955–1966',
          velocity: 96, stuff: 99, control: 88, stamina: 94,
          fielding: 78, arm: 95, speed: 56, contact: 28, power: 22, eye: 30,
          skin: '#e6c1a2', hair: 'classic', facial: 'clean', stance: 'highkick',
          arsenal: [
            { name: 'Rising Fastball', mph: 96 },
            { name: 'Hammer Curve', mph: 77 },
            { name: 'Changeup', mph: 83 },
          ],
        }),
        makePitcher({
          id: 'maddux', name: 'Greg Maddux', short: 'G. Maddux', nickname: 'The Professor',
          num: 31, pos: 'RP', role: 'RP', bats: 'R', throws: 'R', era: '1986–2008',
          velocity: 89, stuff: 92, control: 99, stamina: 92,
          fielding: 98, arm: 86, speed: 62, contact: 42, power: 28, eye: 45,
          skin: '#e9c8aa', hair: 'classic', facial: 'mustache', stance: 'balanced',
          arsenal: [
            { name: 'Two-Seam Sinker', mph: 89 },
            { name: 'Circle Change', mph: 80 },
            { name: 'Cutter', mph: 87 },
            { name: 'Curveball', mph: 74 },
          ],
        }),
        makePitcher({
          id: 'johnson', name: 'Randy Johnson', short: 'R. Johnson', nickname: 'The Big Unit',
          num: 51, pos: 'RP', role: 'RP', bats: 'R', throws: 'L', era: '1988–2009',
          velocity: 99, stuff: 99, control: 79, stamina: 86,
          fielding: 74, arm: 98, speed: 54, contact: 22, power: 26, eye: 26,
          skin: '#e6c2a2', hair: 'long', facial: 'mustache', stance: 'wide', build: 'tall',
          arsenal: [
            { name: 'Rising Fastball', mph: 99 },
            { name: 'Wipeout Slider', mph: 87 },
            { name: 'Splitter', mph: 89 },
          ],
        }),
        makePitcher({
          id: 'hoffman', name: 'Trevor Hoffman', short: 'T. Hoffman', nickname: 'Hells Bells',
          num: 51, pos: 'CL', role: 'CL', bats: 'R', throws: 'R', era: '1993–2010',
          velocity: 91, stuff: 94, control: 95, stamina: 42,
          fielding: 80, arm: 89, speed: 58, contact: 24, power: 20, eye: 28,
          skin: '#e5bf9d', hair: 'classic', facial: 'mustache', stance: 'balanced',
          arsenal: [
            { name: 'Circle Change', mph: 76 },
            { name: '4-Seam Fastball', mph: 91 },
            { name: 'Slider', mph: 83 },
          ],
        }),
      ],
      activePitcherIdx: 0,
      batterIdx: 0,
      shift: 'normal',
      inningRuns: [],
      score: 0,
      hits: 0,
      errors: 0,
    };

    return { away: americanTitans, home: nationalMonarchs };
  }

  LD.PITCH_META = PITCH_META;
  LD.buildTeams = buildTeams;
  LD.createEmptyBattingStats = createEmptyBattingStats;
  LD.createEmptyPitchingStats = createEmptyPitchingStats;
})(window.LD);
