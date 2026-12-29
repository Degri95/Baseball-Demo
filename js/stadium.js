/* Legends Diamond - Intricate HiDPI 2D HTML5 Canvas Stadium Renderer */
window.LD = window.LD || {};

(function (LD) {
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

  class StadiumRenderer {
    constructor(canvas, engine) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.engine = engine;
      this.staticCanvas = document.createElement('canvas');
      this.staticCtx = this.staticCanvas.getContext('2d');
      this.width = 720;
      this.height = 560;
      this.dpr = 1;
      this.time = 0;

      // Dynamic FX
      this.shakeMag = 0;
      this.crowdExcite = 0.08;
      this.waveTimer = 0;
      this.particles = []; // confetti, fireworks, dust
      this.flashes = [];   // crowd camera flashes
      this.banner = null;  // { text, sub, color, timer, duration }
      this.trail = [];     // ball trail points
      this.pitchTrail = [];
      this.crowdDots = [];
      this.hitBadge = null; // { x, y, text, timer }

      // Layout projection parameters (computed in resize)
      this.originX = 360;
      this.originY = 470;
      this.scale = 1.0; // pixels per foot

      this.resize();
      window.addEventListener('resize', () => this.resize());
    }

    resize() {
      const rect = this.canvas.parentElement.getBoundingClientRect();
      const w = Math.max(320, Math.floor(rect.width));
      const h = Math.max(280, Math.floor(rect.height));
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = w;
      this.height = h;
      this.canvas.width = Math.floor(w * this.dpr);
      this.canvas.height = Math.floor(h * this.dpr);
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;

      this.staticCanvas.width = this.canvas.width;
      this.staticCanvas.height = this.canvas.height;

      // Fit full 405 ft outfield + stands + behind-home cleanly
      this.originX = w * 0.5;
      this.originY = h * 0.855;
      const maxFitH = (h * 0.72) / 405;
      const maxFitW = (w * 0.84) / 480;
      this.scale = Math.min(maxFitH, maxFitW);

      this.buildCrowdDots();
      this.renderStaticStadium();
    }

    // Field feet (0,0 = HP, +y = CF, +x = RF) -> Canvas CSS pixels
    toScreen(fx, fy, fz = 0) {
      // Subtle isometric vertical foreshortening for lush broadcast depth
      const isoY = 0.90;
      return {
        x: this.originX + fx * this.scale,
        y: this.originY - fy * this.scale * isoY - fz * this.scale * 0.62,
      };
    }

    buildCrowdDots() {
      this.crowdDots = [];
      const colors = [
        '#f4ecda', '#d4a84b', '#e0533c', '#2c5da3', '#7a9ec2',
        '#c9b79c', '#9c2d3a', '#4a7a5c', '#e6c19d', '#b8cde0', '#d97a32',
      ];
      // Outfield & foul-line horseshoe tiered stands
      const rings = [434, 449, 464, 480, 496];
      rings.forEach((distBase, rIdx) => {
        const spanDeg = rIdx < 3 ? 68 : 64;
        const step = 1.65 - rIdx * 0.08;
        for (let deg = -spanDeg; deg <= spanDeg; deg += step) {
          // Leave concrete aisle gaps
          if (Math.abs((deg + 90) % 18) < 1.2) continue;
          const wallR = LD.wallDistanceAt(clamp(deg, -45, 45)) + 19 + rIdx * 13;
          const rad = (deg * Math.PI) / 180;
          const jitter = (Math.random() - 0.5) * 4;
          const fx = Math.sin(rad) * (wallR + jitter);
          const fy = Math.cos(rad) * (wallR + jitter);
          const pt = this.toScreen(fx, fy);
          if (pt.x < -10 || pt.x > this.width + 10 || pt.y < -10 || pt.y > this.height + 10) continue;
          this.crowdDots.push({
            x: pt.x, y: pt.y,
            deg,
            row: rIdx,
            color: colors[Math.floor(Math.random() * colors.length)],
            phase: Math.random() * Math.PI * 2,
            size: Math.max(1.5, this.scale * 2.15),
          });
        }
      });
      // Behind home plate / lower box seats
      for (let row = 0; row < 4; row++) {
        for (let ang = 116; ang <= 244; ang += 3.2) {
          if (Math.abs(ang - 180) < 10) continue;
          const rad = (ang * Math.PI) / 180;
          const r = 46 + row * 12;
          const fx = Math.sin(rad) * r;
          const fy = Math.cos(rad) * r - 4;
          const pt = this.toScreen(fx, fy);
          if (pt.y > this.height - 4) continue;
          this.crowdDots.push({
            x: pt.x, y: pt.y,
            deg: ang - 180,
            row,
            color: colors[Math.floor(Math.random() * colors.length)],
            phase: Math.random() * Math.PI * 2,
            size: Math.max(1.6, this.scale * 2.2),
          });
        }
      }
    }

    buildWallPath(ctx, offsetFeet = 0) {
      ctx.beginPath();
      const first = this.toScreen(Math.sin(-45 * Math.PI / 180) * (325 + offsetFeet), Math.cos(-45 * Math.PI / 180) * (325 + offsetFeet));
      ctx.moveTo(first.x, first.y);
      for (let deg = -45; deg <= 45; deg += 2.5) {
        const d = LD.wallDistanceAt(deg) + offsetFeet;
        const rad = (deg * Math.PI) / 180;
        const pt = this.toScreen(Math.sin(rad) * d, Math.cos(rad) * d);
        ctx.lineTo(pt.x, pt.y);
      }
    }

    renderStaticStadium() {
      const ctx = this.staticCtx;
      const w = this.width;
      const h = this.height;
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // 1. Deep night-stadium sky / outer concrete bowl
      const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.1, w * 0.5, h * 0.5, w * 0.72);
      bgGrad.addColorStop(0, '#132742');
      bgGrad.addColorStop(0.62, '#0c1829');
      bgGrad.addColorStop(1, '#070e18');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // 2. Curved stadium grandstand concrete deck
      ctx.save();
      ctx.beginPath();
      const outerR = 112;
      for (let deg = -72; deg <= 72; deg += 2.5) {
        const d = LD.wallDistanceAt(clamp(deg, -45, 45)) + outerR;
        const rad = (deg * Math.PI) / 180;
        const pt = this.toScreen(Math.sin(rad) * d, Math.cos(rad) * d);
        if (deg === -72) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
      }
      const bRight = this.toScreen(125, -45);
      const bMid = this.toScreen(0, -108);
      const bLeft = this.toScreen(-125, -45);
      ctx.lineTo(bRight.x, bRight.y);
      ctx.quadraticCurveTo(bMid.x, bMid.y, bLeft.x, bLeft.y);
      ctx.closePath();

      const standGrad = ctx.createRadialGradient(this.originX, this.originY - 120 * this.scale, 60 * this.scale, this.originX, this.originY - 220 * this.scale, 520 * this.scale);
      standGrad.addColorStop(0, '#1e324b');
      standGrad.addColorStop(0.6, '#18283d');
      standGrad.addColorStop(1, '#101b2b');
      ctx.fillStyle = standGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(212,168,75,0.22)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Seating tier arc rings
      [22, 38, 54, 70, 86].forEach((off, idx) => {
        ctx.beginPath();
        for (let deg = -68; deg <= 68; deg += 3) {
          const d = LD.wallDistanceAt(clamp(deg, -45, 45)) + off;
          const rad = (deg * Math.PI) / 180;
          const pt = this.toScreen(Math.sin(rad) * d, Math.cos(rad) * d);
          if (deg === -68) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
        }
        ctx.strokeStyle = idx === 2 ? 'rgba(212,168,75,0.28)' : 'rgba(255,255,255,0.06)';
        ctx.lineWidth = idx === 2 ? 1.8 : 1;
        ctx.stroke();
      });
      ctx.restore();

      // 3. Foul territory dirt / grass apron
      ctx.save();
      this.buildWallPath(ctx, 10);
      const apR = this.toScreen(95, -28);
      const apC = this.toScreen(0, -60);
      const apL = this.toScreen(-95, -28);
      ctx.lineTo(apR.x, apR.y);
      ctx.quadraticCurveTo(apC.x, apC.y, apL.x, apL.y);
      ctx.closePath();
      ctx.fillStyle = '#2b5d33';
      ctx.fill();

      // 4. Fair-territory warning track dirt
      this.buildWallPath(ctx, 0);
      const hp = this.toScreen(0, 0);
      ctx.lineTo(hp.x, hp.y);
      ctx.closePath();
      ctx.fillStyle = '#9c6c46';
      ctx.fill();

      // Clip interior grass field
      ctx.save();
      this.buildWallPath(ctx, -18);
      const hpIn = this.toScreen(0, 0);
      ctx.lineTo(hpIn.x, hpIn.y);
      ctx.closePath();
      ctx.clip();

      // Base outfield grass gradient
      const grassGrad = ctx.createRadialGradient(this.originX, this.originY - 120 * this.scale, 20 * this.scale, this.originX, this.originY - 180 * this.scale, 420 * this.scale);
      grassGrad.addColorStop(0, '#3e8e41');
      grassGrad.addColorStop(0.55, '#2f7634');
      grassGrad.addColorStop(1, '#235c2a');
      ctx.fillStyle = grassGrad;
      ctx.fillRect(0, 0, w, h);

      // Lush classic mowed grass striping (diagonal crisp lawn bands!)
      const stripeW = 24 * this.scale;
      ctx.fillStyle = 'rgba(255, 255, 220, 0.065)';
      for (let i = -24; i < 24; i += 2) {
        ctx.save();
        ctx.translate(this.originX, this.originY);
        ctx.rotate(-0.42);
        ctx.fillRect(i * stripeW, -600 * this.scale, stripeW, 750 * this.scale);
        ctx.restore();
      }
      // Subtle radial crossing bands from home plate
      ctx.fillStyle = 'rgba(10, 42, 16, 0.075)';
      for (let deg = -45; deg < 45; deg += 15) {
        const a1 = (deg * Math.PI) / 180;
        const a2 = ((deg + 7.5) * Math.PI) / 180;
        ctx.beginPath();
        ctx.moveTo(hp.x, hp.y);
        const p1 = this.toScreen(Math.sin(a1) * 440, Math.cos(a1) * 440);
        const p2 = this.toScreen(Math.sin(a2) * 440, Math.cos(a2) * 440);
        ctx.lineTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.closePath();
        ctx.fill();
      }

      // Subtle organic grass speckle texture
      ctx.fillStyle = 'rgba(255,255,230,0.03)';
      for (let i = 0; i < 360; i++) {
        const fx = (Math.random() - 0.5) * 480;
        const fy = Math.random() * 380;
        const pt = this.toScreen(fx, fy);
        ctx.fillRect(pt.x, pt.y, 1.5, 1.5);
      }
      ctx.restore(); // unclip grass

      // Warning track clay stipple
      ctx.save();
      this.buildWallPath(ctx, 0);
      ctx.lineTo(hp.x, hp.y);
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = 'rgba(65,36,18,0.18)';
      for (let deg = -44; deg <= 44; deg += 0.9) {
        const d = LD.wallDistanceAt(deg) - Math.random() * 16;
        const rad = (deg * Math.PI) / 180;
        const pt = this.toScreen(Math.sin(rad) * d, Math.cos(rad) * d);
        ctx.fillRect(pt.x, pt.y, 1.8, 1.8);
      }
      ctx.restore();

      // 5. Outfield Wall (Classic ivy/forest green padded wall + brass cap)
      ctx.save();
      this.buildWallPath(ctx, 7);
      ctx.strokeStyle = '#0e2415';
      ctx.lineWidth = Math.max(8, 11 * this.scale);
      ctx.lineCap = 'round';
      ctx.stroke();

      this.buildWallPath(ctx, 2);
      ctx.strokeStyle = '#1f4f2f';
      ctx.lineWidth = Math.max(5, 6.5 * this.scale);
      ctx.stroke();

      // Bright yellow/gold home run line cap
      this.buildWallPath(ctx, 1);
      ctx.strokeStyle = '#e5b84b';
      ctx.lineWidth = Math.max(1.8, 2.2 * this.scale);
      ctx.stroke();

      // Distance markers along outfield wall
      const markers = [
        { deg: -44, txt: '325' },
        { deg: -24, txt: '370' },
        { deg: 0,   txt: '405' },
        { deg: 24,  txt: '375' },
        { deg: 44,  txt: '330' },
      ];
      ctx.font = `700 ${Math.max(8, Math.round(9.5 * this.scale))}px "Courier New", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      markers.forEach((m) => {
        const d = LD.wallDistanceAt(m.deg) + 10;
        const rad = (m.deg * Math.PI) / 180;
        const pt = this.toScreen(Math.sin(rad) * d, Math.cos(rad) * d);
        ctx.fillStyle = '#0e1b2d';
        ctx.fillRect(pt.x - 12, pt.y - 6.5, 24, 13);
        ctx.strokeStyle = '#d4a84b';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(pt.x - 12, pt.y - 6.5, 24, 13);
        ctx.fillStyle = '#f4ecda';
        ctx.fillText(m.txt, pt.x, pt.y + 0.5);
      });

      // Foul Poles
      [-45, 45].forEach((deg) => {
        const d = LD.wallDistanceAt(deg);
        const rad = (deg * Math.PI) / 180;
        const pt = this.toScreen(Math.sin(rad) * d, Math.cos(rad) * d);
        ctx.fillStyle = '#f2c94c';
        ctx.fillRect(pt.x - 2, pt.y - 22 * this.scale, 4, 24 * this.scale);
        ctx.strokeStyle = '#6b4f0b';
        ctx.lineWidth = 0.7;
        ctx.strokeRect(pt.x - 2, pt.y - 22 * this.scale, 4, 24 * this.scale);
      });
      ctx.restore();

      // 6. Infield dirt skin arc (95 ft radius from pitcher's mound)
      const moundPt = this.toScreen(0, 60.5);
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(moundPt.x, moundPt.y, 96 * this.scale, 96 * this.scale * 0.90, 0, Math.PI * 1.12, Math.PI * 1.88);
      const rEdge = this.toScreen(75, 58);
      const rHome = this.toScreen(24, -14);
      const lHome = this.toScreen(-24, -14);
      const lEdge = this.toScreen(-75, 58);
      ctx.lineTo(rEdge.x, rEdge.y);
      ctx.lineTo(rHome.x, rHome.y);
      ctx.quadraticCurveTo(this.toScreen(0, -30).x, this.toScreen(0, -30).y, lHome.x, lHome.y);
      ctx.lineTo(lEdge.x, lEdge.y);
      ctx.closePath();
      const dirtGrad = ctx.createRadialGradient(moundPt.x, moundPt.y, 12 * this.scale, moundPt.x, moundPt.y, 110 * this.scale);
      dirtGrad.addColorStop(0, '#c48d5d');
      dirtGrad.addColorStop(0.7, '#b07849');
      dirtGrad.addColorStop(1, '#98643a');
      ctx.fillStyle = dirtGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(72, 41, 18, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Dirt texture grain
      ctx.fillStyle = 'rgba(65,32,12,0.12)';
      for (let i = 0; i < 190; i++) {
        const fx = (Math.random() - 0.5) * 165;
        const fy = -18 + Math.random() * 170;
        const pt = this.toScreen(fx, fy);
        ctx.fillRect(pt.x, pt.y, 1.3, 1.3);
      }

      // Inner infield grass diamond
      const b1 = this.toScreen(54, 62);
      const b2 = this.toScreen(0, 116);
      const b3 = this.toScreen(-54, 62);
      const bH = this.toScreen(0, 12);
      ctx.beginPath();
      ctx.moveTo(bH.x, bH.y);
      ctx.lineTo(b1.x, b1.y);
      ctx.lineTo(b2.x, b2.y);
      ctx.lineTo(b3.x, b3.y);
      ctx.closePath();
      ctx.fillStyle = '#338137';
      ctx.fill();
      // Inner infield subtle mow stripes
      ctx.save();
      ctx.clip();
      ctx.fillStyle = 'rgba(255,255,220,0.08)';
      for (let x = -70; x < 70; x += 16) {
        const pTop = this.toScreen(x, 125);
        ctx.fillRect(pTop.x, pTop.y, 8 * this.scale, 130 * this.scale);
      }
      ctx.restore();
      ctx.strokeStyle = 'rgba(68, 42, 18, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      // 7. Chalked Foul Lines & Basepaths
      ctx.save();
      const lfLine = this.toScreen(Math.sin(-45 * Math.PI / 180) * 325, Math.cos(-45 * Math.PI / 180) * 325);
      const rfLine = this.toScreen(Math.sin(45 * Math.PI / 180) * 330, Math.cos(45 * Math.PI / 180) * 330);
      ctx.strokeStyle = 'rgba(250, 246, 236, 0.88)';
      ctx.lineWidth = Math.max(1.5, 2.0 * this.scale);
      ctx.beginPath();
      ctx.moveTo(hp.x, hp.y);
      ctx.lineTo(lfLine.x, lfLine.y);
      ctx.moveTo(hp.x, hp.y);
      ctx.lineTo(rfLine.x, rfLine.y);
      ctx.stroke();

      // Batter's boxes & Home Plate dirt ring
      ctx.strokeStyle = 'rgba(250,246,236,0.58)';
      ctx.lineWidth = 1.1;
      const drawBox = (fx, fy, fw, fh) => {
        const p = this.toScreen(fx - fw / 2, fy + fh / 2);
        ctx.strokeRect(p.x, p.y, fw * this.scale, fh * this.scale * 0.9);
      };
      drawBox(-5.8, 0.5, 4.8, 8.5);
      drawBox(5.8, 0.5, 4.8, 8.5);
      // On-deck circles
      [-28, 28].forEach((ox) => {
        const op = this.toScreen(ox, -11);
        ctx.beginPath();
        ctx.ellipse(op.x, op.y, 6.2 * this.scale, 5.4 * this.scale, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(212,168,75,0.16)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(250,246,236,0.45)';
        ctx.stroke();
      });
      ctx.restore();

      // 8. Pitcher's Mound + Rubber
      ctx.save();
      const mg = ctx.createRadialGradient(moundPt.x, moundPt.y - 2, 1, moundPt.x, moundPt.y, 11 * this.scale);
      mg.addColorStop(0, '#cfa074');
      mg.addColorStop(0.6, '#b77f51');
      mg.addColorStop(1, '#986339');
      ctx.beginPath();
      ctx.ellipse(moundPt.x, moundPt.y, 10.5 * this.scale, 9.4 * this.scale, 0, 0, Math.PI * 2);
      ctx.fillStyle = mg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(65,32,12,0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#f8f4ea';
      ctx.fillRect(moundPt.x - 3.6 * this.scale, moundPt.y - 1.1 * this.scale, 7.2 * this.scale, 2.2 * this.scale);
      ctx.restore();

      // 9. Raised Bases & Home Plate
      const drawBase = (fx, fy, rot = 0) => {
        const p = this.toScreen(fx, fy);
        const s = Math.max(4.5, 5.6 * this.scale);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(rot);
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(-s / 2 + 1.5, -s / 2 + 1.8, s, s);
        ctx.fillStyle = '#faf7f0';
        ctx.fillRect(-s / 2, -s / 2, s, s);
        ctx.strokeStyle = '#c8c0b0';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(-s / 2, -s / 2, s, s);
        ctx.restore();
      };
      drawBase(63.6, 63.6, Math.PI / 4);
      drawBase(0, 127.3, Math.PI / 4);
      drawBase(-63.6, 63.6, Math.PI / 4);

      // Home Plate pentagon
      ctx.save();
      const hs = Math.max(4.2, 4.8 * this.scale);
      ctx.translate(hp.x, hp.y);
      ctx.beginPath();
      ctx.moveTo(0, hs * 0.8);
      ctx.lineTo(-hs, hs * 0.1);
      ctx.lineTo(-hs, -hs * 0.7);
      ctx.lineTo(hs, -hs * 0.7);
      ctx.lineTo(hs, hs * 0.1);
      ctx.closePath();
      ctx.fillStyle = '#faf7f0';
      ctx.fill();
      ctx.strokeStyle = '#b4ab9a';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();

      // 10. Dugouts (1B & 3B sides)
      const drawDugout = (side) => {
        const p1 = this.toScreen(side * 66, 22);
        const p2 = this.toScreen(side * 102, 56);
        const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        ctx.save();
        ctx.translate(p1.x, p1.y);
        ctx.rotate(angle);
        ctx.fillStyle = '#182436';
        ctx.fillRect(0, side > 0 ? 4 : -18, len, 14);
        ctx.strokeStyle = '#d4a84b';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(0, side > 0 ? 4 : -18, len, 14);
        // Subtle roof slats
        ctx.fillStyle = side > 0 ? '#6e1d26' : '#0e2545';
        ctx.fillRect(2, side > 0 ? 6 : -16, len - 4, 10);
        ctx.restore();
      };
      drawDugout(-1);
      drawDugout(1);

      // 11. Warm Stadium Floodlight Glow Pools (4 corner light towers)
      const towers = [
        [this.originX - w * 0.41, h * 0.14],
        [this.originX + w * 0.41, h * 0.14],
        [this.originX - w * 0.44, h * 0.72],
        [this.originX + w * 0.44, h * 0.72],
      ];
      towers.forEach(([tx, ty]) => {
        const lg = ctx.createRadialGradient(tx, ty, 2, tx, ty, w * 0.34);
        lg.addColorStop(0, 'rgba(255, 240, 198, 0.22)');
        lg.addColorStop(0.28, 'rgba(255, 232, 180, 0.06)');
        lg.addColorStop(1, 'rgba(255, 232, 180, 0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(tx, ty, w * 0.34, 0, Math.PI * 2);
        ctx.fill();
        // Tower beacon dot
        ctx.fillStyle = '#fff5d6';
        ctx.beginPath();
        ctx.arc(tx, ty, 3.2, 0, Math.PI * 2);
        ctx.fill();
      });

      // 12. Subtle Vintage Center-Field Scoreboard Structure
      const sbPt = this.toScreen(0, 424);
      ctx.save();
      ctx.fillStyle = '#0c1c14';
      ctx.strokeStyle = '#d4a84b';
      ctx.lineWidth = 2;
      const sbW = Math.min(116, w * 0.22);
      const sbH = Math.max(22, h * 0.048);
      ctx.fillRect(sbPt.x - sbW / 2, sbPt.y - sbH - 4, sbW, sbH);
      ctx.strokeRect(sbPt.x - sbW / 2, sbPt.y - sbH - 4, sbW, sbH);
      ctx.restore();

      ctx.restore();
    }

    triggerFX(fx) {
      if (!fx) return;
      if (fx.type === 'shake') {
        this.shakeMag = Math.max(this.shakeMag, (fx.intensity || 0.5) * 9);
      } else if (fx.type === 'crowd') {
        this.crowdExcite = Math.max(this.crowdExcite, fx.level || 0.5);
        if ((fx.level || 0) >= 0.72) this.waveTimer = Math.max(this.waveTimer, 3.6);
        // Spawn camera flashes
        const count = Math.round((fx.level || 0.5) * 28);
        for (let i = 0; i < count; i++) {
          const d = this.crowdDots[Math.floor(Math.random() * this.crowdDots.length)];
          if (d) this.flashes.push({ x: d.x, y: d.y, life: 0.25 + Math.random() * 0.35, maxLife: 0.6 });
        }
      } else if (fx.type === 'confetti') {
        this.crowdExcite = 1.0;
        this.waveTimer = 5.0;
        const cols = ['#f0b942', '#e0533c', '#f4ecda', '#45b8d9', '#66c96e', '#b978e6'];
        for (let i = 0; i < 120; i++) {
          this.particles.push({
            kind: 'confetti',
            x: this.width * (0.15 + Math.random() * 0.7),
            y: this.height * (0.1 + Math.random() * 0.22),
            vx: (Math.random() - 0.5) * 180,
            vy: -140 - Math.random() * 140,
            size: 3.5 + Math.random() * 4.5,
            rot: Math.random() * Math.PI * 2,
            vr: (Math.random() - 0.5) * 10,
            color: cols[Math.floor(Math.random() * cols.length)],
            life: 2.2 + Math.random() * 1.4,
            maxLife: 3.6,
          });
        }
      } else if (fx.type === 'dust') {
        const map = ['1B', '2B', '3B'];
        const bp = LD.BASE_POS[map[fx.baseIdx || 0]];
        const pt = this.toScreen(bp.x, bp.y);
        for (let i = 0; i < 18; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 18 + Math.random() * 50;
          this.particles.push({
            kind: 'dust',
            x: pt.x, y: pt.y,
            vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd * 0.7 - 12,
            size: 4 + Math.random() * 6,
            color: '#d9b58d',
            life: 0.55 + Math.random() * 0.35,
            maxLife: 0.9,
          });
        }
      } else if (fx.type === 'banner' || fx.type === 'homerun') {
        const isHR = fx.type === 'homerun';
        this.banner = {
          text: fx.text,
          sub: fx.sub || '',
          color: isHR ? '#f4c04e' : (fx.color || '#f4ecda'),
          isHR,
          timer: 0,
          duration: isHR ? 2.4 : 1.45,
        };
      }
    }

    drawSpritePlayer(ctx, x, y, teamColor, capColor, skin, opts = {}) {
      const s = Math.max(0.75, this.scale * 0.95) * (opts.scale || 1);
      ctx.save();
      ctx.translate(x, y);

      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.ellipse(1, 3 * s, 5.2 * s, 2.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      // Running bob
      const bob = opts.bob || 0;
      ctx.translate(0, bob);

      // Body / jersey shoulders
      ctx.fillStyle = teamColor;
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.ellipse(0, -1.5 * s, 4.6 * s, 3.8 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Bat if batter
      if (opts.hasBat) {
        const swingAngle = opts.swingAngle ?? -0.65;
        const side = opts.batSide === 'L' ? -1 : 1;
        ctx.save();
        ctx.translate(side * 2.5 * s, -2 * s);
        ctx.rotate(swingAngle * side);
        ctx.fillStyle = '#e2b56e';
        ctx.strokeStyle = '#5c3c18';
        ctx.lineWidth = 0.7;
        ctx.fillRect(-1.0 * s, -12 * s, 2.0 * s, 11.5 * s);
        ctx.strokeRect(-1.0 * s, -12 * s, 2.0 * s, 11.5 * s);
        ctx.restore();
      }

      // Glove dot for fielders
      if (opts.hasGlove) {
        ctx.fillStyle = '#7c4724';
        ctx.beginPath();
        ctx.arc(4.2 * s, -2.5 * s, 2.0 * s, 0, Math.PI * 2);
        ctx.fill();
      }

      // Head + Cap
      ctx.fillStyle = skin || '#dfba98';
      ctx.beginPath();
      ctx.arc(0, -5.8 * s, 3.2 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = capColor;
      ctx.beginPath();
      ctx.arc(0, -6.5 * s, 3.1 * s, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-3.1 * s, -6.8 * s, 6.2 * s, 1.3 * s);

      // Tiny jersey label underneath when hovered/active
      if (opts.label) {
        ctx.font = `700 ${Math.max(7.5, Math.round(7.8 * this.scale))}px "Courier New", monospace`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(10,18,30,0.72)';
        const tw = ctx.measureText(opts.label).width + 6;
        ctx.fillRect(-tw / 2, 4.5 * s, tw, 10);
        ctx.fillStyle = '#f4ecda';
        ctx.fillText(opts.label, 0, 12.2);
      }

      ctx.restore();
    }

    render(dt) {
      this.time += dt;
      const ctx = this.ctx;
      const eng = this.engine;

      // Decay FX
      this.shakeMag *= Math.pow(0.04, dt);
      if (this.shakeMag < 0.15) this.shakeMag = 0;
      this.crowdExcite = Math.max(0.08, this.crowdExcite - dt * 0.24);
      if (this.waveTimer > 0) this.waveTimer = Math.max(0, this.waveTimer - dt);

      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // Apply micro screen shake
      if (this.shakeMag > 0) {
        ctx.translate((Math.random() - 0.5) * this.shakeMag, (Math.random() - 0.5) * this.shakeMag);
      }

      // 1. Draw cached static stadium
      ctx.drawImage(this.staticCanvas, 0, 0, this.width, this.height);

      // 2. Center-field scoreboard live miniature readout
      const sbPt = this.toScreen(0, 424);
      const sbH = Math.max(22, this.height * 0.048);
      ctx.save();
      ctx.font = `700 ${Math.max(8, Math.round(sbH * 0.42))}px "Courier New", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f2c94c';
      const innLbl = `${eng.half === 'top' ? '▲' : '▼'}${eng.inning}`;
      ctx.fillText(`${eng.teams.away.abbr} ${eng.teams.away.score}  ${innLbl}  ${eng.teams.home.abbr} ${eng.teams.home.score}`, sbPt.x, sbPt.y - sbH * 0.52 - 3);
      ctx.restore();

      // 3. Animated crowd pixels + wave + camera flashes
      for (let i = 0; i < this.crowdDots.length; i++) {
        const d = this.crowdDots[i];
        let dy = Math.sin(this.time * 2.2 + d.phase) * 0.7;
        if (this.crowdExcite > 0.2) {
          dy += Math.sin(this.time * 11 + d.phase) * (this.crowdExcite * 2.8);
        }
        if (this.waveTimer > 0) {
          const wavePos = ((this.time * 95) % 160) - 80;
          const dist = Math.abs(d.deg - wavePos);
          if (dist < 14) {
            dy -= (1 - dist / 14) * (4.5 + d.row * 0.5);
          }
        }
        ctx.fillStyle = d.color;
        ctx.fillRect(d.x - d.size * 0.5, d.y - d.size * 0.5 + dy, d.size, d.size * 1.15);
      }

      // Camera flashes in crowd
      for (let i = this.flashes.length - 1; i >= 0; i--) {
        const f = this.flashes[i];
        f.life -= dt;
        if (f.life <= 0) { this.flashes.splice(i, 1); continue; }
        const a = Math.sin((f.life / f.maxLife) * Math.PI);
        ctx.fillStyle = `rgba(255,255,245,${a})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, 4.5 * a + 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Fielders & active play choreography
      const def = eng.getDefense();
      const off = eng.getOffense();
      const shiftHomes = LD.FIELDER_HOMES[def.shift || 'normal'] || LD.FIELDER_HOMES.normal;
      const play = eng.activePlay;
      const playT = eng.phase === 'BALL_IN_PLAY' && play ? clamp(eng.phaseTimer / eng.phaseDuration, 0, 1) : 0;

      const defJersey = def.id === 'titans' ? def.cream : '#f2ead7';
      const defCap = def.primary;
      const offJersey = off.primary;
      const offCap = off.secondary;

      // Draw 8 non-pitcher/catcher + pitcher
      Object.entries(shiftHomes).forEach(([pos, home]) => {
        if (pos === 'P' || pos === 'C') return;
        let fx = home.x;
        let fy = home.y;
        let bob = Math.sin(this.time * 3 + fx * 0.1) * 0.55;

        if (play && play.fielderPos === pos) {
          const moveT = easeOutCubic(Math.min(1, playT * 1.18));
          fx = lerp(home.x, play.endX, play.hr ? 0.65 * moveT : moveT);
          fy = lerp(home.y, play.endY, play.hr ? 0.65 * moveT : moveT);
          bob = Math.abs(Math.sin(this.time * 18)) * -2.6;
        }
        const pt = this.toScreen(fx, fy);
        const fPlayer = eng.getFielderByPos(def, pos);
        this.drawSpritePlayer(ctx, pt.x, pt.y, defJersey, defCap, fPlayer.skin, {
          hasGlove: true, bob, scale: 0.96, label: pos,
        });
      });

      // Catcher & Umpire
      const cPos = this.toScreen(0, -10.5);
      const catcher = eng.getCatcher(def);
      this.drawSpritePlayer(ctx, cPos.x, cPos.y, defJersey, defCap, catcher.skin, { hasGlove: true, scale: 0.95 });
      const uPos = this.toScreen(0, -21);
      this.drawSpritePlayer(ctx, uPos.x, uPos.y, '#18202c', '#0b0e14', '#e0ba96', { scale: 0.92 });

      // Pitcher on mound (with windup kick & follow-through!)
      const pitcher = eng.getPitcher();
      const moundPt = this.toScreen(0, 60.5);
      let pBob = 0;
      let pScale = 1.05;
      if (eng.phase === 'WINDUP') {
        const wt = clamp(eng.phaseTimer / eng.phaseDuration, 0, 1);
        pBob = Math.sin(wt * Math.PI) * -5.2;
        pScale = 1.05 + Math.sin(wt * Math.PI) * 0.08;
      } else if (eng.phase === 'PITCH_FLIGHT') {
        pBob = 2.0;
      }
      this.drawSpritePlayer(ctx, moundPt.x, moundPt.y, defJersey, defCap, pitcher.skin, {
        hasGlove: true, bob: pBob, scale: pScale,
      });

      // Baserunners on 1B, 2B, 3B (leading off + sprinting during ball in play)
      const baseCoords = [LD.BASE_POS['1B'], LD.BASE_POS['2B'], LD.BASE_POS['3B'], LD.BASE_POS['HP']];
      eng.bases.forEach((runnerObj, idx) => {
        if (!runnerObj) return;
        let rx = baseCoords[idx].x;
        let ry = baseCoords[idx].y;
        // Slight realistic lead off
        if (idx === 0) { rx -= 6; ry += 7; }
        else if (idx === 1) { rx -= 8; ry -= 6; }
        else if (idx === 2) { rx += 6; ry -= 7; }
        let bob = Math.sin(this.time * 4 + idx) * 0.6;
        if (eng.phase === 'BALL_IN_PLAY' && play) {
          const nextIdx = (idx + 1) % 4;
          const t = easeOutCubic(Math.min(1, playT * (play.hr ? 0.85 : 1.0)));
          rx = lerp(baseCoords[idx].x, baseCoords[nextIdx].x, t);
          ry = lerp(baseCoords[idx].y, baseCoords[nextIdx].y, t);
          bob = Math.abs(Math.sin(this.time * 18)) * -2.8;
        }
        const pt = this.toScreen(rx, ry);
        this.drawSpritePlayer(ctx, pt.x, pt.y, offJersey, offCap, runnerObj.player.skin, {
          scale: 0.96, bob,
        });
      });

      // Active Batter in batter's box (with swing arc!)
      const batter = eng.getBatter();
      const bHand = eng.getEffectiveHand(batter, pitcher);
      const bx = bHand === 'L' ? 6.5 : -6.5;
      let swingAngle = -0.7;
      let batterPt = this.toScreen(bx, 1.5);
      if (eng.phase === 'BALL_IN_PLAY' && play) {
        const sprintT = clamp(playT * 1.1, 0, 1);
        const rx = lerp(0, LD.BASE_POS['1B'].x, sprintT);
        const ry = lerp(0, LD.BASE_POS['1B'].y, sprintT);
        batterPt = this.toScreen(rx, ry);
        this.drawSpritePlayer(ctx, batterPt.x, batterPt.y, offJersey, offCap, batter.skin, {
          scale: 1.0, bob: Math.abs(Math.sin(this.time * 20)) * -2.8,
        });
      } else {
        if (eng.phase === 'PITCH_FLIGHT') {
          const ptT = clamp(eng.phaseTimer / eng.phaseDuration, 0, 1);
          if (ptT > 0.72) swingAngle = lerp(-0.7, 1.85, (ptT - 0.72) / 0.28);
        } else if (eng.phase === 'BETWEEN_PLAY' && eng.pendingResult && ['SWING_STRIKE', 'K_SWINGING', 'FOUL'].includes(eng.pendingResult.kind)) {
          swingAngle = 1.95;
        }
        this.drawSpritePlayer(ctx, batterPt.x, batterPt.y, offJersey, offCap, batter.skin, {
          hasBat: true, batSide: bHand, swingAngle, scale: 1.06,
        });
      }

      // 5. PITCH FLIGHT Ball Trajectory & Spin Indicator
      if (eng.phase === 'PITCH_FLIGHT' && eng.pendingPitch) {
        const pp = eng.pendingPitch;
        const t = clamp(eng.phaseTimer / eng.phaseDuration, 0, 1);
        // Curve horizontally by breakX and vertically by breakZ
        const releasePt = this.toScreen(pitcher.throws === 'L' ? -2.2 : 2.2, 56, 6);
        const platePt = this.toScreen(pp.actualX * 2.2, -1, 2.5);
        const curveX = Math.sin(t * Math.PI) * pp.breakX * 0.42 * this.scale;
        const curveY = -Math.sin(t * Math.PI) * pp.breakZ * 0.28 * this.scale;

        const bxNow = lerp(releasePt.x, platePt.x, t) + curveX;
        const byNow = lerp(releasePt.y, platePt.y, t) + curveY;

        this.pitchTrail.push({ x: bxNow, y: byNow, life: 0.22 });
        // Draw motion blur trail
        for (let i = 0; i < this.pitchTrail.length; i++) {
          const tr = this.pitchTrail[i];
          const a = (i / this.pitchTrail.length) * 0.55;
          ctx.fillStyle = pp.color;
          ctx.globalAlpha = a;
          ctx.beginPath();
          ctx.arc(tr.x, tr.y, 1.5 + (i / this.pitchTrail.length) * 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        // Spin ring
        ctx.strokeStyle = pp.color;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(bxNow, byNow, 6.2, this.time * 24, this.time * 24 + Math.PI * 1.15);
        ctx.stroke();

        // Crisp white baseball
        ctx.fillStyle = '#fffdf8';
        ctx.beginPath();
        ctx.arc(bxNow, byNow, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#c83e37';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      } else {
        this.pitchTrail.length = 0;
      }

      // 6. BATTED BALL Trajectory Arc, Shadow Offset & Exit Trail
      if (eng.phase === 'BALL_IN_PLAY' && play) {
        const t = clamp(eng.phaseTimer / eng.phaseDuration, 0, 1);
        const fx = lerp(play.startX, play.endX, t);
        const fy = lerp(play.startY, play.endY, t);
        let fz;
        if (play.kind === 'ground') {
          // Realistic infield turf bounces!
          fz = Math.abs(Math.sin(t * Math.PI * 3.5)) * play.peakZ * (1 - t * 0.72);
        } else {
          // Parabolic ballistic flight
          fz = 4 * t * (1 - t) * play.peakZ;
        }

        const shadowPt = this.toScreen(fx, fy, 0);
        const ballPt = this.toScreen(fx, fy, fz);

        // Shadow offset on field grass (shrinks slightly & softens at high altitude!)
        const shAlpha = clamp(0.45 - fz / 260, 0.14, 0.45);
        const shRadius = clamp(3.4 - fz / 80, 1.8, 3.6);
        ctx.fillStyle = `rgba(0,0,0,${shAlpha})`;
        ctx.beginPath();
        ctx.ellipse(shadowPt.x, shadowPt.y, shRadius * 1.15, shRadius * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();

        // Landing marker pulse ring for fly balls
        if (play.kind !== 'ground') {
          const endPt = this.toScreen(play.endX, play.endY, 0);
          ctx.strokeStyle = play.hr ? 'rgba(244,192,78,0.65)' : 'rgba(255,255,255,0.38)';
          ctx.lineWidth = 1.4;
          const r = 5 + Math.sin(this.time * 12) * 2.5;
          ctx.beginPath();
          ctx.ellipse(endPt.x, endPt.y, r, r * 0.7, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Hit-exit trail ribbon
        this.trail.push({ x: ballPt.x, y: ballPt.y, life: 0.42 });
        if (this.trail.length > 26) this.trail.shift();
        ctx.beginPath();
        for (let i = 0; i < this.trail.length; i++) {
          const pt = this.trail[i];
          if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
        }
        ctx.strokeStyle = play.hr ? '#f5b83d' : (play.exitVelo >= 98 ? '#fff0c4' : 'rgba(255,255,255,0.72)');
        ctx.lineWidth = play.hr ? 3.8 : 2.3;
        ctx.lineCap = 'round';
        ctx.stroke();

        // Ball scales up slightly with altitude for crisp 3D feel
        const bRad = clamp(3.2 + fz * 0.036, 3.0, 7.2);
        ctx.fillStyle = '#fffdf8';
        ctx.beginPath();
        ctx.arc(ballPt.x, ballPt.y, bRad, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = play.hr ? '#d98a1c' : '#c0392b';
        ctx.lineWidth = 1.0;
        ctx.stroke();

        // Live exit velocity / distance telemetry chip near ball end
        if (t > 0.2 && play.kind !== 'ground') {
          ctx.save();
          const chipTxt = `${play.exitVelo} MPH · ${Math.round(play.distance * t)} FT`;
          ctx.font = '700 10px "Courier New", monospace';
          const tw = ctx.measureText(chipTxt).width + 12;
          const cx = clamp(ballPt.x, tw / 2 + 8, this.width - tw / 2 - 8);
          const cy = Math.max(24, ballPt.y - 18);
          ctx.fillStyle = 'rgba(10, 20, 34, 0.85)';
          ctx.strokeStyle = play.hr ? '#f0b942' : 'rgba(212,168,75,0.6)';
          ctx.lineWidth = 1;
          ctx.fillRect(cx - tw / 2, cy - 9, tw, 17);
          ctx.strokeRect(cx - tw / 2, cy - 9, tw, 17);
          ctx.fillStyle = play.hr ? '#f5c758' : '#f4ecda';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(chipTxt, cx, cy);
          ctx.restore();
        }
      } else {
        this.trail.length = 0;
      }

      // 7. Particles (dust puffs, HR confetti)
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) { this.particles.splice(i, 1); continue; }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const alpha = clamp(p.life / p.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = alpha;
        if (p.kind === 'confetti') {
          p.vy += 210 * dt;
          p.vx *= 0.99;
          p.rot += p.vr * dt;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size * 0.28, p.size, p.size * 0.56);
        } else {
          p.size += 12 * dt;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 8. Inning Change Overlay Card
      if (eng.phase === 'INNING_CHANGE') {
        ctx.save();
        ctx.fillStyle = 'rgba(7, 14, 24, 0.52)';
        ctx.fillRect(0, 0, this.width, this.height);
        ctx.fillStyle = '#0e1b2d';
        ctx.strokeStyle = '#d4a84b';
        ctx.lineWidth = 2.5;
        const bw = Math.min(280, this.width * 0.65);
        const bh = 68;
        ctx.fillRect(this.width / 2 - bw / 2, this.height / 2 - bh / 2, bw, bh);
        ctx.strokeRect(this.width / 2 - bw / 2, this.height / 2 - bh / 2, bw, bh);
        ctx.font = '900 22px Georgia, serif';
        ctx.fillStyle = '#f4c04e';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(eng.inningChangeText, this.width / 2, this.height / 2 - 8);
        ctx.font = '600 11px "Courier New", monospace';
        ctx.fillStyle = '#f4ecda';
        ctx.fillText(`${eng.teams.away.abbr} ${eng.teams.away.score}  —  ${eng.teams.home.abbr} ${eng.teams.home.score}`, this.width / 2, this.height / 2 + 16);
        ctx.restore();
      }

      // 9. Animated Floating Play Callout Banner
      if (this.banner) {
        this.banner.timer += dt;
        const b = this.banner;
        if (b.timer >= b.duration) {
          this.banner = null;
        } else {
          const p = b.timer / b.duration;
          const enter = easeOutCubic(clamp(p / 0.14, 0, 1));
          const exit = p > 0.78 ? clamp((1 - p) / 0.22, 0, 1) : 1;
          const alpha = enter * exit;
          const scale = (b.isHR ? 0.85 : 0.92) + enter * (b.isHR ? 0.15 : 0.08);
          const cy = this.height * (b.isHR ? 0.34 : 0.29) - (1 - enter) * 14;

          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(this.width / 2, cy);
          ctx.scale(scale, scale);

          ctx.font = `900 ${b.isHR ? 24 : 18}px Georgia, serif`;
          const tw = Math.max(190, ctx.measureText(b.text).width + 44);
          const th = b.sub ? (b.isHR ? 58 : 48) : 36;

          ctx.fillStyle = 'rgba(11, 22, 37, 0.92)';
          ctx.strokeStyle = b.color;
          ctx.lineWidth = b.isHR ? 3 : 2;
          ctx.fillRect(-tw / 2, -th / 2, tw, th);
          ctx.strokeRect(-tw / 2, -th / 2, tw, th);

          ctx.fillStyle = b.color;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(b.text, 0, b.sub ? -8 : 0);

          if (b.sub) {
            ctx.font = '700 10.5px "Courier New", monospace';
            ctx.fillStyle = '#f4ecda';
            ctx.fillText(b.sub, 0, b.isHR ? 14 : 11);
          }
          ctx.restore();
        }
      }

      ctx.restore();
    }
  }

  LD.StadiumRenderer = StadiumRenderer;
})(window.LD);
