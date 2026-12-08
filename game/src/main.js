// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between four screens: title, play, paused and full time.
//
// ?seed=N fixes the match. ?shot=start|play|end (with &seed=N) stages that scene instead of
// running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_GOAL, EVENT_KICK, EVENT_OVER, EVENT_SAVE } from './world.js';
import { autopilotInput } from './ai.js';
import { ACTION_CONFIRM, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return window.localStorage.getItem(BEST_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, value);
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, performance.now() / 1000);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let pendingShoot = false;
  let pendingPass = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    audio.unlock();
    world.reset();
    accumulator = 0;
    pendingShoot = false;
    pendingPass = false;
    input.takeClick(); // the click that started the game is not a pass
    screen = SCREEN_PLAY;
    audio.whistle(1);
    announce('Kick off! You are Orange, attacking the right goal.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    const s = world.state.score;
    const result =
      s[0] > s[1] ? `Orange ${s[0]}–${s[1]} Blue` : s[1] > s[0] ? `Blue ${s[1]}–${s[0]} Orange` : `Draw ${s[0]}–${s[1]}`;
    if (s[0] > s[1]) saveBest(result);
    best = readBest();
    audio.whistle(3);
    announce(`Full time. Orange ${s[0]}, Blue ${s[1]}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    pendingShoot = pendingShoot || Boolean(actions & ACTION_SHOOT);
    pendingPass = pendingPass || Boolean(actions & ACTION_PASS);
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, autopilotInput(world.state), true);
      return;
    }
    const dir = input.direction();
    const click = input.takeClick();
    const shoot = pendingShoot;
    const pass = pendingPass;
    pendingShoot = false;
    pendingPass = false;
    const events = world.step(
      STEP,
      {
        moveX: dir.x,
        moveY: dir.y,
        sprint: input.sprinting(),
        shoot,
        pass: pass || click !== null,
        clickX: click ? click.x : 0,
        clickY: click ? click.y : 0,
        hasClick: click !== null,
      },
      false,
    );
    if (events & EVENT_GOAL) {
      audio.goal();
      announce(world.state.message);
    } else if (events & EVENT_SAVE) {
      audio.save();
      announce('What a save!');
    } else if (events & EVENT_KICK) {
      audio.kick(0.5);
    }
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, now / 1000);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Pocket Pitch Soccer. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
