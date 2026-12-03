// Ridge Rush GP — input: keyboard plus mouse pedals and buttons.
// One job: keep the current driving intent, from keys or from the pointer.

export function makeInput() {
  const keys = new Set();
  const state = {
    throttleKey: false,
    brakeKey: false,
    leftKey: false,
    rightKey: false,
    handbrakeKey: false,
    pedalThrottle: false, // mouse held on the throttle pedal
    pedalBrake: false, // mouse held on the brake pedal
    pointerX: 0,
    pointerY: 0,
    pointerDown: false,
  };

  const KEYMAP = {
    ArrowUp: 'throttleKey', KeyW: 'throttleKey',
    ArrowDown: 'brakeKey', KeyS: 'brakeKey',
    ArrowLeft: 'leftKey', KeyA: 'leftKey',
    ArrowRight: 'rightKey', KeyD: 'rightKey',
    Space: 'handbrakeKey',
  };

  function onKey(e, down) {
    if (KEYMAP[e.code] !== undefined) {
      state[KEYMAP[e.code]] = down;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    }
    if (down) keys.add(e.code);
    else keys.delete(e.code);
  }

  window.addEventListener('keydown', (e) => onKey(e, true));
  window.addEventListener('keyup', (e) => onKey(e, false));
  window.addEventListener('blur', () => {
    for (const k of Object.keys(state)) if (k.endsWith('Key')) state[k] = false;
    state.pedalThrottle = false;
    state.pedalBrake = false;
  });

  return {
    state,
    pressed(code) {
      return keys.has(code);
    },
    consume(code) {
      const had = keys.has(code);
      keys.delete(code);
      return had;
    },
    // Combined driving intent for one step: -1..1 steer, 0..1 throttle/brake.
    drive() {
      const steer = (state.rightKey ? 1 : 0) - (state.leftKey ? 1 : 0);
      return {
        throttle: state.throttleKey || state.pedalThrottle ? 1 : 0,
        brake: state.brakeKey || state.pedalBrake ? 1 : 0,
        steer,
        handbrake: state.handbrakeKey,
      };
    },
    anyDriveKey() {
      return state.throttleKey || state.brakeKey || state.leftKey || state.rightKey;
    },
  };
}
