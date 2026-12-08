// Every tuning number and colour in one place. The pitch is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A match lasts two minutes of playing time. */
export const MATCH_SECONDS = 120;

/** The pitch rectangle, inside the stands and the HUD strip. */
export const PITCH = { x: 60, y: 110, width: 1160, height: 540 };
export const GOAL = { depth: 26, mouth: 170 };

export const BALL = {
  radius: 11,
  friction: 0.55, // per-second velocity damping while rolling
  maxSpeed: 980,
  dribbleDistance: 24,
  controlRadius: 26,
  shootPower: 760,
  passPower: 520,
  shotLift: 260,
};

export const PLAYER = {
  radius: 17,
  walkSpeed: 250,
  sprintSpeed: 375,
  accel: 2600,
  staminaMax: 100,
  staminaDrain: 34, // per second while sprinting
  staminaRegen: 13, // per second while not sprinting
  kickCooldown: 0.35,
};

export const TEAMS = [
  {
    name: 'ORANGE',
    short: 'ORA',
    shirt: '#ff7a1a',
    shirtDark: '#c85a08',
    shorts: '#1c2733',
    socks: '#ff7a1a',
    attack: 1, // attacks the right-hand goal
    text: '#ffd9b0',
  },
  {
    name: 'BLUE',
    short: 'BLU',
    shirt: '#2f7fe0',
    shirtDark: '#1d5cb0',
    shorts: '#f2f5f8',
    socks: '#2f7fe0',
    attack: -1, // attacks the left-hand goal
    text: '#cfe4ff',
  },
];

/** Formation spots, as fractions of the pitch, for each team's five players. */
export const FORMATION = [
  { role: 'GK', x: 0.04, y: 0.5 },
  { role: 'DF', x: 0.24, y: 0.28 },
  { role: 'DF', x: 0.24, y: 0.72 },
  { role: 'MF', x: 0.5, y: 0.5 },
  { role: 'FW', x: 0.74, y: 0.5 },
];

export const PALETTE = {
  backdrop: '#0d1f14',
  stand: '#12291b',
  standSeat: '#1d3a28',
  grassA: '#3da33f',
  grassB: '#359138',
  line: 'rgba(255,255,255,0.92)',
  goalNet: 'rgba(255,255,255,0.85)',
  panel: 'rgba(10, 18, 12, 0.82)',
  text: '#f4f7f2',
  muted: '#b9c8bc',
  accent: '#ffd23f',
  ball: '#f8faf7',
  confetti: ['#ffd23f', '#ff5d8f', '#4fc3f7', '#7dff8a', '#ff7a1a', '#ffffff'],
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result (biggest winning margin) is kept between visits (this browser only). */
export const BEST_KEY = 'pocket-pitch-soccer.best';
