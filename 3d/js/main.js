// ===================================================================
// Sandcastle Defender 3D - runs the original game unchanged and swaps
// its 2D renderer for the three.js view plus a pixel-art HUD overlay
// ===================================================================
(function () {
  const SD = window.SD;
  const SD3 = SD.SD3;
  const U = SD.U;

  class Game3D extends SD.Game {
    constructor() {
      super();
      this.stageEl = document.getElementById('stage');
      this.view = new SD3.View(document.getElementById('view3d'));
      this.view.hintT = 0;
      const cycleCam = () => {
        this.view.camMode = (this.view.camMode + 1) % 3;
        this.view.hintT = 2;
        SD.Audio.play('menu');
      };
      window.addEventListener('keydown', (e) => {
        if (e.code === 'KeyC') cycleCam();
        else if (e.code === 'Equal' || e.code === 'NumpadAdd') this.view.zoom = U.clamp(this.view.zoom - 0.1, 0.6, 1.6);
        else if (e.code === 'Minus' || e.code === 'NumpadSubtract') this.view.zoom = U.clamp(this.view.zoom + 0.1, 0.6, 1.6);
      });
      window.addEventListener('wheel', (e) => {
        this.view.zoom = U.clamp(this.view.zoom + Math.sign(e.deltaY) * 0.08, 0.6, 1.6);
      }, { passive: true });
      const camBtn = document.getElementById('camBtn');
      if (camBtn) camBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); cycleCam(); });
      this.resize();
    }

    resize() {
      if (!this.view) return; // called by the base constructor before the view exists
      const s = Math.min(window.innerWidth / SD.W, window.innerHeight / SD.H);
      const w = Math.floor(SD.W * s), h = Math.floor(SD.H * s);
      this.stageEl.style.width = w + 'px';
      this.stageEl.style.height = h + 'px';
      this.view.setSize(w, h);
    }

    render() {
      const view = this.view;
      if (!view) return;
      view.render(this);
      view.hintT = Math.max(0, view.hintT - 1 / 60);

      const ctx = this.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, SD.W, SD.H);
      ctx.imageSmoothingEnabled = false;
      const UI = SD.UI, HUD = SD3.HUD;
      if (this.state === 'title') {
        UI.drawTitle(ctx, this);
        HUD.cameraHint(ctx, this, view);
        this.fx.drawFlash(ctx);
        return;
      }
      if (this.state === 'playing' || this.state === 'paused') {
        HUD.targetPrompt(ctx, this, view);
        HUD.actionBar(ctx, this, view);
      }
      HUD.speech(ctx, this, view);
      HUD.floatingTexts(ctx, this, view);
      UI.drawHUD(ctx, this);
      if (this.state === 'playing') {
        UI.drawTutorial(ctx, this);
        UI.drawWarnings(ctx, this);
        UI.drawCombo(ctx, this);
        UI.drawBombAlert(ctx, this);
        HUD.cameraHint(ctx, this, view);
      }
      this.fx.drawBanner(ctx, this.time);
      this.fx.drawFlash(ctx);
      if (this.state === 'paused') UI.drawPause(ctx, this);
      if (this.state === 'tally') UI.drawTally(ctx, this);
      if (this.state === 'gameover') UI.drawGameOver(ctx, this);
    }
  }

  window.addEventListener('load', () => {
    SD.game3d = new Game3D();
  });
})();
