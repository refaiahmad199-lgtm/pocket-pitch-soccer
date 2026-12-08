// Everything the eye sees: the stands and crowd, the marked pitch, the goals, the two kits,
// the ball, the scoreboard and clock, and the title, pause and full-time screens. The canvas
// is scaled to the window; the game logic always works in the fixed 1280x720 logical area.
import { BALL, FIELD, GOAL, MATCH_SECONDS, PALETTE, PITCH, PLAYER, TEAMS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PITCH_CX = PITCH.x + PITCH.width / 2;
const PITCH_CY = PITCH.y + PITCH.height / 2;
const GOAL_TOP = PITCH_CY - GOAL.mouth / 2;
const GOAL_BOTTOM = PITCH_CY + GOAL.mouth / 2;
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Deterministic crowd seats: a hash of the index gives a stable, non-flickering crowd. */
const CROWD = [];
for (let i = 0; i < 420; i += 1) {
  const h = Math.sin(i * 127.1) * 43758.5453;
  const frac = h - Math.floor(h);
  const h2 = Math.sin(i * 311.7) * 12543.1234;
  const frac2 = h2 - Math.floor(h2);
  CROWD.push({
    x: 30 + frac * (FIELD.width - 60),
    row: i % 3,
    top: i % 2 === 0,
    shade: frac2,
    phase: frac * Math.PI * 2,
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    offsetX = (canvas.width - FIELD.width * scale) / 2;
    offsetY = (canvas.height - FIELD.height * scale) / 2;
  }
  window.addEventListener('resize', resize);
  resize();

  function drawCrowd(state, time) {
    const bounce = state.crowdExcite;
    for (const seat of CROWD) {
      const yBase = seat.top ? 18 + seat.row * 26 : FIELD.height - 14 - seat.row * 26;
      const jump = bounce > 0.02 ? Math.abs(Math.sin(time * 9 + seat.phase)) * bounce * 9 : 0;
      const shade = seat.shade;
      ctx.fillStyle = shade < 0.25 ? '#e8e4d8' : shade < 0.5 ? '#d95f4b' : shade < 0.75 ? '#5b8dd9' : '#f2c94c';
      ctx.beginPath();
      ctx.arc(seat.x, yBase - jump, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPitch() {
    // Mowing stripes.
    const stripes = 10;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      ctx.fillRect(PITCH.x + (PITCH.width / stripes) * i, PITCH.y, PITCH.width / stripes + 1, PITCH.height);
    }
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 3;
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
    ctx.beginPath();
    ctx.moveTo(PITCH_CX, PITCH.y);
    ctx.lineTo(PITCH_CX, PITCH.y + PITCH.height);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(PITCH_CX, PITCH_CY, 80, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.line;
    ctx.beginPath();
    ctx.arc(PITCH_CX, PITCH_CY, 5, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes and arcs, both ends.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
      const dir = side === 0 ? 1 : -1;
      ctx.strokeRect(Math.min(x0, x0 + dir * 150), PITCH_CY - 130, 150, 260);
      ctx.strokeRect(Math.min(x0, x0 + dir * 60), PITCH_CY - 80, 60, 160);
      ctx.beginPath();
      ctx.arc(x0 + dir * 105, PITCH_CY, 70, side === 0 ? -Math.PI / 3 : Math.PI - Math.PI / 3, side === 0 ? Math.PI / 3 : Math.PI + Math.PI / 3);
      ctx.stroke();
      // Corner arcs.
      for (const cy of [PITCH.y, PITCH.y + PITCH.height]) {
        ctx.beginPath();
        ctx.arc(x0, cy, 18, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Penalty spot.
      ctx.beginPath();
      ctx.arc(x0 + dir * 105, PITCH_CY, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawGoals() {
    for (const side of [0, 1]) {
      const x0 = side === 0 ? PITCH.x - GOAL.depth : PITCH.x + PITCH.width;
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(x0, GOAL_TOP, GOAL.depth, GOAL.mouth);
      // Net mesh.
      ctx.strokeStyle = PALETTE.goalNet;
      ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i += 1) {
        ctx.beginPath();
        ctx.moveTo(x0 + (GOAL.depth / 4) * i, GOAL_TOP);
        ctx.lineTo(x0 + (GOAL.depth / 4) * i, GOAL_BOTTOM);
        ctx.stroke();
      }
      for (let i = 0; i <= 6; i += 1) {
        ctx.beginPath();
        ctx.moveTo(x0, GOAL_TOP + (GOAL.mouth / 6) * i);
        ctx.lineTo(x0 + GOAL.depth, GOAL_TOP + (GOAL.mouth / 6) * i);
        ctx.stroke();
      }
      // Posts and crossbar.
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(side === 0 ? PITCH.x : PITCH.x + PITCH.width, GOAL_TOP);
      ctx.lineTo(side === 0 ? PITCH.x : PITCH.x + PITCH.width, GOAL_BOTTOM);
      ctx.stroke();
    }
  }

  function drawPlayer(p, state, time) {
    const team = TEAMS[p.team];
    const isControlled = state.controlled === p.index && p.team === 0 && state.phase === 'play';
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + PLAYER.radius * 0.75, PLAYER.radius * 0.9, PLAYER.radius * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    // Selection ring for the player you control.
    if (isControlled) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 13px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('YOU', p.x, p.y - PLAYER.radius - 12);
      // Sprint direction tick.
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - PLAYER.radius - 26);
      ctx.lineTo(p.x - 6, p.y - PLAYER.radius - 36);
      ctx.lineTo(p.x + 6, p.y - PLAYER.radius - 36);
      ctx.closePath();
      ctx.fill();
    }
    // Body: shirt circle, shorts band, head.
    ctx.fillStyle = team.shirt;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = team.shirtDark;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
    ctx.stroke();
    // Face direction: a small nose tick toward where the player faces.
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(p.x + p.facing * (PLAYER.radius - 5), p.y - 4, 3, 0, Math.PI * 2);
    ctx.fill();
    // Number.
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.num), p.x, p.y + 1);
    ctx.textBaseline = 'alphabetic';
    // Stamina ring under the controlled player.
    if (isControlled) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      roundRect(ctx, p.x - 20, p.y + PLAYER.radius + 6, 40, 6, 3);
      ctx.fill();
      ctx.fillStyle = p.stamina > 30 ? '#7dff8a' : '#ff5d5d';
      roundRect(ctx, p.x - 20, p.y + PLAYER.radius + 6, 40 * (p.stamina / 100), 6, 3);
      ctx.fill();
    }
  }

  function drawBall(ball) {
    // Shadow stays on the grass; the ball rises with its height.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(ball.x, ball.y + BALL.radius * 0.7, BALL.radius * 0.95, BALL.radius * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    const by = ball.y - ball.z * 0.55;
    const r = BALL.radius + ball.z * 0.02;
    ctx.fillStyle = PALETTE.ball;
    ctx.beginPath();
    ctx.arc(ball.x, by, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Pentagon patches so the ball reads at speed.
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(ball.x, by, 3.5, 0, Math.PI * 2);
    ctx.fill();
    for (const a of [0.3, 2.4, 4.4]) {
      ctx.beginPath();
      ctx.arc(ball.x + Math.cos(a) * r * 0.62, by + Math.sin(a) * r * 0.62, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawConfetti(state) {
    for (const c of state.confetti) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.colour;
      ctx.fillRect(-4, -2.5, 8, 5);
      ctx.restore();
    }
  }

  function drawHUD(state, screen) {
    // Scoreboard panel.
    const w = 460;
    const x = FIELD.width / 2 - w / 2;
    ctx.fillStyle = PALETTE.panel;
    roundRect(ctx, x, 12, w, 62, 10);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 24px ${FONT}`;
    ctx.fillStyle = TEAMS[0].text;
    ctx.fillText('ORANGE', x + 78, 36);
    ctx.fillStyle = TEAMS[1].text;
    ctx.fillText('BLUE', x + w - 78, 36);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillText(`${state.score[0]}  –  ${state.score[1]}`, FIELD.width / 2, 36);
    ctx.font = `bold 17px ${FONT}`;
    ctx.fillStyle = PALETTE.accent;
    ctx.fillText(formatClock(state.clock), FIELD.width / 2, 62);
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('2:00 MATCH', x + 78, 62);
    ctx.fillText(state.phase === 'over' ? 'FULL TIME' : '1ST HALF', x + w - 78, 62);
    ctx.textBaseline = 'alphabetic';
    // Stamina bar for the controlled player, bottom left.
    if (screen === SCREEN_PLAY) {
      const me = state.players[state.controlled];
      ctx.fillStyle = PALETTE.panel;
      roundRect(ctx, 16, FIELD.height - 46, 190, 30, 8);
      ctx.fill();
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `bold 12px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('SPRINT', 26, FIELD.height - 26);
      ctx.fillStyle = me.stamina > 30 ? '#7dff8a' : '#ff5d5d';
      roundRect(ctx, 78, FIELD.height - 36, 116 * (me.stamina / 100), 10, 5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 1;
      roundRect(ctx, 78, FIELD.height - 36, 116, 10, 5);
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `12px ${FONT}`;
      ctx.fillText('SHIFT to sprint', FIELD.width - 16, FIELD.height - 26);
      ctx.textAlign = 'left';
    }
  }

  function drawBanner(state, time) {
    if (state.phase === 'celebrate' && state.messageTimer > 0) {
      const team = TEAMS[state.celebrateTeam];
      const pop = 1 + Math.max(0, state.messageTimer - 2.2) * 0.4;
      ctx.save();
      ctx.translate(FIELD.width / 2, 300);
      ctx.scale(pop, pop);
      ctx.font = `bold 84px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 10;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.strokeText('GOAL!', 0, 0);
      ctx.fillStyle = team.shirt;
      ctx.fillText('GOAL!', 0, 0);
      ctx.font = `bold 30px ${FONT}`;
      ctx.fillStyle = '#ffffff';
      ctx.strokeText(`${team.name} take the lead ${state.score[0]}–${state.score[1]}`, 0, 62);
      ctx.fillText(`${team.name} take the lead ${state.score[0]}–${state.score[1]}`, 0, 62);
      ctx.restore();
      ctx.textBaseline = 'alphabetic';
    }
  }

  function drawOverlay(lines, big) {
    ctx.fillStyle = 'rgba(6, 16, 10, 0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${big}px ${FONT}`;
    ctx.fillText(lines[0], FIELD.width / 2, 210);
    ctx.font = `22px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    lines.slice(1).forEach((line, i) => {
      ctx.fillText(line, FIELD.width / 2, 270 + i * 34);
    });
  }

  function drawTitle(state, best) {
    drawOverlay(
      [
        'POCKET PITCH SOCCER',
        'Five-a-side football — you are ORANGE, attacking the right goal.',
        'WASD / Arrows — move    SHIFT — sprint (drains stamina)',
        'SPACE — shoot at goal    X or CLICK — pass toward a teammate / the cursor',
        'P — pause    First to the most goals in 2:00 wins.',
        'Press SPACE or click to kick off',
      ],
      64,
    );
    if (best) {
      ctx.font = `bold 20px ${FONT}`;
      ctx.fillStyle = PALETTE.accent;
      ctx.fillText(`Best result so far: ${best}`, FIELD.width / 2, 520);
    }
  }

  function drawFullTime(state, best) {
    const homeWon = state.score[0] > state.score[1];
    const draw = state.score[0] === state.score[1];
    const lines = [
      draw ? "IT'S A DRAW!" : homeWon ? 'ORANGE WIN!' : 'BLUE WIN!',
      `Final score  ORANGE ${state.score[0]}  –  ${state.score[1]} BLUE`,
      `Shots: ORANGE ${state.shots[0]}  •  BLUE ${state.shots[1]}     Passes: ORANGE ${state.passes[0]}  •  BLUE ${state.passes[1]}`,
      'Press SPACE or click to play again',
    ];
    if (best) lines.push(`Best result so far: ${best}`);
    drawOverlay(lines, 58);
  }

  return {
    draw(state, screen, best, time) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = PALETTE.backdrop;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
      // Stands behind the pitch.
      ctx.fillStyle = PALETTE.stand;
      ctx.fillRect(0, 0, FIELD.width, PITCH.y - 12);
      ctx.fillRect(0, PITCH.y + PITCH.height + 12, FIELD.width, FIELD.height - PITCH.y - PITCH.height - 12);
      drawCrowd(state, time);
      drawPitch();
      drawGoals();
      // Players and ball, goalkeeper last so it reads on top near the line.
      const sorted = [...state.players].sort((a, b) => a.y - b.y);
      for (const p of sorted) drawPlayer(p, state, time);
      drawBall(state.ball);
      drawConfetti(state);
      drawHUD(state, screen);
      drawBanner(state, time);
      if (screen === SCREEN_TITLE) drawTitle(state, best);
      else if (screen === SCREEN_PAUSED) drawOverlay(['PAUSED', 'Press P or SPACE to carry on'], 58);
      else if (screen === SCREEN_OVER) drawFullTime(state, best);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    },
  };
}
