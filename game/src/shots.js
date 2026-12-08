// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules forward
// from a fresh world for a fixed number of steps, steered by the autopilot (the same one that
// plays the title screen), so the frame is what a real match looks like and the same seed
// always gives the same frame.
import { STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { autopilotInput } from './ai.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 4;
const PLAY_SECONDS = 38;
const END_LIMIT_SECONDS = 600;

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and return the
 * screen to draw over it and the best result to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, autopilotInput(world.state), true);
    }
    return { screen: SCREEN_TITLE, best: '' };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  for (let index = 0; index < limit / STEP; index += 1) {
    if (world.step(STEP, autopilotInput(world.state), false) & EVENT_OVER) break;
    // Stop the play scene mid-action, not during a goal celebration.
    if (name === 'play' && index > PLAY_SECONDS / STEP - 30 && world.state.phase !== 'play') break;
  }
  if (name === 'end') {
    // Make sure the whistle has gone: run to the end of the match if the loop stopped early.
    let guard = 0;
    while (world.state.phase !== 'over' && guard < 60 / STEP) {
      world.step(STEP, autopilotInput(world.state), false);
      guard += 1;
    }
    return { screen: SCREEN_OVER, best: '' };
  }
  return { screen: SCREEN_PLAY, best: '' };
}
