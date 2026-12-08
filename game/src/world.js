// The match itself: players, ball, goals, clock, stamina and celebrations. No drawing here;
// render.js paints whatever this state holds, and ai.js steers the players nobody controls.
import { BALL, FORMATION, GOAL, MATCH_SECONDS, PITCH, PLAYER, STEP, TEAMS } from './config.js';
import { updateAI } from './ai.js';

export const EVENT_NONE = 0;
export const EVENT_GOAL = 1;
export const EVENT_OVER = 2;
export const EVENT_KICK = 4;
export const EVENT_SAVE = 8;
export const EVENT_BOUNCE = 16;

const CELEBRATE_SECONDS = 2.6;
const PITCH_CX = PITCH.x + PITCH.width / 2;
const PITCH_CY = PITCH.y + PITCH.height / 2;
const GOAL_TOP = PITCH_CY - GOAL.mouth / 2;
const GOAL_BOTTOM = PITCH_CY + GOAL.mouth / 2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Where a team's formation spot lands on the pitch (attacking `dir`: 1 right, -1 left). */
function formationSpot(team, index, flip) {
  const spot = FORMATION[index];
  const fx = flip ? 1 - spot.x : spot.x;
  return {
    x: PITCH.x + PITCH.width * (team.attack === 1 ? fx : 1 - fx),
    y: PITCH.y + PITCH.height * spot.y,
  };
}

export function createWorld(random) {
  const state = {
    players: [],
    ball: { x: PITCH_CX, y: PITCH_CY, z: 0, vx: 0, vy: 0, vz: 0, owner: null },
    score: [0, 0],
    clock: MATCH_SECONDS,
    phase: 'play', // 'play' | 'celebrate' | 'over'
    celebrateTimer: 0,
    celebrateTeam: 0,
    lastScorer: null,
    message: '',
    messageTimer: 0,
    kickoffTeam: 0,
    controlled: 4,
    confetti: [],
    crowdExcite: 0,
    shots: [0, 0],
    passes: [0, 0],
    elapsed: 0,
    lastShot: [-100, -100],
    ownerSince: 0,
  };
  let lastOwner = null;

  function makePlayer(team, index) {
    const spot = formationSpot(team, index, false);
    return {
      team,
      index,
      role: FORMATION[index].role,
      num: index + 1,
      x: spot.x,
      y: spot.y,
      homeX: spot.x,
      homeY: spot.y,
      vx: 0,
      vy: 0,
      facing: team.attack,
      stamina: PLAYER.staminaMax,
      kickCd: 0,
      tackle: 0,
      kick: null,
      sprinting: false,
    };
  }

  function placeKickoff(kickingTeam) {
    for (const p of state.players) {
      const spot = formationSpot(TEAMS[p.team], p.index, false);
      p.x = spot.x;
      p.y = spot.y;
      p.homeX = spot.x;
      p.homeY = spot.y;
      p.vx = 0;
      p.vy = 0;
      p.stamina = PLAYER.staminaMax;
      p.kickCd = 0;
      p.tackle = 0;
      p.kick = null;
    }
    // The kicking team's forward stands on the ball; the other forward waits just behind.
    const fw = state.players[kickingTeam * 5 + 4];
    fw.x = PITCH_CX - TEAMS[kickingTeam].attack * 26;
    fw.y = PITCH_CY;
    // Real football: the other team stays outside the centre circle until the kick.
    for (const p of state.players) {
      if (p.team === kickingTeam) continue;
      const d = dist(p.x, p.y, PITCH_CX, PITCH_CY);
      if (d < 110) {
        const push = (110 - d) || 1;
        const nx = (p.x - PITCH_CX) / (d || 1);
        const ny = (p.y - PITCH_CY) / (d || 1);
        p.x = PITCH_CX + (d === 0 ? -push : nx * 110);
        p.y = PITCH_CY + (d === 0 ? 0 : ny * 110);
      }
    }
    const ball = state.ball;
    ball.x = PITCH_CX;
    ball.y = PITCH_CY;
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.owner = fw;
    state.kickoffTeam = kickingTeam;
    state.controlled = kickingTeam === 0 ? 4 : 0;
  }

  function spawnConfetti(team) {
    const colour = TEAMS[team].shirt;
    for (let i = 0; i < 160; i += 1) {
      state.confetti.push({
        x: PITCH_CX + (random() - 0.5) * 700,
        y: PITCH.y + random() * 120,
        vx: (random() - 0.5) * 160,
        vy: 60 + random() * 180,
        rot: random() * Math.PI * 2,
        vr: (random() - 0.5) * 10,
        colour: random() < 0.5 ? colour : ['#ffd23f', '#ffffff', '#ff5d8f'][Math.floor(random() * 3)],
        life: 2.2 + random() * 0.8,
      });
    }
  }

  function goalScored(team) {
    state.score[team] += 1;
    state.phase = 'celebrate';
    state.celebrateTimer = CELEBRATE_SECONDS;
    state.celebrateTeam = team;
    state.lastScorer = state.ball.owner;
    state.message = `GOAL! ${TEAMS[team].name} score!`;
    state.messageTimer = CELEBRATE_SECONDS;
    state.crowdExcite = 1;
    state.ball.vx = 0;
    state.ball.vy = 0;
    state.ball.vz = 0;
    spawnConfetti(team);
  }

  function endMatch() {
    state.phase = 'over';
    state.message =
      state.score[0] === state.score[1]
        ? 'FULL TIME — IT\'S A DRAW!'
        : `FULL TIME — ${TEAMS[state.score[0] > state.score[1] ? 0 : 1].name} WIN!`;
    state.messageTimer = 999;
    state.crowdExcite = 0.6;
  }

  /** Put the ball back in play after a goal, the conceding team kicking off. */
  function kickoffAfterGoal() {
    placeKickoff(1 - state.celebrateTeam);
    state.phase = 'play';
    state.message = '';
  }

  /** The controlled player is the home player nearest the ball (with a little hysteresis). */
  function pickControlled() {
    const ball = state.ball;
    let best = state.controlled;
    let bestD = dist(state.players[best].x, state.players[best].y, ball.x, ball.y);
    for (let i = 0; i < 5; i += 1) {
      const p = state.players[i];
      if (p.role === 'GK') continue;
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d < bestD - 24) {
        bestD = d;
        best = i;
      }
    }
    state.controlled = best;
  }

  function kickBall(player, vx, vy, vz) {
    const ball = state.ball;
    ball.owner = null;
    ball.vx = clamp(vx, -BALL.maxSpeed, BALL.maxSpeed);
    ball.vy = clamp(vy, -BALL.maxSpeed, BALL.maxSpeed);
    ball.vz = vz || 0;
    player.kickCd = PLAYER.kickCooldown;
    return EVENT_KICK;
  }

  /** Shoot straight at the goal the player's team attacks, with power and lift. */
  function shoot(player) {
    const dir = TEAMS[player.team].attack;
    const gx = dir === 1 ? PITCH.x + PITCH.width : PITCH.x;
    // Aim at the far corner, away from where the ball is, so the keeper has to move.
    const gy = PITCH_CY + (state.ball.y < PITCH_CY ? 62 : -62) + (random() - 0.5) * 24;
    const dx = gx - state.ball.x;
    const dy = gy - state.ball.y;
    const len = Math.hypot(dx, dy) || 1;
    state.shots[player.team] += 1;
    state.lastShot[player.team] = state.elapsed;
    return kickBall(player, (dx / len) * BALL.shootPower, (dy / len) * BALL.shootPower, BALL.shotLift);
  }

  /** Pass toward a point (a teammate, or where the mouse clicked). */
  function passTo(player, tx, ty) {
    const dx = tx - state.ball.x;
    const dy = ty - state.ball.y;
    const len = Math.hypot(dx, dy) || 1;
    const power = clamp(len * 1.6, 260, BALL.passPower);
    state.passes[player.team] += 1;
    return kickBall(player, (dx / len) * power, (dy / len) * power, 0);
  }

  function reset() {
    state.players = [];
    for (let t = 0; t < 2; t += 1) {
      for (let i = 0; i < 5; i += 1) state.players.push(makePlayer(t, i));
    }
    state.score = [0, 0];
    state.clock = MATCH_SECONDS;
    state.phase = 'play';
    state.celebrateTimer = 0;
    state.message = '';
    state.messageTimer = 0;
    state.confetti = [];
    state.crowdExcite = 0;
    state.shots = [0, 0];
    state.passes = [0, 0];
    state.elapsed = 0;
    state.lastShot = [-100, -100];
    state.ownerSince = 0;
    lastOwner = null;
    placeKickoff(0);
  }

  reset();

  return {
    state,
    reset,

    /**
     * Advance the match one fixed step. `input` steers the controlled player:
     * { moveX, moveY, sprint, shoot, pass, clickX, clickY, hasClick }.
     * In attract mode the caller passes an autopilot input instead. Returns event flags.
     */
    step(dt, input, attract) {
      let events = EVENT_NONE;
      const ball = state.ball;

      // Confetti and crowd always animate, whatever the phase.
      for (let i = state.confetti.length - 1; i >= 0; i -= 1) {
        const c = state.confetti[i];
        c.life -= dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.rot += c.vr * dt;
        if (c.life <= 0 || c.y > PITCH.y + PITCH.height + 30) state.confetti.splice(i, 1);
      }
      state.crowdExcite = Math.max(0, state.crowdExcite - dt * 0.25);
      if (state.messageTimer > 0) state.messageTimer -= dt;

      if (state.phase === 'over') return events;
      if (state.phase === 'celebrate') {
        state.celebrateTimer -= dt;
        // The scorer runs to the corner in celebration; everyone else jogs back.
        for (const p of state.players) {
          const tx = p === state.lastScorer ? PITCH.x + PITCH.width - 80 : p.homeX;
          const ty = p === state.lastScorer ? PITCH.y + 60 : p.homeY;
          p.vx += clamp(tx - p.x, -1, 1) * 500 * dt;
          p.vy += clamp(ty - p.y, -1, 1) * 500 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vx *= 0.9;
          p.vy *= 0.9;
        }
        if (state.celebrateTimer <= 0) kickoffAfterGoal();
        return events;
      }

      // Playing: the clock runs (frozen on the title screen's attract mode).
      state.elapsed += dt;
      if (!attract) {
        state.clock -= dt;
        if (state.clock <= 0) {
          state.clock = 0;
          endMatch();
          return EVENT_OVER;
        }
      }

      pickControlled();
      const me = state.players[state.controlled];

      // --- Controlled player movement (keyboard / mouse target handled by ai for others).
      // Dribbling is slower than running free, so a sprinting defender can catch the carrier.
      let speed = input.sprint && me.stamina > 1 ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
      if (state.ball.owner === me) speed = Math.min(speed, 300);
      me.sprinting = Boolean(input.sprint) && me.stamina > 1 && (input.moveX !== 0 || input.moveY !== 0);
      if (me.sprinting) me.stamina = Math.max(0, me.stamina - PLAYER.staminaDrain * dt);
      else me.stamina = Math.min(PLAYER.staminaMax, me.stamina + PLAYER.staminaRegen * dt);
      const mx = input.moveX || 0;
      const my = input.moveY || 0;
      const mLen = Math.hypot(mx, my) || 1;
      me.vx += (mx / mLen) * PLAYER.accel * dt * (mx !== 0 || my !== 0 ? 1 : 0);
      me.vy += (my / mLen) * PLAYER.accel * dt * (mx !== 0 || my !== 0 ? 1 : 0);
      const vLen = Math.hypot(me.vx, me.vy);
      const cap = speed;
      if (vLen > cap) {
        me.vx = (me.vx / vLen) * cap;
        me.vy = (me.vy / vLen) * cap;
      }
      if (mx !== 0 || my !== 0) me.facing = mx >= 0 ? 1 : -1;

      // --- Everyone else is AI: support runs, marking, chasing, goalkeeping.
      updateAI(state, dt, random);

      // --- AI kicks the ball when its owner decides to.
      for (const p of state.players) {
        if (p.kick) {
          const k = p.kick;
          p.kick = null;
          if (ball.owner === p) {
            events |= k.kind === 'shoot' ? shoot(p) : passTo(p, k.x, k.y);
          }
        }
      }

      // --- The controlled player's kick (Space = shoot, X / click = pass toward the point).
      if (ball.owner === me && me.kickCd <= 0) {
        if (input.shoot) events |= shoot(me);
        else if (input.pass) {
          // Pass to the teammate best placed ahead, or toward the clicked point.
          let tx = input.hasClick ? input.clickX : null;
          let ty = input.hasClick ? input.clickY : null;
          if (tx === null) {
            let bestMate = null;
            let bestScore = -Infinity;
            for (let i = 0; i < 5; i += 1) {
              const mate = state.players[i];
              if (mate === me) continue;
              const forward = (mate.x - me.x) * TEAMS[0].attack;
              const s = forward - dist(mate.x, mate.y, me.x, me.y) * 0.4;
              if (s > bestScore) {
                bestScore = s;
                bestMate = mate;
              }
            }
            tx = bestMate.x;
            ty = bestMate.y;
          }
          events |= passTo(me, tx, ty);
        }
      }

      // --- Move every player, keep them on the pitch.
      for (const p of state.players) {
        p.x = clamp(p.x + p.vx * dt, PITCH.x + PLAYER.radius, PITCH.x + PITCH.width - PLAYER.radius);
        p.y = clamp(p.y + p.vy * dt, PITCH.y + PLAYER.radius, PITCH.y + PITCH.height - PLAYER.radius);
        p.kickCd = Math.max(0, p.kickCd - dt);
        // Friction on the run: players stop quickly when nobody steers them.
        p.vx *= Math.pow(0.0015, dt);
        p.vy *= Math.pow(0.0015, dt);
      }

      // --- The ball: dribble, roll, lift, bounce, goals.
      if (ball.owner) {
        const o = ball.owner;
        const fx = o.vx !== 0 || o.vy !== 0 ? o.vx / (Math.hypot(o.vx, o.vy) || 1) : o.facing;
        const fy = o.vx !== 0 || o.vy !== 0 ? o.vy / (Math.hypot(o.vx, o.vy) || 1) : 0;
        ball.x = o.x + fx * BALL.dribbleDistance;
        ball.y = o.y + fy * BALL.dribbleDistance;
        ball.z = Math.max(0, ball.z - 300 * dt);
        ball.vx = 0;
        ball.vy = 0;
        // A nearby opponent can tackle the ball off the dribble. The goalkeeper smothers
        // the ball much faster than an outfielder, so nobody walks it past them.
        for (const p of state.players) {
          if (p.team === o.team || p.kickCd > 0) continue;
          if (dist(p.x, p.y, ball.x, ball.y) < PLAYER.radius + BALL.radius + 8) {
            p.tackle += dt;
            const smother = p.role === 'GK' ? 0.15 : 0.8;
            if (p.tackle > smother) {
              p.tackle = 0;
              p.kickCd = PLAYER.kickCooldown;
              ball.owner = p;
              events |= EVENT_KICK;
            }
          } else {
            p.tackle = 0;
          }
        }
      } else {
        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;
        ball.z += ball.vz * dt;
        if (ball.z > 0) ball.vz -= 900 * dt;
        if (ball.z <= 0) {
          ball.z = 0;
          if (Math.abs(ball.vz) > 90) {
            ball.vz = -ball.vz * 0.45;
            events |= EVENT_BOUNCE;
          } else ball.vz = 0;
        }
        const damp = Math.pow(1 - BALL.friction, dt);
        ball.vx *= damp;
        ball.vy *= damp;
        if (Math.hypot(ball.vx, ball.vy) < 8) {
          ball.vx = 0;
          ball.vy = 0;
        }
        // A loose ball is picked up by the first player close enough.
        for (const p of state.players) {
          if (p.kickCd > 0) continue;
          if (ball.z < 26 && dist(p.x, p.y, ball.x, ball.y) < BALL.controlRadius) {
            ball.owner = p;
            ball.vx = 0;
            ball.vy = 0;
            ball.vz = 0;
            break;
          }
        }
      }

      // Note when the ball changes feet: the new owner gets a moment before passing on,
      // and every tackler's timer resets, so a receiver is not stripped by a tackle
      // that was already half-built against the previous carrier.
      if (ball.owner !== lastOwner) {
        lastOwner = ball.owner;
        state.ownerSince = state.elapsed;
        for (const p of state.players) p.tackle = 0;
      }

      // --- Walls, posts and goals.
      if (ball.y < PITCH.y + BALL.radius) {
        ball.y = PITCH.y + BALL.radius;
        ball.vy = Math.abs(ball.vy) * 0.6;
      } else if (ball.y > PITCH.y + PITCH.height - BALL.radius) {
        ball.y = PITCH.y + PITCH.height - BALL.radius;
        ball.vy = -Math.abs(ball.vy) * 0.6;
      }
      const inMouth = ball.y > GOAL_TOP && ball.y < GOAL_BOTTOM;
      if (!inMouth) {
        if (ball.x < PITCH.x + BALL.radius) {
          ball.x = PITCH.x + BALL.radius;
          ball.vx = Math.abs(ball.vx) * 0.6;
          if (ball.owner) ball.owner = null;
        } else if (ball.x > PITCH.x + PITCH.width - BALL.radius) {
          ball.x = PITCH.x + PITCH.width - BALL.radius;
          ball.vx = -Math.abs(ball.vx) * 0.6;
          if (ball.owner) ball.owner = null;
        }
      } else {
        // Inside the goal mouth the ball flies into the net: goal, then it stops.
        if (ball.x < PITCH.x - 4) {
          ball.x = PITCH.x - 4;
          goalScored(1); // Blue attacked the left goal.
          return events | EVENT_GOAL;
        }
        if (ball.x > PITCH.x + PITCH.width + 4) {
          ball.x = PITCH.x + PITCH.width + 4;
          goalScored(0); // Orange attacked the right goal.
          return events | EVENT_GOAL;
        }
      }
      // Goalkeeper save: a fast ball touched by the keeper is parried away.
      if (!ball.owner && Math.hypot(ball.vx, ball.vy) > 420) {
        for (const p of state.players) {
          if (p.role !== 'GK') continue;
          if (dist(p.x, p.y, ball.x, ball.y) < PLAYER.radius + BALL.radius + 2) {
            const dir = TEAMS[p.team].attack;
            // Parry it well clear of the goal, so the rebound is not a tap-in.
            ball.vx = dir * (380 + random() * 200);
            ball.vy = (random() - 0.5) * 700;
            ball.vz = 120 + random() * 120;
            ball.owner = null;
            p.kickCd = 0.8;
            state.crowdExcite = Math.max(state.crowdExcite, 0.5);
            events |= EVENT_SAVE;
            break;
          }
        }
      }
      return events;
    },
  };
}
