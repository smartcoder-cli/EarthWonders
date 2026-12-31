// Measure foreground animation cadence, not GPU execution time.
export class RenderBudget {
  private start = 0;
  private last: number | undefined;
  private frames = 0;
  private slow = 0;
  private fast = 0;
  fps = 0;
  frameMs = 0;

  reset() {
    this.last = undefined;
    this.slow = this.fast = this.frames = this.fps = this.frameMs = 0;
  }

  sample(now: number, ratio: number, ceiling: number): number | undefined {
    if (this.last === undefined || now <= this.last || now - this.last > 4000) {
      this.reset();
      this.start = this.last = now;
      return;
    }
    this.last = now;
    this.frames++;
    const elapsed = now - this.start;
    if (elapsed < 2000) return;
    this.frameMs = elapsed / this.frames;
    this.fps = Math.round(this.frames * 1000 / elapsed);
    this.frames = 0;
    this.start = now;
    this.slow = this.fps < 30 ? this.slow + 1 : 0;
    this.fast = this.fps >= 55 ? this.fast + 1 : 0;
    const step = this.slow >= 2 ? -0.25 : this.fast >= 4 ? 0.25 : 0;
    if (step) this.slow = this.fast = 0;
    return Math.min(ceiling, Math.max(Math.min(0.75, ceiling), ratio + step));
  }
}
