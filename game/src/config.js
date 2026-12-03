// Ridge Rush GP — configuration: track shape, cars, tuning.
// One job: every number the rest of the game reads, in one place.

export const WORLD = { width: 2600, height: 1700 };

// The circuit, as control points for a closed Catmull-Rom spline.
// Clockwise: long start straight, sweeper, hairpin, S-curves, carousel.
export const TRACK_POINTS = [
  [420, 1230],
  [900, 1270],
  [1380, 1190],
  [1780, 1010],
  [2080, 760],
  [2190, 470],
  [2010, 260],
  [1620, 200],
  [1230, 290],
  [920, 180],
  [610, 230],
  [360, 460],
  [290, 800],
  [330, 1060],
];

export const TRACK = {
  halfWidth: 58, // asphalt half-width in world px
  sampleStep: 7, // px between centreline samples
  curbWidth: 10,
  startHeading: 0, // filled in by track.js from the spline tangent
};

export const RACE = {
  lapChoices: [1, 3, 5],
  defaultLaps: 3,
  countdownMs: 3000,
  maxRaceMs: 10 * 60 * 1000,
  afterFinishMs: 6000, // results appear this long after the player finishes
};

// Car physics, tuned per car so each one plays differently.
export const CAR_TUNING = {
  // Player: balanced all-rounder.
  comet: { accel: 620, brake: 900, reverseAccel: 300, topSpeed: 430, grip: 6.2, steer: 2.9, color: '#e63b2e', dark: '#8f1d14', name: 'Comet', number: 7 },
  // AI: high top speed, lazy off the line.
  falcon: { accel: 540, brake: 880, reverseAccel: 280, topSpeed: 452, grip: 5.6, steer: 2.7, color: '#2e7de6', dark: '#17457f', name: 'Falcon', number: 12 },
  // AI: quick off the line, lower top speed, nervous in corners.
  wasp: { accel: 700, brake: 920, reverseAccel: 320, topSpeed: 408, grip: 5.9, steer: 3.1, color: '#f2b705', dark: '#8a6a00', name: 'Wasp', number: 23 },
  // AI: glued to the road, middling speed.
  vortex: { accel: 600, brake: 900, reverseAccel: 300, topSpeed: 425, grip: 7.0, steer: 2.8, color: '#8b46e6', dark: '#4d2387', name: 'Vortex', number: 44 },
};

export const CAR_SIZE = { length: 46, width: 24 };

// How far off the centreline a car may go before it is "off track".
export const OFFTRACK_MARGIN = 6;

// Scoring: points by finishing position, best times kept in localStorage.
export const POINTS = [25, 18, 15, 12];

export const STORAGE_KEYS = {
  bestTime: 'ridgeRush.bestTimeMs',
  bestLap: 'ridgeRush.bestLapMs',
  wins: 'ridgeRush.wins',
  laps: 'ridgeRush.laps',
  muted: 'ridgeRush.muted',
};
