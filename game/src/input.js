// Keyboard and mouse input for Apex Ember GP.
// Arrow keys / WASD drive, Space drifts, R restarts, P pauses, M mutes.
// The game also reads mouse clicks for the menu buttons.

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
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      this.pressedKeys.add(e.key.toLowerCase());
      this.updateFromKeys();
      if (this.onKey) this.onKey(e.key.toLowerCase());
    });
    window.addEventListener('keyup', (e) => {
      this.pressedKeys.delete(e.key.toLowerCase());
      this.updateFromKeys();
    });
    canvas.addEventListener('mousemove', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouseX = ((e.clientX - rect.left) / rect.width) * canvas.width;
      this.mouseY = ((e.clientY - rect.top) / rect.height) * canvas.height;
    });
    canvas.addEventListener('click', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.clickX = ((e.clientX - rect.left) / rect.width) * canvas.width;
      this.clickY = ((e.clientY - rect.top) / rect.height) * canvas.height;
      this.clicked = true;
    });
  }

  updateFromKeys() {
    const k = this.pressedKeys;
    this.up = k.has('arrowup') || k.has('w');
    this.down = k.has('arrowdown') || k.has('s');
    this.left = k.has('arrowleft') || k.has('a');
    this.right = k.has('arrowright') || k.has('d');
    this.drift = k.has(' ');
  }

  pad() {
    return {
      up: this.up,
      down: this.down,
      left: this.left,
      right: this.right,
      drift: this.drift,
    };
  }

  consumeClick() {
    if (!this.clicked) return null;
    this.clicked = false;
    return { x: this.clickX, y: this.clickY };
  }
}
