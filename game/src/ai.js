// The brains: every player nobody controls. Teammates make support runs, opponents press
// and mark, and the goalkeeper tracks the ball and dives at fast shots. The same file also
// holds the autopilot that steers the controlled player on the title screen and in the
// screenshot scenes, so those frames are the real game playing itself.
import { BALL, GOAL, PITCH, PLAYER } from './config.js';

const PITCH_CX = PITCH.x + PITCH.width / 2;
const PITCH_CY = PITCH.y + PITCH.height / 2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Accelerate `p` toward a target point, up to `speed`, and spend stamina on sprints. */
function steer(p, tx, ty, speed, dt, sprint) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const len = Math.hypot(dx, dy);
  if (len < 6) return;
  const useSprint = sprint && p.stamina > 1;
  const cap = useSprint ? PLAYER.sprintSpeed : speed;
  p.vx += (dx / len) * PLAYER.accel * dt;
  p.vy += (dy / len) * PLAYER.accel * dt;
  const vLen = Math.hypot(p.vx, p.vy);
  if (vLen > cap) {
    p.vx = (p.vx / vLen) * cap;
    p.vy = (p.vy / vLen) * cap;
  }
  if (useSprint) p.stamina = Math.max(0, p.stamina - PLAYER.staminaDrain * dt);
  else p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt);
  p.sprinting = useSprint;
  if (dx !== 0) p.facing = dx >= 0 ? 1 : -1;
}

/** The goal the team attacks, and the goal it defends. */
function attackGoalX(team) {
  return team === 0 ? PITCH.x + PITCH.width : PITCH.x;
}
function ownGoalX(team) {
  return team === 0 ? PITCH.x : PITCH.x + PITCH.width;
}

/** The nearest opponent to a point, on the other team. */
function nearestOpponent(state, team, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const p of state.players) {
    if (p.team === team) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return { player: best, distance: bestD };
}

/** A teammate worth passing to: the most open one ahead of the ball. */
function bestPassTarget(state, team, fromX, fromY) {
  const dir = team === 0 ? 1 : -1;
  let best = null;
  let bestScore = -Infinity;
  for (const p of state.players) {
    if (p.team !== team) continue;
    if (p === state.ball.owner) continue;
    const forward = (p.x - fromX) * dir;
    const open = nearestOpponent(state, team, p.x, p.y).distance;
    const score = forward * 0.8 + open - dist(p.x, p.y, fromX, fromY) * 0.3;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}

/** What the player with the ball does: shoot close in, pass under pressure, dribble upfield. */
function withBall(state, p, dt, random) {
  const ball = state.ball;
  const gx = attackGoalX(p.team);
  const goalDist = dist(ball.x, ball.y, gx, PITCH_CY);
  const pressure = nearestOpponent(state, p.team, ball.x, ball.y).distance;
  // Shoot only from close range and not straight after the last shot: a team that shoots
  // every touch looks like a pinball machine, not a football team.
  if (goalDist < 300 && state.elapsed - state.lastShot[p.team] > 4 && p.kickCd <= 0) {
    p.kick = { kind: 'shoot' };
    return;
  }
  if (pressure < 70 && state.elapsed - state.ownerSince > 0.6 && p.kickCd <= 0) {
    const mate = bestPassTarget(state, p.team, ball.x, ball.y);
    if (mate) {
      p.kick = { kind: 'pass', x: mate.x, y: mate.y };
      return;
    }
  }
  // Dribble upfield, veering away from the nearest presser. Dribbling is slower than running
  // free, so a defender sprinting back can catch the carrier: that is what forces passes.
  const dir = p.team === 0 ? 1 : -1;
  const presser = nearestOpponent(state, p.team, ball.x, ball.y).player;
  let ty = PITCH_CY + (ball.y < PITCH_CY ? 90 : -90);
  if (presser) ty = ball.y + (ball.y < presser.y ? -70 : 70);
  steer(p, ball.x + dir * 260, clamp(ty, PITCH.y + 60, PITCH.y + PITCH.height - 60), PLAYER.walkSpeed, dt, false);
}

/** Goalkeeper: hold the line, track the ball across the mouth, dive at a fast ball. */
function goalkeeper(state, p, dt) {
  const ball = state.ball;
  const gx = ownGoalX(p.team);
  const inward = p.team === 0 ? 1 : -1;
  // A keeper who ends up with the ball distributes it at once: keepers do not dribble.
  if (ball.owner === p) {
    if (p.kickCd <= 0) {
      const mate = bestPassTarget(state, p.team, ball.x, ball.y);
      if (mate) p.kick = { kind: 'pass', x: mate.x, y: mate.y };
    }
    return;
  }
  // A carrier bearing down on the goal gets rushed: the keeper comes off the line to meet
  // them, which is what stops point-blank dribbles into the net.
  const carrier = ball.owner;
  if (carrier && carrier.team !== p.team && Math.abs(ball.x - gx) < 240 && Math.abs(ball.y - PITCH_CY) < 210) {
    steer(p, ball.x, ball.y, PLAYER.sprintSpeed, dt, true);
    return;
  }
  const ballComing = (p.team === 0 ? ball.vx < -260 : ball.vx > 260) && Math.abs(ball.x - gx) < 420;
  if (ballComing) {
    // Dive: race the ball to where it will cross the line.
    const t = Math.abs((gx - ball.x) / (ball.vx || 1));
    const interceptY = clamp(ball.y + ball.vy * t, PITCH.y + 40, PITCH.y + PITCH.height - 40);
    steer(p, gx + inward * 26, interceptY, PLAYER.sprintSpeed, dt, true);
  } else {
    const trackY = clamp(ball.y, PITCH_CY - GOAL.mouth / 2 - 30, PITCH_CY + GOAL.mouth / 2 + 30);
    steer(p, gx + inward * 34, trackY, PLAYER.walkSpeed, dt, false);
  }
}

/** Everyone who is not the controlled player, once a step. */
export function updateAI(state, dt, random) {
  const ball = state.ball;
  const owner = ball.owner;
  for (const p of state.players) {
    if (p.index === state.controlled && p.team === 0) continue; // steered by the player
    if (p.role === 'GK') {
      goalkeeper(state, p, dt);
      continue;
    }
    if (owner === p) {
      withBall(state, p, dt, random);
      continue;
    }
    if (owner && owner.team === p.team) {
      // Teammate has it: make a support run into space ahead of the ball.
      const dir = p.team === 0 ? 1 : -1;
      const lane = p.index % 2 === 0 ? -1 : 1;
      const tx = clamp(owner.x + dir * (150 + p.index * 55), PITCH.x + 60, PITCH.x + PITCH.width - 60);
      const ty = clamp(PITCH_CY + lane * 150 + (p.index - 2) * 24, PITCH.y + 60, PITCH.y + PITCH.height - 60);
      steer(p, tx, ty, PLAYER.walkSpeed, dt, false);
      continue;
    }
    if (owner && owner.team !== p.team) {
      // Opponent has it: the nearest outfielder presses, the rest mark and drop back.
      let nearest = null;
      let nearestD = Infinity;
      for (const q of state.players) {
        if (q.team !== p.team || q.role === 'GK') continue;
        const d = dist(q.x, q.y, ball.x, ball.y);
        if (d < nearestD) {
          nearestD = d;
          nearest = q;
        }
      }
      if (nearest === p) {
        steer(p, ball.x, ball.y, PLAYER.walkSpeed, dt, true);
      } else {
        // Mark the nearest opponent and sit between them and our goal.
        const mark = nearestOpponent(state, p.team, p.homeX, p.homeY).player;
        const gx = ownGoalX(p.team);
        const tx = mark ? (mark.x + gx) / 2 : p.homeX;
        const ty = mark ? (mark.y + PITCH_CY) / 2 : p.homeY;
        steer(p, tx, ty, PLAYER.walkSpeed, dt, false);
      }
      continue;
    }
    // Loose ball: the nearest outfielder on each team chases it; the rest hold shape.
    let nearest = null;
    let nearestD = Infinity;
    for (const q of state.players) {
      if (q.team !== p.team || q.role === 'GK') continue;
      const d = dist(q.x, q.y, ball.x, ball.y);
      if (d < nearestD) {
        nearestD = d;
        nearest = q;
      }
    }
    if (nearest === p) steer(p, ball.x, ball.y, PLAYER.walkSpeed, dt, true);
    else steer(p, p.homeX, p.homeY, PLAYER.walkSpeed, dt, false);
  }
}

/**
 * Steer the controlled player the way a decent player would: chase the ball, dribble upfield,
 * shoot when close, pass when pressed. Used on the title screen and in the screenshot scenes.
 */
export function autopilotInput(state) {
  const ball = state.ball;
  const me = state.players[state.controlled];
  const input = { moveX: 0, moveY: 0, sprint: false, shoot: false, pass: false, hasClick: false };
  const gx = attackGoalX(0);
  if (ball.owner === me) {
    const goalDist = dist(ball.x, ball.y, gx, PITCH_CY);
    const presser = nearestOpponent(state, 0, ball.x, ball.y);
    if (goalDist < 300 && state.elapsed - state.lastShot[0] > 4) {
      input.shoot = true;
      return input;
    }
    // Pressed hard: lay it off to a teammate instead of losing it.
    if (presser.distance < 75 && state.elapsed - state.ownerSince > 0.5) {
      const mate = bestPassTarget(state, 0, ball.x, ball.y);
      if (mate) {
        input.pass = true;
        input.clickX = mate.x;
        input.clickY = mate.y;
        input.hasClick = true;
        return input;
      }
    }
    // Dribble exactly the way the AI does: upfield, veering away from the presser.
    const presserPlayer = presser.player;
    let ty = PITCH_CY + (ball.y < PITCH_CY ? 90 : -90);
    if (presserPlayer) ty = ball.y + (ball.y < presserPlayer.y ? -70 : 70);
    const tx = ball.x + 260;
    const dx = tx - me.x;
    const dy = clamp(ty, PITCH.y + 60, PITCH.y + PITCH.height - 60) - me.y;
    const len = Math.hypot(dx, dy) || 1;
    input.moveX = dx / len;
    input.moveY = dy / len;
    input.sprint = false; // the autopilot dribbles; it sprints only when chasing
    return input;
  }
  // Chase the ball, cutting in front of where it is going.
  const lead = 0.25;
  const tx = ball.x + (ball.vx || 0) * lead;
  const ty = ball.y + (ball.vy || 0) * lead;
  const dx = tx - me.x;
  const dy = ty - me.y;
  const len = Math.hypot(dx, dy) || 1;
  input.moveX = dx / len;
  input.moveY = dy / len;
  input.sprint = len > 140;
  return input;
}
