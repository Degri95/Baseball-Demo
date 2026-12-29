/* Legends Diamond - Broadcast UI Controller & Main Animation Loop */
window.LD = window.LD || {};

(function (LD) {
  const $ = (id) => document.getElementById(id);

  let selectedUserSide = 'home';
  let lastBatterKey = '';
  let lastPitcherKey = '';
  let lastLogId = -1;
  let lastConsoleKey = '';
  let lastGameOverShown = false;

  const engine = new LD.BaseballEngine({
    onUpdate: () => refreshUI(),
    onFX: (fx) => handleFX(fx),
  });

  const canvas = $('stadiumCanvas');
  const renderer = new LD.StadiumRenderer(canvas, engine);

  function handleFX(fx) {
    renderer.triggerFX(fx);
    const snd = LD.sound;
    if (!snd) return;
    if (fx.type === 'bat') snd.playBatCrack(fx.exitVelo);
    else if (fx.type === 'glove') snd.playGlovePop(fx.intensity);
    else if (fx.type === 'foul') snd.playFoulTick();
    else if (fx.type === 'strike') snd.playUmpireStrike(fx.isK);
    else if (fx.type === 'walk') snd.playWalkChime();
    else if (fx.type === 'crowd') snd.playCrowdRoar(fx.level, fx.duration);
    else if (fx.type === 'organ') snd.playOrganCharge();
  }

  function ratingRowHTML(lbl, val) {
    return `
      <div class="rating-row">
        <span class="rating-lbl">${lbl}</span>
        <div class="rating-track"><div class="rating-fill" style="width:${Math.min(100, val)}%"></div></div>
        <span class="rating-val">${val}</span>
      </div>`;
  }

  function refreshScoreboard() {
    const away = engine.teams.away;
    const home = engine.teams.home;
    $('bugAwayColor').style.background = away.primary;
    $('bugAwayAbbr').textContent = away.abbr;
    $('bugAwayName').textContent = away.shortName;
    $('bugAwayScore').textContent = away.score;
    $('bugHomeColor').style.background = home.primary;
    $('bugHomeAbbr').textContent = home.abbr;
    $('bugHomeName').textContent = home.shortName;
    $('bugHomeScore').textContent = home.score;

    $('bugAwayRow').classList.toggle('batting', engine.half === 'top');
    $('bugHomeRow').classList.toggle('batting', engine.half === 'bottom');

    $('bugInning').textContent = engine.phase === 'GAME_OVER' ? 'FINAL' : `${engine.half === 'top' ? '▲' : '▼'} ${engine.inning}`;
    $('bugCount').textContent = `${engine.balls}-${engine.strikes}`;

    $('base1').classList.toggle('occupied', Boolean(engine.bases[0]));
    $('base2').classList.toggle('occupied', Boolean(engine.bases[1]));
    $('base3').classList.toggle('occupied', Boolean(engine.bases[2]));

    const lamps = $('outsLamps').querySelectorAll('.lamp');
    lamps.forEach((el, idx) => el.classList.toggle('lit', idx < engine.outs));

    const p = engine.getPitcher();
    $('bugPitches').textContent = p.pStats.pitches;

    // Mode & speed button states
    $('btnModeManager').classList.toggle('active', engine.mode === 'manager');
    $('btnModeAuto').classList.toggle('active', engine.mode === 'auto');
    document.querySelectorAll('.speed-toggle .pill-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.speed) === engine.speed);
    });

    // Stadium HUD chips
    const b = engine.getBatter();
    const bHand = engine.getEffectiveHand(b, p);
    const edge = bHand !== p.throws ? 'BATTER EDGE' : 'PITCHER EDGE';
    $('matchupHud').textContent = `${b.short} (${bHand}) vs ${p.short} (${p.throws}) · ${edge}`;
    const def = engine.getDefense();
    const shiftNames = { normal: 'NORMAL', infield_in: 'INFIELD IN', guard_lines: 'GUARD LINES', of_deep: 'OF DEEP' };
    $('shiftHud').textContent = `SHIFT: ${shiftNames[def.shift] || 'NORMAL'}`;
  }

  function refreshPlayerCards() {
    const off = engine.getOffense();
    const def = engine.getDefense();
    const batter = engine.getBatter();
    const pitcher = engine.getPitcher();

    // Batter card
    const bKey = `${off.id}-${batter.id}`;
    if (bKey !== lastBatterKey) {
      lastBatterKey = bKey;
      $('batterTeamTag').textContent = off.shortName;
      $('batterPortrait').innerHTML = LD.renderPortraitSVG(batter, off, 'card');
      $('batterName').textContent = batter.name;
      $('batterNick').textContent = `"${batter.nickname}"`;
      $('batterHand').textContent = `B: ${batter.bats} / T: ${batter.throws}`;
      $('batterEra').textContent = batter.era;
      $('batterRatings').innerHTML =
        ratingRowHTML('CON', batter.contact) +
        ratingRowHTML('PWR', batter.power) +
        ratingRowHTML('EYE', batter.eye) +
        ratingRowHTML('SPD', batter.speed) +
        ratingRowHTML('FLD', batter.fielding) +
        ratingRowHTML('ARM', batter.arm);
    }
    const bs = batter.stats;
    $('batterLine').textContent = `${bs.h}-${bs.ab} · ${engine.formatAVG(bs)} AVG · ${bs.hr} HR · ${bs.rbi} RBI`;

    // Pitcher card
    const pKey = `${def.id}-${pitcher.id}`;
    if (pKey !== lastPitcherKey) {
      lastPitcherKey = pKey;
      $('pitcherTeamTag').textContent = def.shortName;
      $('pitcherPortrait').innerHTML = LD.renderPortraitSVG(pitcher, def, 'card');
      $('pitcherName').textContent = pitcher.name;
      $('pitcherNick').textContent = `"${pitcher.nickname}"`;
      $('pitcherHand').textContent = `T: ${pitcher.throws} · ${pitcher.role}`;
      $('pitcherRatings').innerHTML =
        ratingRowHTML('VEL', pitcher.velocity) +
        ratingRowHTML('STF', pitcher.stuff) +
        ratingRowHTML('CTL', pitcher.control) +
        ratingRowHTML('STM', pitcher.stamina);
      $('pitcherArsenalChips').innerHTML = pitcher.arsenal.map((ar) => {
        const meta = LD.PITCH_META[ar.name] || { color: '#ccc', code: 'P' };
        return `<span class="arsenal-chip"><i style="background:${meta.color}"></i>${meta.code} ${ar.mph}</span>`;
      }).join('');
    }
    const ps = pitcher.pStats;
    const stam = engine.getPitcherStaminaPct(pitcher);
    $('pitcherPC').textContent = `${ps.pitches} P · ${engine.formatIP(ps.outs)} IP`;
    $('pitcherStamPct').textContent = `${stam}%`;
    const fill = $('pitcherStamFill');
    fill.style.width = `${stam}%`;
    fill.style.background = stam > 55 ? '#4fb86a' : stam > 28 ? '#e8a838' : '#e0533c';
    $('pitcherLine').textContent = `${engine.formatIP(ps.outs)} IP · ${ps.h} H · ${ps.er} ER · ${ps.bb} BB · ${ps.k} K`;

    // Due up list (next 3 hitters)
    $('dueUpTeam').textContent = off.shortName;
    const dueHTML = [1, 2, 3].map((offset) => {
      const p = off.lineup[(off.batterIdx + offset) % off.lineup.length];
      return `
        <div class="due-item">
          <span class="due-pos">${p.pos}</span>
          <span class="due-name">${p.short}</span>
          <span class="due-avg">${engine.formatAVG(p.stats)}</span>
        </div>`;
    }).join('');
    $('dueUpList').innerHTML = dueHTML;
  }

  function refreshStrikeZone() {
    const layer = $('szDotsLayer');
    const hist = engine.pitchHistory;
    const catColors = { strike: '#e0533c', ball: '#4fb86a', foul: '#e8b338', inplay: '#45b8d9' };

    // Map normalized [-1, 1] -> inner rect x=[44..136], y=[42..148]
    const dotsSVG = hist.map((p, idx) => {
      const cx = 90 + p.x * 46;
      const cy = 95 - p.y * 53;
      const clampedX = Math.max(18, Math.min(162, cx));
      const clampedY = Math.max(20, Math.min(162, cy));
      const isLatest = idx === hist.length - 1;
      const fill = catColors[p.category] || '#ccc';
      return `
        <g>
          ${isLatest ? `<circle cx="${clampedX}" cy="${clampedY}" r="12.5" fill="none" stroke="#fff" stroke-width="1.5" opacity="0.7"/>` : ''}
          <circle cx="${clampedX}" cy="${clampedY}" r="8.5" fill="${fill}" stroke="#0a1626" stroke-width="1.4"/>
          <text x="${clampedX}" y="${clampedY + 3.2}" font-family="Courier New, monospace" font-weight="900" font-size="9.2" fill="#fff" text-anchor="middle">${p.num}</text>
        </g>`;
    }).join('');
    layer.innerHTML = dotsSVG;

    if (hist.length === 0) {
      $('lastPitchBadge').textContent = '—';
      $('pitchLogList').innerHTML = '<div class="empty-msg">Waiting for first pitch…</div>';
      return;
    }

    const latest = hist[hist.length - 1];
    $('lastPitchBadge').textContent = `${latest.code} · ${latest.mph} MPH`;

    $('pitchLogList').innerHTML = [...hist].reverse().map((p) => `
      <div class="pl-row">
        <span class="pl-num" style="background:${catColors[p.category] || '#666'}">${p.num}</span>
        <span class="pl-type">${p.name}</span>
        <span class="pl-mph">${p.mph}</span>
        <span class="pl-call">${p.call}</span>
      </div>`).join('');
  }

  function refreshPlayLog() {
    const feed = $('pbpFeed');
    const latestId = engine.playLog.length ? engine.playLog[0].id : 0;
    if (latestId === lastLogId) return;
    lastLogId = latestId;

    feed.innerHTML = engine.playLog.map((e) => `
      <div class="pbp-entry ${e.tag}">
        <div class="pbp-meta">
          <span class="pbp-inn">${e.inning}</span>
          <span class="pbp-badge">${e.badge}</span>
        </div>
        <div class="pbp-text">${e.text}</div>
      </div>`).join('');
  }

  function refreshConsole() {
    const dyn = $('consoleDynamic');
    const actionBtn = $('btnAction');
    const pitcher = engine.getPitcher();
    const canSteal = Boolean(engine.bases[0] || engine.bases[1]);
    const modeTag = engine.mode === 'auto' ? 'auto' : (engine.isUserBatting() ? 'bat' : (engine.isUserPitching() ? 'pitch' : 'watch'));
    const cKey = [
      modeTag, engine.phase, engine.selectedApproach, engine.stealQueued,
      engine.aggressiveBaserunning, canSteal, engine.selectedPitchIdx,
      engine.selectedTarget.col, engine.selectedTarget.row, pitcher.id,
      engine.getDefense().shift, Boolean(engine.autoGoal),
    ].join('|');

    if (cKey === lastConsoleKey) return;
    lastConsoleKey = cKey;

    if (engine.mode === 'auto' || engine.autoGoal) {
      dyn.innerHTML = `
        <div class="auto-status-banner">
          <div>
            <h3>${engine.phase === 'GAME_OVER' ? 'FINAL — GAME COMPLETE' : 'AUTO-SIM BROADCAST RUNNING'}</h3>
            <p>${engine.phase === 'GAME_OVER' ? 'Review the official box score or start a rematch!' : `Watching ${engine.teams.away.shortName} vs ${engine.teams.home.shortName} live at ${engine.speed}x speed.`}</p>
          </div>
          <span class="ph-badge" style="padding:5px 10px;">LIVE</span>
        </div>`;
      actionBtn.innerHTML = engine.phase === 'GAME_OVER' ? 'NEW GAME' : (engine.mode === 'auto' ? 'SWITCH TO MANAGER' : 'PAUSE SIM');
      return;
    }

    if (engine.isUserBatting()) {
      const apps = [
        { id: 'contact', title: 'CONTACT', sub: 'High avg · foul off' },
        { id: 'power', title: 'POWER', sub: 'Exit velo · HR swing' },
        { id: 'take', title: 'TAKE', sub: 'Watch the pitch' },
        { id: 'bunt', title: 'BUNT', sub: 'Move runner / drag' },
      ];
      dyn.innerHTML = `
        <div class="ctrl-grid-batting">
          <div class="ctrl-group">
            <div class="ctrl-title"><span>BATTING APPROACH</span><span>KEYS 1–4</span></div>
            <div class="approach-row">
              ${apps.map((a, i) => `
                <button class="approach-btn ${engine.selectedApproach === a.id ? 'active' : ''}" data-approach="${a.id}">
                  <strong>${i + 1}. ${a.title}</strong>
                  <span>${a.sub}</span>
                </button>`).join('')}
            </div>
          </div>
          <div class="ctrl-group">
            <div class="ctrl-title"><span>BASERUNNING</span><span>KEY S</span></div>
            <div class="baserun-row">
              <button class="br-btn ${engine.stealQueued ? 'active' : ''}" id="btnSteal" ${canSteal ? '' : 'disabled'}>
                ${engine.stealQueued ? 'STEAL ARMED ✓' : 'STEAL BASE'}
              </button>
              <button class="br-btn ${engine.aggressiveBaserunning ? 'active' : ''}" id="btnAgg">
                ${engine.aggressiveBaserunning ? 'AGGRESSIVE ON' : 'HOLD RUNNERS'}
              </button>
            </div>
          </div>
        </div>`;
      actionBtn.innerHTML = engine.phase === 'PRE_PITCH' ? 'READY — NEXT PITCH <kbd>Space</kbd>' : 'IN PLAY…';

      dyn.querySelectorAll('.approach-btn').forEach((btn) => {
        btn.onclick = () => { LD.sound.playClick(); engine.selectApproach(btn.dataset.approach); };
      });
      const st = $('btnSteal');
      if (st) st.onclick = () => { LD.sound.playClick(); engine.toggleSteal(); };
      const agg = $('btnAgg');
      if (agg) agg.onclick = () => { LD.sound.playClick(); engine.toggleAggressive(); };
    } else {
      // User Pitching
      const cells = [];
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 5; col++) {
          const inZ = row >= 1 && row <= 3 && col >= 1 && col <= 3;
          const sel = engine.selectedTarget.row === row && engine.selectedTarget.col === col;
          cells.push(`<button class="tz-cell ${inZ ? 'in-zone' : ''} ${sel ? 'selected' : ''}" data-row="${row}" data-col="${col}" title="${inZ ? 'Strike Zone' : 'Chase / Edge'}"></button>`);
        }
      }
      const def = engine.getDefense();
      const shifts = [
        { id: 'normal', lbl: 'Normal' },
        { id: 'infield_in', lbl: 'IF In' },
        { id: 'guard_lines', lbl: 'Lines' },
        { id: 'of_deep', lbl: 'OF Deep' },
      ];
      dyn.innerHTML = `
        <div class="ctrl-grid-pitching">
          <div class="ctrl-group" style="display:flex;flex-direction:column;align-items:center;">
            <div class="ctrl-title" style="width:100%;justify-content:center;">TARGET</div>
            <div class="target-zone-grid">${cells.join('')}</div>
          </div>
          <div class="ctrl-group">
            <div class="ctrl-title"><span>PITCH SELECTION (${pitcher.short})</span><span>KEYS 1–${pitcher.arsenal.length}</span></div>
            <div class="pitch-btns-grid">
              ${pitcher.arsenal.map((ar, idx) => {
                const meta = LD.PITCH_META[ar.name] || { color: '#ccc', code: 'P' };
                return `
                  <button class="pitch-select-btn ${engine.selectedPitchIdx === idx ? 'active' : ''}" data-pidx="${idx}">
                    <span class="pitch-dot-code"><i style="background:${meta.color}"></i>${idx + 1}. ${ar.name}</span>
                    <span class="pitch-mph-tag">${ar.mph}</span>
                  </button>`;
              }).join('')}
            </div>
          </div>
          <div class="ctrl-group">
            <div class="ctrl-title"><span>DEFENSE</span></div>
            <div class="shift-btns">
              ${shifts.map((s) => `<button class="shift-btn ${def.shift === s.id ? 'active' : ''}" data-shift="${s.id}">${s.lbl}</button>`).join('')}
            </div>
          </div>
        </div>`;
      actionBtn.innerHTML = engine.phase === 'PRE_PITCH' ? 'THROW PITCH <kbd>Space</kbd>' : 'PITCHING…';

      dyn.querySelectorAll('.tz-cell').forEach((btn) => {
        btn.onclick = () => { LD.sound.playClick(); engine.selectTarget(Number(btn.dataset.col), Number(btn.dataset.row)); };
      });
      dyn.querySelectorAll('.pitch-select-btn').forEach((btn) => {
        btn.onclick = () => { LD.sound.playClick(); engine.selectPitch(Number(btn.dataset.pidx)); };
      });
      dyn.querySelectorAll('.shift-btn').forEach((btn) => {
        btn.onclick = () => { LD.sound.playClick(); engine.setShift(btn.dataset.shift); };
      });
    }
  }

  function buildLinescoreHTML() {
    const away = engine.teams.away;
    const home = engine.teams.home;
    const numInnings = Math.max(9, away.inningRuns.length, home.inningRuns.length);
    let head = '<th>TEAM</th>';
    for (let i = 1; i <= numInnings; i++) head += `<th>${i}</th>`;
    head += '<th>R</th><th>H</th><th>E</th>';

    const row = (t) => {
      let tds = `<td class="bs-team-cell">${t.shortName}</td>`;
      for (let i = 0; i < numInnings; i++) {
        const val = t.inningRuns[i];
        tds += `<td>${val === null || val === undefined ? '–' : val}</td>`;
      }
      tds += `<td class="bs-total">${t.score}</td><td>${t.hits}</td><td>${t.errors}</td>`;
      return `<tr>${tds}</tr>`;
    };
    return `<table class="bs-linescore"><thead><tr>${head}</tr></thead><tbody>${row(away)}${row(home)}</tbody></table>`;
  }

  function openBoxScore() {
    LD.sound.playClick();
    const away = engine.teams.away;
    const home = engine.teams.home;

    const batTable = (team) => {
      let ab = 0, r = 0, h = 0, hr = 0, rbi = 0, bb = 0, k = 0;
      const rows = team.lineup.map((p) => {
        const s = p.stats;
        ab += s.ab; r += s.r; h += s.h; hr += s.hr; rbi += s.rbi; bb += s.bb; k += s.k;
        return `<tr>
          <td><strong>${p.short}</strong> <span style="color:#6d5f47">${p.pos}</span></td>
          <td>${s.ab}</td><td>${s.r}</td><td>${s.h}</td><td>${s.hr}</td>
          <td>${s.rbi}</td><td>${s.bb}</td><td>${s.k}</td><td>${engine.formatAVG(s)}</td>
        </tr>`;
      }).join('');
      return `
        <div>
          <div class="bs-section-title">${team.name} — Batting</div>
          <table class="bs-table">
            <thead><tr><th>PLAYER</th><th>AB</th><th>R</th><th>H</th><th>HR</th><th>RBI</th><th>BB</th><th>K</th><th>AVG</th></tr></thead>
            <tbody>${rows}
              <tr class="totals-row"><td>TOTALS</td><td>${ab}</td><td>${r}</td><td>${h}</td><td>${hr}</td><td>${rbi}</td><td>${bb}</td><td>${k}</td><td>${engine.formatAVG({ ab, h })}</td></tr>
            </tbody>
          </table>
        </div>`;
    };

    const pitchTable = (team) => {
      const used = team.pitchers.filter((p, idx) => p.pStats.pitches > 0 || idx === team.activePitcherIdx);
      const rows = used.map((p) => {
        const s = p.pStats;
        let dec = '';
        if (engine.phase === 'GAME_OVER') {
          if (p === engine.winningPitcher) dec = ' (W)';
          else if (p === engine.losingPitcher) dec = ' (L)';
          else if (p === engine.savePitcher) dec = ' (SV)';
        }
        return `<tr>
          <td><strong>${p.short}</strong>${dec}</td>
          <td>${engine.formatIP(s.outs)}</td><td>${s.h}</td><td>${s.r}</td><td>${s.er}</td>
          <td>${s.bb}</td><td>${s.k}</td><td>${engine.formatERA(s)}</td><td>${s.pitches}</td>
        </tr>`;
      }).join('');
      return `
        <div>
          <div class="bs-section-title">${team.name} — Pitching</div>
          <table class="bs-table">
            <thead><tr><th>PITCHER</th><th>IP</th><th>H</th><th>R</th><th>ER</th><th>BB</th><th>K</th><th>ERA</th><th>PC</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`;
    };

    $('boxScoreSub').textContent = `${away.name} (${away.score}) at ${home.name} (${home.score}) · ${engine.phase === 'GAME_OVER' ? 'FINAL' : `${engine.half === 'top' ? 'Top' : 'Bot'} ${engine.inning}`}`;
    $('boxScoreBody').innerHTML =
      buildLinescoreHTML() +
      `<div class="bs-grid">${batTable(away)}${batTable(home)}</div>` +
      `<div class="bs-grid" style="margin-top:8px;">${pitchTable(away)}${pitchTable(home)}</div>`;
    $('boxScoreModal').classList.add('open');
  }

  function openBullpen() {
    LD.sound.playClick();
    const side = engine.mode === 'manager' ? engine.userSide : engine.getDefenseSide();
    const team = engine.teams[side];
    $('bullpenSub').textContent = `${team.name} Pitching Staff — Active: ${team.pitchers[team.activePitcherIdx].name}`;
    $('bullpenBody').innerHTML = `<div class="bp-list">` + team.pitchers.map((p, idx) => {
      const isAct = idx === team.activePitcherIdx;
      const stam = engine.getPitcherStaminaPct(p);
      const s = p.pStats;
      return `
        <div class="bp-card ${isAct ? 'active' : ''}">
          <div class="bp-portrait">${LD.renderPortraitSVG(p, team, 'avatar')}</div>
          <div class="bp-info">
            <h4>${p.name} <span style="font-size:10px;color:#666;">(${p.role} · ${p.throws})</span></h4>
            <p>VEL ${p.velocity} · STF ${p.stuff} · CTL ${p.control} · STM ${stam}%</p>
            <p>${engine.formatIP(s.outs)} IP · ${s.h} H · ${s.er} ER · ${s.k} K · ${s.pitches} P</p>
            <button class="bp-btn" data-bp-idx="${idx}" ${isAct ? 'disabled' : ''}>
              ${isAct ? 'CURRENTLY PITCHING' : 'BRING IN RELIEVER'}
            </button>
          </div>
        </div>`;
    }).join('') + `</div>`;

    $('bullpenBody').querySelectorAll('.bp-btn').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.bpIdx);
        engine.substitutePitcher(side, idx);
        $('bullpenModal').classList.remove('open');
      };
    });
    $('bullpenModal').classList.add('open');
  }

  function openGameOver() {
    const away = engine.teams.away;
    const home = engine.teams.home;
    const winner = home.score > away.score ? home : away;
    const mvp = engine.computeMVP();
    $('finalHeadline').textContent = `${winner.name.toUpperCase()} WIN!`;
    $('finalSub').textContent = `FINAL: ${away.shortName} ${away.score} — ${home.shortName} ${home.score}`;
    $('gameOverBody').innerHTML = `
      ${buildLinescoreHTML()}
      <div class="mvp-box">
        <div class="mvp-portrait">${LD.renderPortraitSVG(mvp.player, mvp.team, 'card')}</div>
        <div>
          <div class="mvp-tag">★ PLAYER OF THE GAME ★</div>
          <h3>${mvp.player.name}</h3>
          <p style="font-style:italic;color:#c9b896;font-size:12px;">"${mvp.player.nickname}" · ${mvp.team.name}</p>
          <div class="mvp-line">${mvp.line}</div>
        </div>
      </div>
      <div class="decisions-row">
        <span class="dec-chip"><strong>W:</strong> ${engine.winningPitcher ? engine.winningPitcher.name : '—'}</span>
        <span class="dec-chip"><strong>L:</strong> ${engine.losingPitcher ? engine.losingPitcher.name : '—'}</span>
        ${engine.savePitcher ? `<span class="dec-chip"><strong>SV:</strong> ${engine.savePitcher.name}</span>` : ''}
      </div>`;
    $('gameOverModal').classList.add('open');
  }

  function refreshUI() {
    refreshScoreboard();
    refreshPlayerCards();
    refreshStrikeZone();
    refreshPlayLog();
    refreshConsole();
    if (engine.phase === 'GAME_OVER' && !lastGameOverShown) {
      lastGameOverShown = true;
      setTimeout(() => { if (engine.phase === 'GAME_OVER') openGameOver(); }, 950);
    }
  }

  function resetToNewGame(startMode = null) {
    lastBatterKey = '';
    lastPitcherKey = '';
    lastLogId = -1;
    lastConsoleKey = '';
    lastGameOverShown = false;
    $('gameOverModal').classList.remove('open');
    $('boxScoreModal').classList.remove('open');
    $('bullpenModal').classList.remove('open');
    engine.reset(selectedUserSide, startMode || 'manager');
    if (startMode) {
      $('launchOverlay').classList.remove('open');
      engine.startGame();
    } else {
      $('launchOverlay').classList.add('open');
    }
    refreshUI();
  }

  // ============ WIRE CONTROLS ============
  document.querySelectorAll('.side-picker .sp-btn').forEach((btn) => {
    btn.onclick = () => {
      LD.sound.playClick();
      selectedUserSide = btn.dataset.side;
      document.querySelectorAll('.side-picker .sp-btn').forEach((b) => b.classList.toggle('active', b === btn));
    };
  });

  $('btnPlayBall').onclick = () => {
    LD.sound.ensure();
    LD.sound.playClick();
    engine.reset(selectedUserSide, 'manager');
    lastBatterKey = ''; lastPitcherKey = ''; lastLogId = -1; lastConsoleKey = ''; lastGameOverShown = false;
    $('launchOverlay').classList.remove('open');
    engine.startGame();
    refreshUI();
  };

  $('btnQuickDemo').onclick = () => {
    LD.sound.ensure();
    LD.sound.playClick();
    engine.reset(selectedUserSide, 'auto');
    engine.setSpeed(2);
    lastBatterKey = ''; lastPitcherKey = ''; lastLogId = -1; lastConsoleKey = ''; lastGameOverShown = false;
    $('launchOverlay').classList.remove('open');
    engine.startGame();
    refreshUI();
  };

  $('btnAction').onclick = () => {
    LD.sound.ensure();
    if (engine.phase === 'GAME_OVER') { resetToNewGame(null); return; }
    if (engine.mode === 'auto') { engine.setMode('manager'); return; }
    if (engine.autoGoal) { engine.stopAutoGoal(); refreshUI(); return; }
    if (engine.phase === 'PRE_PITCH') engine.triggerPitch();
  };

  $('btnSimHalf').onclick = () => { LD.sound.ensure(); engine.simHalfInning(); };
  $('btnSimFull').onclick = () => { LD.sound.ensure(); engine.simFullInning(); };
  $('btnSimEnd').onclick = () => { LD.sound.ensure(); engine.simToEndInstant(); };
  $('btnBullpen').onclick = () => openBullpen();
  $('btnBoxScore').onclick = () => openBoxScore();
  $('btnFinalBoxScore').onclick = () => { $('gameOverModal').classList.remove('open'); openBoxScore(); };
  $('btnRematch').onclick = () => resetToNewGame(engine.mode);
  $('btnNewGame').onclick = () => resetToNewGame(null);

  $('btnModeManager').onclick = () => { LD.sound.playClick(); engine.setMode('manager'); };
  $('btnModeAuto').onclick = () => { LD.sound.ensure(); LD.sound.playClick(); engine.setMode('auto'); };

  document.querySelectorAll('.speed-toggle .pill-btn').forEach((btn) => {
    btn.onclick = () => { LD.sound.playClick(); engine.setSpeed(Number(btn.dataset.speed)); };
  });

  $('btnAudio').onclick = () => {
    const on = LD.sound.toggle();
    $('btnAudio').textContent = on ? '🔊' : '🔇';
  };

  document.querySelectorAll('.close-btn').forEach((btn) => {
    btn.onclick = () => $(btn.dataset.close).classList.remove('open');
  });
  document.querySelectorAll('.modal-backdrop').forEach((bd) => {
    if (bd.id === 'launchOverlay') return;
    bd.addEventListener('click', (e) => {
      if (e.target === bd) bd.classList.remove('open');
    });
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.key === 'Escape') {
      ['boxScoreModal', 'bullpenModal', 'gameOverModal'].forEach((id) => $(id).classList.remove('open'));
      return;
    }
    if ($('launchOverlay').classList.contains('open')) {
      if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); $('btnPlayBall').click(); }
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      $('btnAction').click();
    } else if (e.key.toLowerCase() === 'b') {
      openBoxScore();
    } else if (e.key.toLowerCase() === 's' && engine.isUserBatting()) {
      engine.toggleSteal();
    } else if (['1', '2', '3', '4'].includes(e.key)) {
      const idx = Number(e.key) - 1;
      if (engine.isUserBatting()) {
        const map = ['contact', 'power', 'take', 'bunt'];
        engine.selectApproach(map[idx]);
      } else if (engine.isUserPitching()) {
        engine.selectPitch(idx);
      }
    }
  });

  // Main requestAnimationFrame loop
  let lastTs = performance.now();
  function frame(ts) {
    const dt = Math.min((ts - lastTs) / 1000, 0.05);
    lastTs = ts;
    engine.update(dt);
    renderer.render(dt);
    requestAnimationFrame(frame);
  }

  // Initial render
  refreshUI();
  requestAnimationFrame(frame);

  // Expose lightly for debugging/verification
  LD.engine = engine;
  LD.renderer = renderer;
})(window.LD);
