// ===================================================================
// Input - keyboard + basic touch controls
// ===================================================================
(function () {
  const SD = window.SD;
  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    Space: 'action', KeyE: 'build', ShiftLeft: 'sprint', ShiftRight: 'sprint',
    KeyP: 'pause', Escape: 'pause', KeyQ: 'trap', KeyM: 'mute', Enter: 'start', KeyB: 'bot',
  };

  class Input {
    constructor() {
      this.down = {};
      this.pressed = {};
      this.touchSprint = false;
      this.anyPressed = false;
      window.addEventListener('keydown', (e) => {
        const k = KEYMAP[e.code];
        if (!k) return;
        e.preventDefault();
        if (!this.down[k]) this.pressed[k] = true;
        this.down[k] = true;
        this.anyPressed = true;
        SD.Audio.init();
      });
      window.addEventListener('keyup', (e) => {
        const k = KEYMAP[e.code];
        if (!k) return;
        e.preventDefault();
        this.down[k] = false;
      });
      window.addEventListener('blur', () => (this.down = {}));
      this.setupTouch();
    }

    setupTouch() {
      const isTouch = 'ontouchstart' in window || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      if (isTouch) document.body.classList.add('touch');
      document.querySelectorAll('#touch .tb').forEach((btn) => {
        const k = btn.dataset.key;
        const on = (e) => {
          e.preventDefault();
          SD.Audio.init();
          if (k === 'sprint') {
            this.touchSprint = !this.touchSprint;
            btn.classList.toggle('on', this.touchSprint);
            return;
          }
          if (!this.down[k]) this.pressed[k] = true;
          this.down[k] = true;
          this.anyPressed = true;
          btn.classList.add('on');
        };
        const off = (e) => {
          e.preventDefault();
          if (k === 'sprint') return;
          this.down[k] = false;
          btn.classList.remove('on');
        };
        btn.addEventListener('pointerdown', on);
        btn.addEventListener('pointerup', off);
        btn.addEventListener('pointercancel', off);
        btn.addEventListener('pointerleave', off);
      });
    }

    isDown(k) {
      if (k === 'sprint' && this.touchSprint) return true;
      return !!this.down[k];
    }
    wasPressed(k) {
      return !!this.pressed[k];
    }
    endFrame() {
      this.pressed = {};
      this.anyPressed = false;
    }
  }

  SD.Input = Input;
})();
