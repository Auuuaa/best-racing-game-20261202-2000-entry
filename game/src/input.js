// Input for Apex Ember GP — keyboard plus pointer clicks on the canvas.
// Arrows or WASD drive and steer, Space slides the car, R restarts,
// P pauses, M mutes. Menus listen to the pointer; the race listens to keys.

export class Input { // keys + pointer
  constructor(canvas) { // wire up listeners
    this.up = false; this.down = false; this.left = false; this.right = false; this.drift = false;
    this.mouseX = 0; this.mouseY = 0;
    this.clicked = false; this.clickX = 0; this.clickY = 0;
    this.pressedKeys = new Set(); this.canvas = canvas; this.onKey = null;

    const toCanvas = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * canvas.width,
        y: ((e.clientY - rect.top) / rect.height) * canvas.height,
      };
    };

    window.addEventListener('keydown', (e) => {
      const stopScroll = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '];
      if (stopScroll.includes(e.key)) e.preventDefault();
      this.pressedKeys.add(e.key.toLowerCase());
      this.updateHeld();
      if (this.onKey) this.onKey(e.key.toLowerCase());
    });
    window.addEventListener('keyup', (e) => {
      this.pressedKeys.delete(e.key.toLowerCase());
      this.updateHeld();
    });
    canvas.addEventListener('mousemove', (e) => {
      const at = toCanvas(e);
      this.mouseX = at.x; this.mouseY = at.y;
    });
    canvas.addEventListener('click', (e) => {
      const at = toCanvas(e);
      this.clickX = at.x; this.clickY = at.y; this.clicked = true;
    });
  }

  updateHeld() {
    const down = this.pressedKeys;
    this.up = down.has('arrowup') || down.has('w');
    this.down = down.has('arrowdown') || down.has('s');
    this.left = down.has('arrowleft') || down.has('a');
    this.right = down.has('arrowright') || down.has('d');
    this.drift = down.has(' ');
  }

  // The snapshot the physics steps from: plain booleans, no key names leaking.
  pad() { // snapshot
    return { up: this.up, down: this.down, left: this.left, right: this.right, drift: this.drift };
  }

  // Menus take one click at a time; reading it clears the flag.
  consumeClick() { // one click at a time
    const had = this.clicked; this.clicked = false;
    if (!had) return null;
    const spot = { x: this.clickX, y: this.clickY };
    return spot;
  }
}
