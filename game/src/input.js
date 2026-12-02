// Input for Apex Ember GP — keyboard plus mouse clicks on the canvas.
// Arrows or WASD steer and throttle, Space slides the car, R restarts,
// P pauses, M mutes. Menus read the pointer; the race reads the keys.

export class Input {
  constructor(canvas) {
    this.up = false;
    this.down = false;
    this.left = false;
    this.right = false;
    this.drift = false;
    this.mouseX = 0;
    this.mouseY = 0;
    this.clicked = false;
    this.clickX = 0;
    this.clickY = 0;
    this.pressedKeys = new Set();
    this.canvas = canvas;
    this.onKey = null;

    window.addEventListener('keydown', (event) => {
      const gameKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '];
      if (gameKeys.includes(event.key)) event.preventDefault();
      this.pressedKeys.add(event.key.toLowerCase());
      this.refreshHeldKeys();
      if (this.onKey) this.onKey(event.key.toLowerCase());
    });
    window.addEventListener('keyup', (event) => {
      this.pressedKeys.delete(event.key.toLowerCase());
      this.refreshHeldKeys();
    });
    canvas.addEventListener('mousemove', (event) => {
      const box = canvas.getBoundingClientRect();
      this.mouseX = ((event.clientX - box.left) / box.width) * canvas.width;
      this.mouseY = ((event.clientY - box.top) / box.height) * canvas.height;
    });
    canvas.addEventListener('click', (event) => {
      const box = canvas.getBoundingClientRect();
      this.clickX = ((event.clientX - box.left) / box.width) * canvas.width;
      this.clickY = ((event.clientY - box.top) / box.height) * canvas.height;
      this.clicked = true;
    });
  }

  refreshHeldKeys() {
    const held = this.pressedKeys;
    this.up = held.has('arrowup') || held.has('w');
    this.down = held.has('arrowdown') || held.has('s');
    this.left = held.has('arrowleft') || held.has('a');
    this.right = held.has('arrowright') || held.has('d');
    this.drift = held.has(' ');
  }

  // The snapshot physics steps from: plain booleans, no key names leaking out.
  pad() {
    return {
      up: this.up,
      down: this.down,
      left: this.left,
      right: this.right,
      drift: this.drift,
    };
  }

  // Menus take one click at a time; reading it clears it.
  consumeClick() {
    if (!this.clicked) return null;
    this.clicked = false;
    return { x: this.clickX, y: this.clickY };
  }
}
