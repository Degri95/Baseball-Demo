/* Legends Diamond - Pitch-by-Pitch Simulation State Machine & Baseball Physics */
window.LD = window.LD || {};

(function (LD) {
  function rand(min = 0, max = 1) {
    return min + Math.random() * (max - min);
  }
  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }
  function gauss() {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  }
  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  // Stadium wall distance in feet as a function of spray angle (deg, -45 = LF line, 0 = CF, +45 = RF line)
  function wallDistanceAt(sprayDeg) {
    const a = Math.abs(sprayDeg);
    if (a >= 45) return 325;
    // Smooth symmetrical-ish classic park: LF line 325, LC 372, CF 405, RC 376, RF line 330
    if (sprayDeg < 0) {
      const t = a / 45;
      return 405 - t * 62 - t * t * 18;
    } else {
      const t = a / 45;
      return 405 - t * 58 - t * t * 17;
    }
  }

  // Standard defensive positions in field feet coordinates (home plate at 0,0; +y toward CF; +x toward RF)
  const BASE_POS = {
    '1B': { x: 63.6, y: 63.6 },
    '2B': { x: 0,    y: 127.3 },
    '3B': { x: -63.6, y: 63.6 },
    'HP': { x: 0,    y: 0 },
  };

  const FIELDER_HOMES = {
    normal: {
      P:  { x: 0,    y: 60.5 },
      C:  { x: 0,    y: -7 },
      '1B': { x: 74, y: 78 },
      '2B': { x: 35, y: 128 },
      SS: { x: -35,  y: 128 },
      '3B': { x: -74, y: 78 },
      LF: { x: -135, y: 255 },
      CF: { x: 0,    y: 300 },
      RF: { x: 135,  y: 255 },
    },
    infield_in: {
      P:  { x: 0,    y: 60.5 },
      C:  { x: 0,    y: -7 },
      '1B': { x: 64, y: 66 },
      '2B': { x: 26, y: 98 },
      SS: { x: -26,  y: 98 },
      '3B': { x: -64, y: 66 },
      LF: { x: -132, y: 248 },
      CF: { x: 0,    y: 288 },
      RF: { x: 132,  y: 248 },
    },
    guard_lines: {
      P:  { x: 0,    y: 60.5 },
      C:  { x: 0,    y: -7 },
      '1B': { x: 70, y: 65 },
      '2B': { x: 32, y: 130 },
      SS: { x: -32,  y: 130 },
      '3B': { x: -70, y: 65 },
      LF: { x: -148, y: 265 },
      CF: { x: 0,    y: 312 },
      RF: { x: 148,  y: 265 },
    },
    of_deep: {
      P:  { x: 0,    y: 60.5 },
      C:  { x: 0,    y: -7 },
      '1B': { x: 75, y: 82 },
      '2B': { x: 38, y: 134 },
      SS: { x: -38,  y: 134 },
      '3B': { x: -75, y: 82 },
      LF: { x: -146, y: 292 },
      CF: { x: 0,    y: 342 },
      RF: { x: 146,  y: 292 },
    },
  };

  // Strike zone normalized coordinates: x in [-1, 1] is plate width, y in [-1, 1] is vertical zone (-1 knees, +1 letters)
  // Manager picks target from 5x5 grid: outer ring = chase/waste, inner 3x3 = strike zone
  const TARGET_COORDS = {
    x: [-1.35, -0.62, 0, 0.62, 1.35],
    y: [1.35, 0.62, 0, -0.62, -1.35], // row 0 = high, row 4 = low
  };

  class BaseballEngine {
    constructor(callbacks = {}) {
      this.cb = callbacks; // onEvent, onUpdate, onFX
      this.reset('home', 'manager');
    }

    reset(userSide = 'home', mode = 'manager') {
      this.teams = LD.buildTeams();
      this.userSide = userSide; // 'home' or 'away'
      this.mode = mode; // 'manager' or 'auto'
      this.speed = 1; // 1, 2, 4, or 0 (instant for sim bursts)
      this.autoGoal = null; // null | 'half' | 'inning' | 'game' | 'continuous'
      this.autoGoalTarget = null;

      this.inning = 1;
      this.half = 'top'; // 'top' = away batting, 'bottom' = home batting
      this.outs = 0;
      this.balls = 0;
      this.strikes = 0;
      this.bases = [null, null, null]; // [1B, 2B, 3B] storing runner object { player, responsiblePitcher, unearned }
      this.inningErrors = 0;

      // Decision tracking
      this.winningPitcher = null;
      this.losingPitcher = null;
      this.savePitcher = null;
      this.lastLeadChangeInfo = null;
      this.pitcherRecordSnapshots = [];

      // Strike zone history (last 5 pitches in current at-bat / recent)
      this.pitchHistory = [];
      this.totalPitchesGame = 0;
      this.playLog = [];

      // Manager selections
      this.selectedPitchIdx = 0;
      this.selectedTarget = { col: 2, row: 2 }; // center default
      this.selectedApproach = 'contact'; // 'contact' | 'power' | 'take' | 'bunt'
      this.stealQueued = false;
      this.aggressiveBaserunning = true;

      // State Machine
      this.phase = 'PREGAME';
      this.phaseTimer = 0;
      this.phaseDuration = 0;
      this.pendingPitch = null;
      this.pendingResult = null;
      this.activePlay = null;
      this.inningChangeText = '';

      this.ensureInningSlot();
      this.logPlay('FIRST PITCH', `Welcome to Legends Diamond! ${this.teams.away.name} (${this.getPitcherFor('away').short}) visit ${this.teams.home.name} (${this.getPitcherFor('home').short}).`, 'info');
    }

    ensureInningSlot() {
      const idx = this.inning - 1;
      while (this.teams.away.inningRuns.length <= idx) this.teams.away.inningRuns.push(0);
      while (this.teams.home.inningRuns.length <= idx) this.teams.home.inningRuns.push(null);
      if (this.half === 'top' && this.teams.away.inningRuns[idx] === null) this.teams.away.inningRuns[idx] = 0;
      if (this.half === 'bottom' && this.teams.home.inningRuns[idx] === null) this.teams.home.inningRuns[idx] = 0;
    }

    getOffenseSide() { return this.half === 'top' ? 'away' : 'home'; }
    getDefenseSide() { return this.half === 'top' ? 'home' : 'away'; }
    getOffense() { return this.teams[this.getOffenseSide()]; }
    getDefense() { return this.teams[this.getDefenseSide()]; }
    getBatter() {
      const off = this.getOffense();
      return off.lineup[off.batterIdx % off.lineup.length];
    }
    getPitcher() {
      const def = this.getDefense();
      return def.pitchers[def.activePitcherIdx];
    }
    getPitcherFor(side) {
      const t = this.teams[side];
      return t.pitchers[t.activePitcherIdx];
    }
    getFielderByPos(team, pos) {
      return team.lineup.find((p) => p.pos === pos) || team.pitchers[team.activePitcherIdx];
    }
    getCatcher(team) {
      return this.getFielderByPos(team, 'C');
    }
    isUserBatting() {
      return this.mode === 'manager' && this.getOffenseSide() === this.userSide;
    }
    isUserPitching() {
      return this.mode === 'manager' && this.getDefenseSide() === this.userSide;
    }
    isWaitingForUser() {
      return this.phase === 'PRE_PITCH' && !this.autoGoal && (this.isUserBatting() || this.isUserPitching());
    }

    getPitcherStaminaPct(pitcher) {
      const used = pitcher.pStats.pitches;
      const cap = pitcher.stamina; // e.g., 95 for Pedro, 42 for Rivera
      return clamp(Math.round((1 - used / (cap * 1.18)) * 100), 0, 100);
    }

    getEffectiveHand(batter, pitcher) {
      if (batter.bats === 'S') return pitcher.throws === 'L' ? 'R' : 'L';
      return batter.bats;
    }

    startGame() {
      if (this.phase !== 'PREGAME') return;
      this.phase = 'PRE_PITCH';
      this.phaseTimer = 0;
      this.selectedPitchIdx = 0;
      this.emitUpdate();
      this.cb.onFX?.({ type: 'organ' });
      if (this.mode === 'auto') {
        this.autoGoal = 'continuous';
      }
    }

    setMode(mode) {
      this.mode = mode;
      if (mode === 'auto' && this.phase !== 'GAME_OVER' && this.phase !== 'PREGAME') {
        this.autoGoal = 'continuous';
      } else if (mode === 'manager') {
        this.autoGoal = null;
      }
      this.emitUpdate();
    }

    setSpeed(speed) {
      this.speed = speed;
      this.emitUpdate();
    }

    setShift(shift) {
      const team = this.teams[this.userSide];
      team.shift = shift;
      this.emitUpdate();
    }

    selectPitch(idx) {
      const p = this.getPitcher();
      this.selectedPitchIdx = clamp(idx, 0, p.arsenal.length - 1);
      this.emitUpdate();
    }

    selectTarget(col, row) {
      this.selectedTarget = { col: clamp(col, 0, 4), row: clamp(row, 0, 4) };
      this.emitUpdate();
    }

    selectApproach(app) {
      this.selectedApproach = app;
      this.emitUpdate();
    }

    toggleSteal() {
      if (!this.bases[0] && !this.bases[1]) return;
      this.stealQueued = !this.stealQueued;
      this.emitUpdate();
    }

    toggleAggressive() {
      this.aggressiveBaserunning = !this.aggressiveBaserunning;
      this.emitUpdate();
    }

    substitutePitcher(side, pitcherIdx) {
      const team = this.teams[side];
      if (!team || pitcherIdx < 0 || pitcherIdx >= team.pitchers.length) return false;
      if (team.activePitcherIdx === pitcherIdx) return false;
      const prev = team.pitchers[team.activePitcherIdx];
      const next = team.pitchers[pitcherIdx];
      team.activePitcherIdx = pitcherIdx;
      if (side === this.getDefenseSide()) {
        this.selectedPitchIdx = 0;
      }
      this.logPlay('BULLPEN', `Pitching change for ${team.shortName}: ${next.name} ("${next.nickname}") enters to relieve ${prev.short}.`, 'info');
      this.cb.onFX?.({ type: 'banner', text: `NEW PITCHER: ${next.short}`, sub: next.nickname, color: team.secondary });
      this.cb.onFX?.({ type: 'organ' });
      this.emitUpdate();
      return true;
    }

    // AI chooses bullpen relief when starter is tired/in trouble
    maybeAIManagePitcher() {
      const defSide = this.getDefenseSide();
      if (this.mode === 'manager' && defSide === this.userSide) return;
      const def = this.teams[defSide];
      const p = def.pitchers[def.activePitcherIdx];
      const stam = this.getPitcherStaminaPct(p);
      const offScore = this.getOffense().score;
      const defScore = def.score;
      const diff = defScore - offScore;

      // Save situation in 9th+ bring closer
      const closerIdx = def.pitchers.findIndex((x) => x.role === 'CL');
      if (this.inning >= 9 && diff >= 1 && diff <= 3 && closerIdx >= 0 && def.activePitcherIdx !== closerIdx) {
        if (def.pitchers[closerIdx].pStats.pitches < 20) {
          this.substitutePitcher(defSide, closerIdx);
          return;
        }
      }
      // Pull tired pitcher
      if (stam < 22 || (p.pStats.r >= 5 && p.pStats.outs >= 6)) {
        const freshIdx = def.pitchers.findIndex((x, idx) => idx !== def.activePitcherIdx && x.pStats.pitches < 18);
        if (freshIdx >= 0) {
          this.substitutePitcher(defSide, freshIdx);
        }
      }
    }

    triggerPitch() {
      if (this.phase !== 'PRE_PITCH') return;
      this.maybeAIManagePitcher();
      this.prepareNextPitch();
      this.phase = 'WINDUP';
      this.phaseTimer = 0;
      this.phaseDuration = 0.56;
      this.emitUpdate();
    }

    // Fast-forward helpers
    simSinglePitch() {
      if (this.phase === 'GAME_OVER') return;
      if (this.phase === 'PREGAME') this.startGame();
      if (this.phase === 'PRE_PITCH') {
        this.triggerPitch();
      }
    }

    simHalfInning() {
      if (this.phase === 'GAME_OVER') return;
      if (this.phase === 'PREGAME') this.startGame();
      this.autoGoal = 'half';
      this.autoGoalTarget = `${this.inning}-${this.half}`;
      if (this.phase === 'PRE_PITCH') this.triggerPitch();
      this.emitUpdate();
    }

    simFullInning() {
      if (this.phase === 'GAME_OVER') return;
      if (this.phase === 'PREGAME') this.startGame();
      this.autoGoal = 'inning';
      this.autoGoalTarget = this.inning;
      if (this.phase === 'PRE_PITCH') this.triggerPitch();
      this.emitUpdate();
    }

    simToEndInstant() {
      if (this.phase === 'PREGAME') this.startGame();
      if (this.phase === 'GAME_OVER') return;
      let guard = 0;
      while (this.phase !== 'GAME_OVER' && guard < 1800) {
        guard++;
        if (this.phase === 'PRE_PITCH') {
          this.maybeAIManagePitcher();
          this.prepareNextPitch();
          this.resolvePitchOutcome(this.pendingPitch, true);
        } else if (this.phase === 'WINDUP' || this.phase === 'PITCH_FLIGHT' || this.phase === 'BALL_IN_PLAY' || this.phase === 'RESOLUTION' || this.phase === 'BETWEEN_PLAY') {
          if (this.pendingPitch && !this.pendingResult) {
            this.resolvePitchOutcome(this.pendingPitch, true);
          }
          if (this.pendingResult) {
            this.finalizePendingPlay(true);
          } else {
            this.phase = 'PRE_PITCH';
          }
        } else if (this.phase === 'INNING_CHANGE') {
          this.advanceHalfInning(true);
        }
      }
      this.autoGoal = null;
      this.emitUpdate();
    }

    stopAutoGoal() {
      if (this.autoGoal && this.autoGoal !== 'continuous') {
        this.autoGoal = null;
        this.autoGoalTarget = null;
      }
    }

    // Core simulation tick driven by requestAnimationFrame
    update(rawDt) {
      const dt = Math.min(rawDt, 0.05); // prevent tab-switch jumps
      if (this.phase === 'PREGAME' || this.phase === 'GAME_OVER') return;

      const mult = this.autoGoal ? Math.max(this.speed, 2.5) : this.speed;
      const effDt = dt * mult;

      if (this.phase === 'PRE_PITCH') {
        if (this.autoGoal) {
          this.triggerPitch();
        }
        return;
      }

      this.phaseTimer += effDt;

      if (this.phase === 'WINDUP') {
        if (this.phaseTimer >= this.phaseDuration) {
          this.phase = 'PITCH_FLIGHT';
          this.phaseTimer = 0;
          const mph = this.pendingPitch.mph;
          this.phaseDuration = clamp(0.42 + (100 - mph) * 0.008, 0.36, 0.56);
          this.emitUpdate();
        }
        return;
      }

      if (this.phase === 'PITCH_FLIGHT') {
        if (this.phaseTimer >= this.phaseDuration) {
          this.resolvePitchOutcome(this.pendingPitch, false);
        }
        return;
      }

      if (this.phase === 'BALL_IN_PLAY') {
        if (this.phaseTimer >= this.phaseDuration) {
          this.phase = 'RESOLUTION';
          this.phaseTimer = 0;
          this.phaseDuration = this.pendingResult.hr ? 1.55 : 0.72;
          this.applyPlayEffects(this.pendingResult, false);
          this.emitUpdate();
        }
        return;
      }

      if (this.phase === 'RESOLUTION' || this.phase === 'BETWEEN_PLAY') {
        if (this.phaseTimer >= this.phaseDuration) {
          this.finalizePendingPlay(false);
        }
        return;
      }

      if (this.phase === 'INNING_CHANGE') {
        if (this.phaseTimer >= this.phaseDuration) {
          this.advanceHalfInning(false);
        }
      }
    }

    chooseAIPitch(pitcher, batter) {
      const idx = Math.floor(Math.random() * pitcher.arsenal.length);
      // Situational weighting: realistic MLB strike-vs-waste distribution
      let col, row;
      if (this.balls >= 3) {
        // Challenge the zone ~80% of the time, nibble edge ~20%
        if (Math.random() < 0.80) {
          col = pick([1, 2, 3]);
          row = pick([1, 2, 3]);
        } else {
          const edge = pick([[0, 2], [4, 2], [2, 4], [1, 4], [3, 4], [0, 3], [4, 3]]);
          col = edge[0]; row = edge[1];
        }
      } else if (this.strikes === 2) {
        // Expand edges / chase pitches
        const edge = pick([
          [0, 3], [4, 3], [1, 4], [3, 4], [2, 0], [0, 1], [4, 1], [1, 3], [3, 1], [1, 2], [3, 2],
        ]);
        col = edge[0];
        row = edge[1];
      } else {
        col = pick([1, 2, 3, 1, 2, 3, 0, 4]);
        row = pick([1, 2, 3, 1, 2, 3, 0, 4]);
      }
      return { pitchIdx: idx, col, row };
    }

    prepareNextPitch() {
      const pitcher = this.getPitcher();
      const batter = this.getBatter();
      const def = this.getDefense();

      let pitchIdx, col, row;
      if (this.isUserPitching()) {
        pitchIdx = this.selectedPitchIdx;
        col = this.selectedTarget.col;
        row = this.selectedTarget.row;
      } else {
        const ai = this.chooseAIPitch(pitcher, batter);
        pitchIdx = ai.pitchIdx;
        col = ai.col;
        row = ai.row;
      }

      // Batter approach
      let approach;
      if (this.isUserBatting()) {
        approach = this.selectedApproach;
      } else {
        if (this.balls === 3 && this.strikes === 0 && Math.random() < 0.72) {
          approach = 'take';
        } else if (batter.power >= 88 && this.strikes < 2 && Math.random() < 0.56) {
          approach = 'power';
        } else if (batter.speed >= 86 && this.outs < 2 && this.bases[0] && Math.random() < 0.08 && batter.power < 70) {
          approach = 'bunt';
        } else {
          approach = 'contact';
        }
      }

      const stealAttempt = this.isUserBatting()
        ? (this.stealQueued && (this.bases[0] || this.bases[1]))
        : (this.outs < 2 && !this.bases[2] && (this.bases[0] && !this.bases[1] && this.bases[0].player.speed >= 86 && Math.random() < (this.bases[0].player.speed - 76) * 0.011));
      this.stealQueued = false;

      const arsenalItem = pitcher.arsenal[pitchIdx] || pitcher.arsenal[0];
      const meta = LD.PITCH_META[arsenalItem.name] || LD.PITCH_META['4-Seam Fastball'];

      // Fatigue impact
      const stam = this.getPitcherStaminaPct(pitcher);
      const fatigue = stam < 35 ? (35 - stam) / 35 : 0; // 0 to 1
      const mph = Math.round((arsenalItem.mph + gauss() * 1.15 - fatigue * 4.2) * 10) / 10;

      // Target + control scatter
      const targetX = TARGET_COORDS.x[col];
      const targetY = TARGET_COORDS.y[row];
      const controlErr = (112 - pitcher.control) / 100 + fatigue * 0.45; // lower control = bigger miss
      const actualX = clamp(targetX + gauss() * 0.40 * controlErr, -1.85, 1.85);
      const actualY = clamp(targetY + gauss() * 0.40 * controlErr, -1.85, 1.85);

      // Handedness break direction
      const handSign = pitcher.throws === 'R' ? 1 : -1;
      const breakX = meta.breakX * handSign * (0.85 + pitcher.stuff / 300 - fatigue * 0.25);
      const breakZ = meta.breakZ * (0.85 + pitcher.stuff / 300 - fatigue * 0.22);

      // Check platoon advantage
      const bHand = this.getEffectiveHand(batter, pitcher);
      const platoonEdge = bHand !== pitcher.throws ? 1 : -1; // +1 favors batter, -1 favors pitcher

      // HBP check (rare wild inside pitch)
      const hbp = (Math.abs(actualX) > 1.48 && ((bHand === 'R' && actualX < 0) || (bHand === 'L' && actualX > 0)) && Math.random() < (0.045 + controlErr * 0.09));

      // Defensive shift active
      const shift = def.shift || 'normal';

      this.pendingPitch = {
        pitcher, batter, def, off: this.getOffense(),
        name: arsenalItem.name,
        code: meta.code,
        color: meta.color,
        meta,
        mph,
        spin: Math.round(meta.spin * (0.94 + Math.random() * 0.12 - fatigue * 0.08)),
        targetX, targetY,
        actualX, actualY,
        breakX, breakZ,
        approach,
        stealAttempt,
        platoonEdge,
        fatigue,
        hbp,
        shift,
        pitchNum: ++this.totalPitchesGame,
      };
      this.pendingResult = null;
    }

    // Resolve pitch arrival at plate
    resolvePitchOutcome(p, silent) {
      const { batter, pitcher, def, off } = p;
      pitcher.pStats.pitches++;
      const catcher = this.getCatcher(def);
      const frameBonus = (catcher.fielding - 75) * 0.0028;
      const inZone = Math.abs(p.actualX) <= (1.0 + frameBonus) && Math.abs(p.actualY) <= (1.0 + frameBonus);
      const borderZone = Math.abs(p.actualX) <= 1.18 && Math.abs(p.actualY) <= 1.18;

      // HBP
      if (p.hbp) {
        pitcher.pStats.balls++;
        pitcher.pStats.hbp++;
        batter.stats.pa++;
        batter.stats.hbp++;
        this.recordPitchHistory(p, 'HBP', 'ball');
        this.pendingResult = {
          kind: 'HBP',
          badge: 'HBP',
          banner: 'HIT BY PITCH',
          bannerColor: '#e8a838',
          log: `${pitcher.short} loses control of a ${p.mph} mph ${p.name} and plunks ${batter.name}! He trots down to first.`,
        };
        if (silent) {
          this.applyPlayEffects(this.pendingResult, true);
          this.finalizePendingPlay(true);
        } else {
          this.phase = 'BETWEEN_PLAY';
          this.phaseTimer = 0;
          this.phaseDuration = 0.9;
          this.applyPlayEffects(this.pendingResult, false);
          this.cb.onFX?.({ type: 'glove', intensity: 0.7 });
          this.cb.onFX?.({ type: 'banner', text: 'HIT BY PITCH', sub: batter.short, color: '#e8a838' });
          this.emitUpdate();
        }
        return;
      }

      // Steal attempt resolves during pitch if batter takes or whiffs (simplified realistic trigger)
      let swingProb = 0;
      const eyeFactor = batter.eye / 100;
      if (p.approach === 'take') {
        swingProb = 0.0;
      } else if (p.approach === 'bunt') {
        swingProb = inZone ? 0.92 : (borderZone ? 0.52 : 0.14);
      } else {
        if (inZone) {
          swingProb = 0.67 + (p.approach === 'power' ? 0.08 : 0.02) + (this.strikes === 2 ? 0.17 : 0);
        } else if (borderZone) {
          swingProb = 0.38 - (eyeFactor - 0.78) * 0.42 + (this.strikes === 2 ? 0.16 : 0);
        } else {
          const chaseResist = (eyeFactor - 0.65) * 0.55;
          swingProb = clamp(0.22 - chaseResist + (pitcher.stuff - 86) * 0.004 + (p.meta.whiffMod - 1) * 0.15, 0.05, 0.36);
        }
        if (this.balls === 3 && this.strikes < 2 && !inZone) swingProb *= 0.38;
      }

      const swings = Math.random() < swingProb;

      if (!swings) {
        if (inZone) {
          this.strikes++;
          pitcher.pStats.strikes++;
          this.recordPitchHistory(p, this.strikes === 3 ? 'K Looking' : 'Called Strike', 'strike');
          if (this.strikes >= 3) {
            this.pendingResult = {
              kind: 'K_LOOKING',
              badge: 'K',
              banner: 'STRUCK OUT LOOKING!',
              bannerColor: '#e0533c',
              log: `FROZEN! ${pitcher.short} paints the corner with a ${p.mph} mph ${p.name} and ${batter.name} goes down looking!`,
            };
          } else {
            this.pendingResult = {
              kind: 'CALLED_STRIKE',
              badge: 'CS',
              log: `${pitcher.short} spots a ${p.mph} mph ${p.name} on the edge — called strike ${this.strikes}.`,
            };
          }
        } else {
          this.balls++;
          pitcher.pStats.balls++;
          this.recordPitchHistory(p, this.balls === 4 ? 'Ball Four' : 'Ball', 'ball');
          if (this.balls >= 4) {
            this.pendingResult = {
              kind: 'WALK',
              badge: 'BB',
              banner: 'BALL FOUR — WALK',
              bannerColor: '#50bf7e',
              log: `${batter.name} lays off a ${p.mph} mph ${p.name} and draws a sharp four-ball walk off ${pitcher.short}.`,
            };
          } else {
            this.pendingResult = {
              kind: 'BALL',
              badge: 'B',
              log: `${p.name} (${p.mph} mph) misses outside the zone — ball ${this.balls}.`,
            };
          }
        }

        // Check steal on a non-in-play pitch if game not ended by K or BB with 3 outs
        if (p.stealAttempt && !['K_LOOKING', 'WALK'].includes(this.pendingResult.kind)) {
          this.pendingResult.stealEvent = this.computeStealOutcome(def, catcher, pitcher);
        }

        if (silent) {
          this.applyPlayEffects(this.pendingResult, true);
          this.finalizePendingPlay(true);
        } else {
          this.phase = 'BETWEEN_PLAY';
          this.phaseTimer = 0;
          this.phaseDuration = ['K_LOOKING', 'WALK'].includes(this.pendingResult.kind) ? 0.92 : (this.pendingResult.stealEvent ? 0.95 : 0.48);
          this.applyPlayEffects(this.pendingResult, false);
          this.emitUpdate();
        }
        return;
      }

      // Batter swings!
      const contactSkill = batter.contact + (p.approach === 'contact' ? 7 : p.approach === 'power' ? -8 : p.approach === 'bunt' ? 14 : 0);
      const stuffPenalty = (pitcher.stuff - 80) * 0.40 * p.meta.whiffMod - p.fatigue * 10;
      const zonePenalty = inZone ? 0 : (borderZone ? 11 : 28);
      const platoonAdj = p.platoonEdge * 1.6;

      const contactChance = clamp(0.79 + (contactSkill - 82) * 0.0045 - stuffPenalty * 0.0055 - zonePenalty * 0.0065 + platoonAdj * 0.008, 0.38, 0.96);
      const madeContact = Math.random() < contactChance;

      if (!madeContact) {
        this.strikes++;
        pitcher.pStats.strikes++;
        this.recordPitchHistory(p, this.strikes === 3 ? 'Swinging K' : 'Swinging Strike', 'strike');
        if (this.strikes >= 3) {
          this.pendingResult = {
            kind: 'K_SWINGING',
            badge: 'K',
            banner: 'STRUCK HIM OUT!',
            bannerColor: '#e0533c',
            log: pick([
              `WHIFF! ${pitcher.short} blows a nasty ${p.mph} mph ${p.name} right past ${batter.name}! Strike three!`,
              `He chased the ${p.mph} mph ${p.name}! ${pitcher.short} records the punch-out against ${batter.short}!`,
              `Filthy break! ${batter.name} swings over the top of a ${p.name} from ${pitcher.short}. Sit down!`,
            ]),
          };
        } else {
          this.pendingResult = {
            kind: 'SWING_STRIKE',
            badge: 'SS',
            log: `${batter.short} comes up empty on a ${p.mph} mph ${p.name}. Strike ${this.strikes}.`,
          };
        }
        if (p.stealAttempt && this.pendingResult.kind !== 'K_SWINGING') {
          this.pendingResult.stealEvent = this.computeStealOutcome(def, catcher, pitcher);
        }
        if (silent) {
          this.applyPlayEffects(this.pendingResult, true);
          this.finalizePendingPlay(true);
        } else {
          this.phase = 'BETWEEN_PLAY';
          this.phaseTimer = 0;
          this.phaseDuration = this.pendingResult.kind === 'K_SWINGING' ? 0.96 : 0.48;
          this.applyPlayEffects(this.pendingResult, false);
          this.emitUpdate();
        }
        return;
      }

      // Bunt handling
      if (p.approach === 'bunt') {
        if (Math.random() < 0.34) {
          this.strikes++;
          pitcher.pStats.strikes++;
          this.recordPitchHistory(p, 'Foul Bunt', 'foul');
          if (this.strikes >= 3) {
            this.pendingResult = {
              kind: 'K_SWINGING', badge: 'K', banner: 'FOULED BUNT — OUT!', bannerColor: '#e0533c',
              log: `${batter.name} fouls off the two-strike bunt attempt for strike three!`,
            };
          } else {
            this.pendingResult = {
              kind: 'FOUL', badge: 'F',
              log: `${batter.short} squares around and fouls off the ${p.name}.`,
            };
          }
          if (silent) {
            this.applyPlayEffects(this.pendingResult, true);
            this.finalizePendingPlay(true);
          } else {
            this.phase = 'BETWEEN_PLAY';
            this.phaseTimer = 0;
            this.phaseDuration = 0.56;
            this.applyPlayEffects(this.pendingResult, false);
            this.emitUpdate();
          }
          return;
        }
        const buntPlay = this.simulateBuntInPlay(p);
        this.recordPitchHistory(p, 'In Play (Bunt)', 'inplay');
        this.pendingResult = buntPlay;
        if (silent) {
          this.applyPlayEffects(this.pendingResult, true);
          this.finalizePendingPlay(true);
        } else {
          this.activePlay = buntPlay.anim;
          this.phase = 'BALL_IN_PLAY';
          this.phaseTimer = 0;
          this.phaseDuration = buntPlay.anim.duration;
          this.cb.onFX?.({ type: 'bat', exitVelo: 62 });
          this.emitUpdate();
        }
        return;
      }

      // Foul ball vs fair ball
      const foulProb = 0.36 + (this.strikes === 2 ? 0.08 : 0) + (borderZone ? 0.09 : 0) - (inZone ? 0.05 : 0);
      if (Math.random() < foulProb) {
        if (this.strikes < 2) this.strikes++;
        pitcher.pStats.strikes++;
        this.recordPitchHistory(p, 'Foul Ball', 'foul');
        this.pendingResult = {
          kind: 'FOUL',
          badge: 'F',
          log: pick([
            `${batter.short} spoils a ${p.mph} mph ${p.name}, fouling it back into the screen.`,
            `Good battle! ${batter.name} fights off the ${p.name} and stays alive.`,
            `Sliced foul down the line by ${batter.short} off ${pitcher.short}'s ${p.mph} mph ${p.name}.`,
          ]),
        };
        if (silent) {
          this.applyPlayEffects(this.pendingResult, true);
          this.finalizePendingPlay(true);
        } else {
          this.phase = 'BETWEEN_PLAY';
          this.phaseTimer = 0;
          this.phaseDuration = 0.5;
          this.applyPlayEffects(this.pendingResult, false);
          this.emitUpdate();
        }
        return;
      }

      // FAIR BALL IN PLAY! Physics & Defensive Resolution
      pitcher.pStats.strikes++;
      this.recordPitchHistory(p, 'In Play', 'inplay');
      const bip = this.simulateBattedBall(p);
      this.pendingResult = bip;
      if (silent) {
        this.applyPlayEffects(bip, true);
        this.finalizePendingPlay(true);
      } else {
        this.activePlay = bip.anim;
        this.phase = 'BALL_IN_PLAY';
        this.phaseTimer = 0;
        this.phaseDuration = bip.anim.duration;
        this.cb.onFX?.({ type: 'bat', exitVelo: bip.exitVelo, hr: bip.hr });
        if (bip.exitVelo >= 102) {
          this.cb.onFX?.({ type: 'shake', intensity: bip.hr ? 1.0 : 0.45 });
        }
        this.emitUpdate();
      }
    }

    computeStealOutcome(def, catcher, pitcher) {
      const targetBase = this.bases[1] && !this.bases[2] ? 2 : 1; // stealing 3B or 2B
      const runnerObj = this.bases[targetBase - 1];
      if (!runnerObj || this.bases[targetBase]) return null;
      const runner = runnerObj.player;
      const safeProb = clamp(0.56 + (runner.speed - catcher.arm) * 0.0085 + (targetBase === 2 ? -0.1 : 0.04) + (pitcher.throws === 'L' ? -0.05 : 0.03), 0.25, 0.91);
      const safe = Math.random() < safeProb;
      return { from: targetBase - 1, to: targetBase, runner: runnerObj, safe };
    }

    simulateBuntInPlay(p) {
      const { batter, def } = p;
      const sprayDeg = Math.random() < 0.5 ? rand(-32, -10) : rand(10, 32);
      const dist = rand(24, 58);
      const rad = (sprayDeg * Math.PI) / 180;
      const landX = Math.sin(rad) * dist;
      const landY = Math.cos(rad) * dist;
      const speedBeat = batter.speed >= 88 && Math.random() < 0.34;
      const anim = {
        startX: 0, startY: 0, endX: landX, endY: landY,
        peakZ: 6, duration: 1.05, kind: 'ground',
        fielderPos: sprayDeg < 0 ? '3B' : '1B',
        exitVelo: 58, launchAngle: -4, distance: Math.round(dist),
        hr: false,
      };
      if (speedBeat) {
        return {
          kind: 'SINGLE', badge: '1B', banner: 'BUNT SINGLE!', bannerColor: '#d4a84b',
          exitVelo: 58, launchAngle: -4, distance: Math.round(dist), anim,
          log: `${batter.name} lays down a gorgeous bunt and legs it out with blazing speed!`,
        };
      }
      return {
        kind: this.outs < 2 && (this.bases[0] || this.bases[1]) ? 'SAC_BUNT' : 'GROUND_OUT',
        badge: this.outs < 2 && (this.bases[0] || this.bases[1]) ? 'SH' : 'GO',
        banner: 'OUT AT FIRST', bannerColor: '#c9c2b2',
        exitVelo: 58, launchAngle: -5, distance: Math.round(dist), anim,
        log: `${batter.short} drops a sacrifice bunt — fielded cleanly and fired to first for the out.`,
      };
    }

    simulateBattedBall(p) {
      const { batter, pitcher, def, shift } = p;
      const bHand = this.getEffectiveHand(batter, pitcher);

      // Contact quality (0 = weak dribbler, 1 = barrel!)
      const barrelSkill = (batter.contact * 0.45 + batter.power * 0.55 - (pitcher.stuff - 72) * 0.28 + p.platoonEdge * 1.6 + (p.approach === 'power' ? 6 : 0)) / 100;
      const quality = clamp(0.47 + (barrelSkill - 0.58) * 0.52 + gauss() * 0.25 + (p.fatigue * 0.09), 0.08, 1.0);

      // Exit velocity (62 - 117 mph)
      const exitVelo = Math.round(clamp(70 + quality * 37 + (batter.power - 70) * 0.27 + (p.approach === 'power' ? 3.8 : 0) + gauss() * 3.8, 62, 117) * 10) / 10;

      // Launch angle (-10° to +56°)
      const powerLift = p.approach === 'power' ? 7.5 : (p.approach === 'contact' ? -2 : 0);
      const groundTend = p.meta.groundMod * 20;
      const launchAngle = Math.round(clamp(13 + powerLift - groundTend + (batter.power - 75) * 0.17 + gauss() * 14.5, -10, 56));

      // Spray angle (-43° LF to +43° RF); pull tendency by handedness
      const pullBias = bHand === 'L' ? 11 : -11;
      const sprayDeg = clamp(pullBias + gauss() * 23, -43.5, 43.5);
      const rad = (sprayDeg * Math.PI) / 180;

      // Distance calculation (realistic MLB-like drag curve)
      let distance;
      let ballKind;
      if (launchAngle <= 6) {
        ballKind = 'ground';
        distance = clamp(45 + exitVelo * 1.04 + launchAngle * 5.0 + rand(-18, 24), 32, 175);
      } else if (launchAngle <= 21) {
        ballKind = 'line';
        distance = clamp(118 + (exitVelo - 72) * 3.15 + (launchAngle - 6) * 7.6 + rand(-15, 20), 100, 385);
      } else if (launchAngle <= 40) {
        ballKind = 'fly';
        const angleFactor = 1 - Math.abs(launchAngle - 28.5) * 0.018;
        distance = clamp((exitVelo - 57.5) * 7.25 * angleFactor + rand(-18, 22), 160, 462);
      } else {
        ballKind = 'popup';
        distance = clamp(65 + (exitVelo - 60) * 2.2 - (launchAngle - 40) * 3.2 + rand(-10, 18), 35, 190);
      }

      const wallDist = wallDistanceAt(sprayDeg);
      const isHR = (ballKind === 'fly' || ballKind === 'line') && distance >= wallDist;
      if (isHR) {
        distance = Math.max(distance, wallDist + rand(8, 38));
      }

      const endX = Math.sin(rad) * distance;
      const endY = Math.cos(rad) * distance;
      const peakZ = ballKind === 'ground' ? 6 : ballKind === 'line' ? 28 : ballKind === 'popup' ? 115 : Math.max(48, Math.sin(launchAngle * Math.PI / 180) * distance * 0.56);
      const duration = isHR ? 2.15 : ballKind === 'ground' ? clamp(0.88 + distance / 260, 0.9, 1.45) : ballKind === 'line' ? 1.15 : ballKind === 'popup' ? 1.5 : clamp(1.35 + distance / 460, 1.4, 2.05);

      // Find closest fielder based on shift
      const homes = FIELDER_HOMES[shift] || FIELDER_HOMES.normal;
      let closestPos = 'CF';
      let closestDist = 9999;
      Object.entries(homes).forEach(([pos, pt]) => {
        if (pos === 'C') return;
        const d = Math.hypot(endX - pt.x, endY - pt.y);
        if (d < closestDist) {
          closestDist = d;
          closestPos = pos;
        }
      });

      const fielder = this.getFielderByPos(def, closestPos);
      const fieldRating = fielder.fielding / 100;
      const speedRating = fielder.speed / 100;

      const anim = {
        startX: 0, startY: 0, endX, endY, peakZ, duration,
        kind: ballKind, fielderPos: closestPos,
        exitVelo, launchAngle, distance: Math.round(distance),
        hr: isHR,
      };

      // HOME RUN!
      if (isHR) {
        const runnersOn = (this.bases[0] ? 1 : 0) + (this.bases[1] ? 1 : 0) + (this.bases[2] ? 1 : 0);
        const hrLabel = runnersOn === 3 ? 'GRAND SLAM!' : runnersOn === 2 ? '3-RUN HOME RUN!' : runnersOn === 1 ? '2-RUN HOMER!' : 'HOME RUN!';
        const loc = sprayDeg < -18 ? 'left field' : sprayDeg > 18 ? 'right field' : 'dead center';
        return {
          kind: 'HR', hr: true, badge: 'HR',
          banner: `${hrLabel} ${Math.round(distance)} FT`,
          bannerColor: '#f0b942',
          exitVelo, launchAngle, distance: Math.round(distance),
          anim,
          log: pick([
            `CRUSHED!! ${batter.name} ("${batter.nickname}") launches a ${Math.round(distance)}-foot moonshot to ${loc}! (${exitVelo} mph, ${launchAngle}° LA) — ${hrLabel}`,
            `GOODBYE BASEBALL! ${batter.name} turns on ${pitcher.short}'s ${p.mph} mph ${p.name} and sends it into the ${loc} seats! ${Math.round(distance)} ft!`,
            `OH MY! A towering ${exitVelo} mph blast by ${batter.name} sails ${Math.round(distance)} feet over the ${loc} wall!`,
          ]),
        };
      }

      // Resolve non-HR batted balls
      if (ballKind === 'popup') {
        const dropErr = Math.random() < (0.015 - (fieldRating - 0.8) * 0.01);
        if (dropErr) {
          return {
            kind: 'ERROR', badge: 'E', banner: `ERROR ON ${closestPos}!`, bannerColor: '#e8a838',
            exitVelo, launchAngle, distance: Math.round(distance), anim, fielder,
            log: `${fielder.name} drifts under a high popup from ${batter.short}... and drops it! Error on ${closestPos}.`,
          };
        }
        return {
          kind: 'FLY_OUT', badge: 'FO', banner: 'POPPED OUT', bannerColor: '#c9c2b2',
          exitVelo, launchAngle, distance: Math.round(distance), anim, fielder,
          log: `${batter.short} pops it straight up — ${fielder.name} camps under it for the out.`,
        };
      }

      if (ballKind === 'ground') {
        // Check hit through hole vs fielded out vs error vs double play
        const gapFactor = closestDist / 56; // > 0.65 means hit hard into a hole
        const hitChance = clamp(0.08 + (exitVelo - 85) * 0.0070 + (gapFactor - 0.52) * 0.28 - (fieldRating - 0.84) * 0.34 - (shift === 'infield_in' ? 0.04 : 0), 0.06, 0.42);
        const errorChance = clamp(0.042 - (fieldRating - 0.82) * 0.032, 0.01, 0.06);

        if (Math.random() < hitChance) {
          const isDouble = distance > 158 && Math.abs(sprayDeg) > 31 && batter.speed >= 74 && Math.random() < 0.32;
          return {
            kind: isDouble ? 'DOUBLE' : 'SINGLE',
            badge: isDouble ? '2B' : '1B',
            banner: isDouble ? 'DOUBLE DOWN THE LINE!' : 'BASE HIT!',
            bannerColor: isDouble ? '#45b8d9' : '#66c96e',
            exitVelo, launchAngle, distance: Math.round(distance), anim,
            log: isDouble
              ? `${batter.name} rips a sizzling grounder right down the chalk line past ${fielder.short} — racing into second for a double!`
              : `${batter.short} pokes a ${exitVelo} mph grounder through the hole past ${fielder.short} for a clean single!`,
          };
        }
        if (Math.random() < errorChance) {
          return {
            kind: 'ERROR', badge: 'E', banner: `ERROR — ${closestPos}!`, bannerColor: '#e8a838',
            exitVelo, launchAngle, distance: Math.round(distance), anim, fielder,
            log: `Hard hopper kicks off ${fielder.name}'s glove! Safe at first on the error.`,
          };
        }
        // Double play opportunity: runner on 1B, <2 outs, infielder fields it
        const canDP = this.bases[0] && this.outs < 2 && ['SS', '2B', '3B', '1B', 'P'].includes(closestPos);
        const dpChance = canDP ? clamp(0.46 + (fieldRating - 0.82) * 0.4 - (batter.speed - 78) * 0.006, 0.22, 0.68) : 0;
        if (canDP && Math.random() < dpChance) {
          return {
            kind: 'DOUBLE_PLAY', badge: 'DP', banner: 'DOUBLE PLAY!', bannerColor: '#e0533c',
            exitVelo, launchAngle, distance: Math.round(distance), anim, fielder,
            log: pick([
              `TWIN KILLING! ${fielder.name} scoops it up, feeds second, and they turn a crisp 6-4-3 double play to end the threat!`,
              `Tailor-made! ${batter.short} grounds sharply to ${fielder.name} — one, two, DOUBLE PLAY!`,
            ]),
          };
        }
        return {
          kind: 'GROUND_OUT', badge: 'GO', banner: 'GROUND OUT', bannerColor: '#c9c2b2',
          exitVelo, launchAngle, distance: Math.round(distance), anim, fielder,
          log: `${batter.short} bounces one to ${fielder.name} (${closestPos}), who fires smoothly across to first for the out.`,
        };
      }

      // Line drives & Fly balls (non-HR)
      const reach = (closestDist / (78 + speedRating * 38));
      let catchProb;
      if (ballKind === 'line') {
        catchProb = clamp(0.58 - (exitVelo - 90) * 0.009 - (reach - 0.46) * 0.42 + (fieldRating - 0.84) * 0.26, 0.16, 0.78);
      } else {
        // fly ball
        catchProb = clamp(0.91 - (reach - 0.48) * 0.54 - (distance > wallDist - 10 ? 0.26 : 0) + (fieldRating - 0.84) * 0.20 + (shift === 'of_deep' ? 0.06 : 0), 0.28, 0.96);
      }

      if (Math.random() < catchProb) {
        // Sacrifice fly chance if runner on 3B, < 2 outs, fly ball deep enough
        const isSacFly = ballKind === 'fly' && this.bases[2] && this.outs < 2 && distance >= 225;
        return {
          kind: isSacFly ? 'SAC_FLY' : 'FLY_OUT',
          badge: isSacFly ? 'SF' : 'FO',
          banner: isSacFly ? 'SACRIFICE FLY!' : (reach > 0.72 ? 'WEB GEM!' : 'FLY OUT'),
          bannerColor: isSacFly ? '#d4a84b' : '#c9c2b2',
          exitVelo, launchAngle, distance: Math.round(distance), anim, fielder,
          log: isSacFly
            ? `${batter.short} lifts a deep fly ball caught by ${fielder.name} — ${this.bases[2].player.short} tags up and races home! Sacrifice fly!`
            : (reach > 0.72
              ? `UNBELIEVABLE CATCH! ${fielder.name} covers serious ground and tracks down ${batter.name}'s ${exitVelo} mph drive!`
              : `${batter.short} sends a ${Math.round(distance)}-foot fly ball — ${fielder.name} settles under it for the out.`),
        };
      }

      // Hit! Single, Double, or Triple
      const isTriple = (distance >= wallDist - 32 && Math.abs(sprayDeg) >= 12 && batter.speed >= 78 && Math.random() < 0.35) || (distance >= 352 && batter.speed >= 86 && Math.random() < 0.35);
      const isDouble = !isTriple && (distance >= 318 || (ballKind === 'line' && distance >= 268 && Math.random() < 0.34) || (distance >= wallDist - 14));
      if (isTriple) {
        return {
          kind: 'TRIPLE', badge: '3B', banner: 'TRIPLE!', bannerColor: '#b978e6',
          exitVelo, launchAngle, distance: Math.round(distance), anim,
          log: `IN THE GAP! ${batter.name} tattoos a ${exitVelo} mph rocket off the wall (${Math.round(distance)} ft) and flies all the way to third!`,
        };
      }
      if (isDouble) {
        return {
          kind: 'DOUBLE', badge: '2B', banner: 'DOUBLE!', bannerColor: '#45b8d9',
          exitVelo, launchAngle, distance: Math.round(distance), anim,
          log: `${batter.name} smokes a ${exitVelo} mph drive off the turf (${Math.round(distance)} ft) — cruising into second with a stand-up double!`,
        };
      }
      return {
        kind: 'SINGLE', badge: '1B', banner: 'BASE HIT!', bannerColor: '#66c96e',
        exitVelo, launchAngle, distance: Math.round(distance), anim,
        log: `${batter.short} ropes a crisp ${exitVelo} mph ${ballKind === 'line' ? 'line drive' : 'bloop'} into the outfield for a base hit!`,
      };
    }

    scoreRunner(runnerObj, isBatter, rbiCredit = true, unearned = false) {
      const off = this.getOffense();
      const def = this.getDefense();
      const scorer = runnerObj.player;
      const batter = this.getBatter();
      const respPitcher = runnerObj.responsiblePitcher || this.getPitcher();

      scorer.stats.r++;
      if (rbiCredit) batter.stats.rbi++;

      const idx = this.inning - 1;
      const prevOffScore = off.score;
      const prevDefScore = def.score;
      off.score++;
      off.inningRuns[idx] = (off.inningRuns[idx] || 0) + 1;

      respPitcher.pStats.r++;
      if (!unearned && !runnerObj.unearned && this.inningErrors === 0) {
        respPitcher.pStats.er++;
      }

      // Track pitcher of record for go-ahead runs
      if (prevOffScore <= prevDefScore && off.score > def.score) {
        this.winningPitcher = this.getPitcherFor(this.getOffenseSide());
        this.losingPitcher = respPitcher;
      }
    }

    applyPlayEffects(res, silent) {
      const batter = this.getBatter();
      const pitcher = this.getPitcher();
      const off = this.getOffense();
      const def = this.getDefense();

      const runnerObj = { player: batter, responsiblePitcher: pitcher, unearned: false };
      let playRuns = 0;
      const prevScore = off.score;

      // Steal resolution on non-in-play pitches
      if (res.stealEvent) {
        const st = res.stealEvent;
        if (st.safe) {
          this.bases[st.to] = st.runner;
          this.bases[st.from] = null;
          st.runner.player.stats.sb++;
          this.logPlay('SB', `SAFE! ${st.runner.player.name} swipes ${st.to === 2 ? 'third' : 'second'} base with a head-first slide!`, 'hit');
          if (!silent) {
            this.cb.onFX?.({ type: 'banner', text: 'STOLEN BASE!', sub: st.runner.player.short, color: '#66c96e' });
            this.cb.onFX?.({ type: 'crowd', level: 0.45, duration: 1.0 });
            this.cb.onFX?.({ type: 'dust', baseIdx: st.to });
          }
        } else {
          this.bases[st.from] = null;
          st.runner.player.stats.cs++;
          this.outs++;
          pitcher.pStats.outs++;
          this.logPlay('CS', `CAUGHT STEALING! Gunned down at ${st.to === 2 ? 'third' : 'second'} by ${this.getCatcher(def).name}!`, 'out');
          if (!silent) {
            this.cb.onFX?.({ type: 'banner', text: 'CAUGHT STEALING!', sub: 'OUT', color: '#e0533c' });
            this.cb.onFX?.({ type: 'dust', baseIdx: st.to });
          }
        }
      }

      const endAB = (isAB = true) => {
        batter.stats.pa++;
        if (isAB) batter.stats.ab++;
        pitcher.pStats.bf++;
        this.balls = 0;
        this.strikes = 0;
        off.batterIdx = (off.batterIdx + 1) % off.lineup.length;
      };

      switch (res.kind) {
        case 'CALLED_STRIKE':
        case 'SWING_STRIKE':
          if (!silent) {
            this.cb.onFX?.({ type: 'glove', intensity: res.kind === 'SWING_STRIKE' ? 1.0 : 0.78 });
            this.cb.onFX?.({ type: 'strike', isK: false });
          }
          break;
        case 'BALL':
          if (!silent) this.cb.onFX?.({ type: 'glove', intensity: 0.65 });
          break;
        case 'FOUL':
          if (!silent) this.cb.onFX?.({ type: 'foul' });
          break;
        case 'K_LOOKING':
        case 'K_SWINGING':
          batter.stats.k++;
          pitcher.pStats.k++;
          pitcher.pStats.outs++;
          this.outs++;
          endAB(true);
          if (!silent) {
            this.cb.onFX?.({ type: 'strike', isK: true });
            this.cb.onFX?.({ type: 'banner', text: res.banner, sub: `${batter.short} · K`, color: res.bannerColor });
            this.cb.onFX?.({ type: 'crowd', level: 0.55, duration: 1.2 });
            this.cb.onFX?.({ type: 'shake', intensity: 0.25 });
          }
          break;
        case 'WALK':
        case 'HBP': {
          if (res.kind === 'WALK') {
            batter.stats.bb++;
            pitcher.pStats.bb++;
            endAB(false);
          } else {
            pitcher.pStats.bf++;
            this.balls = 0;
            this.strikes = 0;
            off.batterIdx = (off.batterIdx + 1) % off.lineup.length;
          }
          // Forced advancement
          if (this.bases[0]) {
            if (this.bases[1]) {
              if (this.bases[2]) this.scoreRunner(this.bases[2], false, true);
              this.bases[2] = this.bases[1];
            }
            this.bases[1] = this.bases[0];
          }
          this.bases[0] = runnerObj;
          if (!silent) {
            if (res.kind === 'WALK') this.cb.onFX?.({ type: 'walk' });
            this.cb.onFX?.({ type: 'banner', text: res.banner, sub: batter.short, color: res.bannerColor });
          }
          break;
        }
        case 'SINGLE': {
          batter.stats.h++;
          pitcher.pStats.h++;
          off.hits++;
          endAB(true);
          const extraBase = this.aggressiveBaserunning;
          if (this.bases[2]) this.scoreRunner(this.bases[2], false, true);
          this.bases[2] = null;
          if (this.bases[1]) {
            if (extraBase && (this.bases[1].player.speed >= 72 || res.distance >= 200)) {
              this.scoreRunner(this.bases[1], false, true);
            } else {
              this.bases[2] = this.bases[1];
            }
          }
          this.bases[1] = this.bases[0];
          this.bases[0] = runnerObj;
          if (!silent) {
            this.cb.onFX?.({ type: 'banner', text: res.banner, sub: `${res.exitVelo} MPH`, color: res.bannerColor });
            this.cb.onFX?.({ type: 'crowd', level: 0.58, duration: 1.3 });
          }
          break;
        }
        case 'DOUBLE': {
          batter.stats.h++;
          batter.stats.doubles++;
          pitcher.pStats.h++;
          off.hits++;
          endAB(true);
          if (this.bases[2]) this.scoreRunner(this.bases[2], false, true);
          if (this.bases[1]) this.scoreRunner(this.bases[1], false, true);
          this.bases[2] = this.bases[0] && (this.bases[0].player.speed >= 78 && this.aggressiveBaserunning)
            ? (this.scoreRunner(this.bases[0], false, true), null)
            : this.bases[0];
          this.bases[1] = runnerObj;
          this.bases[0] = null;
          if (!silent) {
            this.cb.onFX?.({ type: 'banner', text: res.banner, sub: `${res.exitVelo} MPH · ${res.distance} FT`, color: res.bannerColor });
            this.cb.onFX?.({ type: 'crowd', level: 0.78, duration: 1.7 });
            this.cb.onFX?.({ type: 'dust', baseIdx: 1 });
          }
          break;
        }
        case 'TRIPLE': {
          batter.stats.h++;
          batter.stats.triples++;
          pitcher.pStats.h++;
          off.hits++;
          endAB(true);
          for (let i = 2; i >= 0; i--) {
            if (this.bases[i]) this.scoreRunner(this.bases[i], false, true);
            this.bases[i] = null;
          }
          this.bases[2] = runnerObj;
          if (!silent) {
            this.cb.onFX?.({ type: 'banner', text: res.banner, sub: `${res.exitVelo} MPH · ${res.distance} FT`, color: res.bannerColor });
            this.cb.onFX?.({ type: 'crowd', level: 0.88, duration: 2.0 });
            this.cb.onFX?.({ type: 'dust', baseIdx: 2 });
          }
          break;
        }
        case 'HR': {
          batter.stats.h++;
          batter.stats.hr++;
          pitcher.pStats.h++;
          pitcher.pStats.hr++;
          off.hits++;
          endAB(true);
          for (let i = 2; i >= 0; i--) {
            if (this.bases[i]) this.scoreRunner(this.bases[i], false, true);
            this.bases[i] = null;
          }
          this.scoreRunner(runnerObj, true, true);
          if (!silent) {
            this.cb.onFX?.({ type: 'homerun', text: res.banner, sub: `${batter.name} · ${res.exitVelo} MPH` });
            this.cb.onFX?.({ type: 'crowd', level: 1.0, duration: 2.6 });
            this.cb.onFX?.({ type: 'organ' });
            this.cb.onFX?.({ type: 'confetti' });
            this.cb.onFX?.({ type: 'shake', intensity: 1.0 });
          }
          break;
        }
        case 'ERROR': {
          def.errors++;
          this.inningErrors++;
          if (res.fielder) res.fielder.stats.e++;
          endAB(true);
          runnerObj.unearned = true;
          if (this.bases[2]) this.scoreRunner(this.bases[2], false, false, true);
          this.bases[2] = this.bases[1];
          this.bases[1] = this.bases[0];
          this.bases[0] = runnerObj;
          if (!silent) {
            this.cb.onFX?.({ type: 'banner', text: res.banner, sub: 'ERROR', color: res.bannerColor });
          }
          break;
        }
        case 'SAC_BUNT': {
          batter.stats.sh++;
          endAB(false);
          this.outs++;
          pitcher.pStats.outs++;
          if (this.bases[2]) { this.scoreRunner(this.bases[2], false, true); this.bases[2] = null; }
          if (this.bases[1]) { this.bases[2] = this.bases[1]; this.bases[1] = null; }
          if (this.bases[0]) { this.bases[1] = this.bases[0]; this.bases[0] = null; }
          if (!silent) this.cb.onFX?.({ type: 'banner', text: 'SACRIFICE BUNT', sub: 'RUNNERS ADVANCE', color: '#d4a84b' });
          break;
        }
        case 'SAC_FLY': {
          batter.stats.sf++;
          endAB(false);
          this.outs++;
          pitcher.pStats.outs++;
          if (this.bases[2]) {
            this.scoreRunner(this.bases[2], false, true);
            this.bases[2] = null;
          }
          if (!silent) {
            this.cb.onFX?.({ type: 'banner', text: 'SACRIFICE FLY!', sub: 'RUN SCORES', color: '#d4a84b' });
            this.cb.onFX?.({ type: 'crowd', level: 0.6, duration: 1.3 });
          }
          break;
        }
        case 'DOUBLE_PLAY': {
          endAB(true);
          this.outs += 2;
          pitcher.pStats.outs += 2;
          this.bases[0] = null;
          if (this.outs < 3) {
            if (this.bases[2]) { this.scoreRunner(this.bases[2], false, false); this.bases[2] = null; }
            if (this.bases[1]) { this.bases[2] = this.bases[1]; this.bases[1] = null; }
          }
          if (!silent) {
            this.cb.onFX?.({ type: 'banner', text: 'DOUBLE PLAY!', sub: 'TWIN KILLING', color: '#e0533c' });
            this.cb.onFX?.({ type: 'crowd', level: 0.65, duration: 1.3 });
            this.cb.onFX?.({ type: 'dust', baseIdx: 1 });
          }
          break;
        }
        case 'GROUND_OUT':
        case 'FLY_OUT':
          endAB(true);
          this.outs++;
          pitcher.pStats.outs++;
          if (!silent) {
            this.cb.onFX?.({ type: 'banner', text: res.banner, sub: res.fielder ? `${res.fielder.pos} ${res.fielder.short}` : 'OUT', color: '#c9c2b2' });
          }
          break;
      }

      playRuns = off.score - prevScore;
      if (res.log) {
        const tag = res.hr ? 'hr' : (['SINGLE', 'DOUBLE', 'TRIPLE', 'WALK', 'HBP', 'SAC_FLY'].includes(res.kind) ? 'hit' : (['K_LOOKING', 'K_SWINGING', 'DOUBLE_PLAY'].includes(res.kind) ? 'out' : (res.kind === 'ERROR' ? 'error' : 'normal')));
        const scoreSuffix = playRuns > 0 ? ` [${playRuns} ${playRuns === 1 ? 'run scores' : 'runs score'} · ${this.teams.away.abbr} ${this.teams.away.score} - ${this.teams.home.abbr} ${this.teams.home.score}]` : '';
        this.logPlay(res.badge, res.log + scoreSuffix, tag);
      }
    }

    finalizePendingPlay(silent) {
      this.activePlay = null;
      this.pendingResult = null;
      this.pendingPitch = null;

      // Walk-off check (bottom 9+ and home takes lead)
      if (this.half === 'bottom' && this.inning >= 9 && this.teams.home.score > this.teams.away.score) {
        this.endGame(silent, true);
        return;
      }

      if (this.outs >= 3) {
        // Check regulation game over at end of top 9+ if home leads
        if (this.half === 'top' && this.inning >= 9 && this.teams.home.score > this.teams.away.score) {
          this.endGame(silent, false);
          return;
        }
        // Check end of bottom 9+ if game is not tied
        if (this.half === 'bottom' && this.inning >= 9 && this.teams.home.score !== this.teams.away.score) {
          this.endGame(silent, false);
          return;
        }

        if (silent) {
          this.advanceHalfInning(true);
        } else {
          this.phase = 'INNING_CHANGE';
          this.phaseTimer = 0;
          this.phaseDuration = 1.05;
          this.inningChangeText = this.half === 'top' ? `END TOP ${this.inning}` : `END OF ${this.inning}`;
          this.emitUpdate();
        }
        return;
      }

      this.phase = 'PRE_PITCH';
      this.phaseTimer = 0;
      this.emitUpdate();
    }

    advanceHalfInning(silent) {
      this.outs = 0;
      this.balls = 0;
      this.strikes = 0;
      this.bases = [null, null, null];
      this.inningErrors = 0;
      this.pitchHistory = [];
      this.stealQueued = false;

      if (this.half === 'top') {
        this.half = 'bottom';
        this.ensureInningSlot();
        this.logPlay('INNING', `Bottom of the ${this.ordinal(this.inning)} — ${this.teams.home.name} coming to bat.`, 'info');
        if (this.inning === 7 && !silent) this.cb.onFX?.({ type: 'organ' });
      } else {
        this.half = 'top';
        this.inning++;
        this.ensureInningSlot();
        this.logPlay('INNING', `${this.inning > 9 ? 'EXTRA INNINGS! ' : ''}Top of the ${this.ordinal(this.inning)} — ${this.teams.away.name} at the plate.`, 'info');
      }

      // Stop autoGoal if goal reached
      if (this.autoGoal === 'half') {
        this.stopAutoGoal();
      } else if (this.autoGoal === 'inning' && this.inning > this.autoGoalTarget && this.half === 'top') {
        this.stopAutoGoal();
      }

      this.phase = 'PRE_PITCH';
      this.phaseTimer = 0;
      this.emitUpdate();
    }

    endGame(silent, isWalkOff) {
      this.phase = 'GAME_OVER';
      this.autoGoal = null;
      const winnerSide = this.teams.home.score > this.teams.away.score ? 'home' : 'away';
      const loserSide = winnerSide === 'home' ? 'away' : 'home';
      const winner = this.teams[winnerSide];
      const loser = this.teams[loserSide];

      // Determine final W / L / SV credits safely
      if (!this.winningPitcher || !this.teams[winnerSide].pitchers.includes(this.winningPitcher)) {
        this.winningPitcher = winner.pitchers[0];
      }
      if (!this.losingPitcher || !this.teams[loserSide].pitchers.includes(this.losingPitcher)) {
        this.losingPitcher = loser.pitchers[0];
      }
      const closer = winner.pitchers[winner.activePitcherIdx];
      const diff = winner.score - loser.score;
      if (closer !== this.winningPitcher && diff >= 1 && diff <= 3 && closer.pStats.outs >= 3) {
        this.savePitcher = closer;
      } else {
        this.savePitcher = null;
      }

      const headline = isWalkOff
        ? `WALK-OFF VICTORY! ${winner.name} win ${winner.score}-${loser.score}!`
        : `FINAL: ${winner.name} defeat ${loser.name}, ${winner.score}-${loser.score}!`;
      this.logPlay('FINAL', headline, 'hr');
      if (!silent) {
        this.cb.onFX?.({ type: 'homerun', text: isWalkOff ? 'WALK-OFF WIN!' : 'GAME OVER!', sub: `${winner.shortName} ${winner.score} – ${loser.score}` });
        this.cb.onFX?.({ type: 'confetti' });
        this.cb.onFX?.({ type: 'crowd', level: 1.0, duration: 3.0 });
        this.cb.onFX?.({ type: 'organ' });
      }
      this.emitUpdate();
    }

    computeMVP() {
      const winnerSide = this.teams.home.score > this.teams.away.score ? 'home' : 'away';
      const wTeam = this.teams[winnerSide];
      let best = null;
      let bestScore = -999;

      wTeam.lineup.forEach((p) => {
        const s = p.stats;
        const val = s.h * 2 + s.doubles * 1.5 + s.triples * 2.5 + s.hr * 5 + s.rbi * 2.2 + s.r * 1.2 + s.bb * 0.8 + s.sb * 1.4 - s.k * 0.5;
        if (val > bestScore) {
          bestScore = val;
          best = { player: p, team: wTeam, type: 'batter', line: `${s.h}-${s.ab}, ${s.hr} HR, ${s.rbi} RBI, ${s.r} R` };
        }
      });
      wTeam.pitchers.forEach((p) => {
        const s = p.pStats;
        if (s.outs === 0) return;
        const val = s.outs * 0.55 + s.k * 1.6 - s.er * 2.1 - s.h * 0.55 - s.bb * 0.55 + (p === this.winningPitcher ? 3.5 : 0);
        if (val > bestScore) {
          bestScore = val;
          best = { player: p, team: wTeam, type: 'pitcher', line: `${this.formatIP(s.outs)} IP, ${s.h} H, ${s.er} ER, ${s.k} K` };
        }
      });
      return best || { player: wTeam.lineup[0], team: wTeam, type: 'batter', line: 'Player of the Game' };
    }

    recordPitchHistory(p, call, category) {
      this.pitchHistory.push({
        num: this.pitchHistory.length + 1,
        x: p.actualX,
        y: p.actualY,
        mph: p.mph,
        name: p.name,
        code: p.code,
        color: p.color,
        call,
        category, // 'ball' | 'strike' | 'foul' | 'inplay'
        spin: p.spin,
      });
      if (this.pitchHistory.length > 5) {
        this.pitchHistory = this.pitchHistory.slice(-5);
        this.pitchHistory.forEach((it, idx) => { it.num = idx + 1; });
      }
    }

    logPlay(badge, text, tag = 'normal') {
      this.playLog.unshift({
        id: this.playLog.length + 1,
        inning: this.phase === 'PREGAME' ? 'PRE' : `${this.half === 'top' ? '▲' : '▼'}${this.inning}`,
        badge,
        text,
        tag,
      });
      if (this.playLog.length > 80) this.playLog.pop();
    }

    formatIP(outs) {
      return `${Math.floor(outs / 3)}.${outs % 3}`;
    }

    formatAVG(s) {
      if (!s.ab) return '.000';
      const v = s.h / s.ab;
      return v >= 1 ? '1.000' : v.toFixed(3).slice(1);
    }

    formatERA(ps) {
      if (!ps.outs) return ps.er > 0 ? '∞' : '0.00';
      return ((ps.er * 27) / ps.outs).toFixed(2);
    }

    ordinal(n) {
      const s = ['th', 'st', 'nd', 'rd'];
      const v = n % 100;
      return n + (s[(v - 20) % 10] || s[v] || s[0]);
    }

    emitUpdate() {
      this.cb.onUpdate?.(this);
    }
  }

  LD.BaseballEngine = BaseballEngine;
  LD.FIELDER_HOMES = FIELDER_HOMES;
  LD.BASE_POS = BASE_POS;
  LD.wallDistanceAt = wallDistanceAt;
  LD.TARGET_COORDS = TARGET_COORDS;
})(window.LD);
