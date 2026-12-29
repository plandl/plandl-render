// The pill over the plan that says what is being done while the page stands still for it: loading the 3D view, putting
// a style on, building a changed plan's model, the first picture of a view.
//
// Such work blocks the page, timers with it, so the pill is put on the page and painted before the work begins, unseen,
// and its style (style/controls.css) brings it in after BUSY_DELAY and turns its ring on the compositor, which goes on
// meanwhile: work done sooner never shows it. Painting it first takes two frames, which work that was quick the last
// time (QUICK) does not wait for.

/** How long work goes on before the pill comes in, ms: the animation's delay in style/controls.css. */
export const BUSY_DELAY = 400;
/** How long the pill stays once it has come in, ms, so that it is not a flash. */
export const BUSY_STAY = 300;
/** Work that took less than this last time, ms, is begun at once. */
export const QUICK = 120;
/** How long to wait for frames, which a page in the background has none of, ms. */
const NO_FRAME = 250;

/** Resolves once what is on the page now has been painted. */
export function afterPaint(): Promise<void> {
  return new Promise((resolve) => {
    const late = setTimeout(resolve, NO_FRAME);
    if (typeof requestAnimationFrame !== "function") return;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      clearTimeout(late);
      resolve();
    }));
  });
}

/** Work waiting for the pill to be painted. */
interface Waiting {
  kind: string;
  begin: () => void;
  drop: () => void;
}

export class Busy {
  /** A live region, always on the page, so that what comes into it is read out. */
  readonly element: HTMLElement;
  private readonly messages = new Map<symbol, string>();
  /** When the pill was put on the page. */
  private since = 0;
  private hiding: ReturnType<typeof setTimeout> | undefined;
  private waiting?: Waiting;
  /** How long each piece of work took the last time, ms. */
  private readonly took = new Map<string, number>();

  constructor() {
    this.element = document.createElement("div");
    this.element.className = "plandl-busy";
    this.element.setAttribute("role", "status");
  }

  /** Says what is being done until the function it returns is called; with several at once, the last one begun. */
  begin(message: string): () => void {
    const token = Symbol(message);
    this.messages.set(token, message);
    this.show();
    return () => {
      if (this.messages.delete(token)) this.show();
    };
  }

  /**
   * Does work that may block the page, under the pill: `act`, once the pill is painted, or at once if `work` was quick
   * the last time. `drawn` resolves when its picture is there, which ends it. Work of a `kind` still waiting to begin is
   * replaced by the next of that kind; of another kind, it is done first. Resolves when `act` has, or it was dropped.
   */
  run(kind: string, work: string, message: string, act: () => void | Promise<void>, drawn: () => Promise<void>): Promise<void> {
    if (this.waiting?.kind === kind) this.waiting.drop();
    else this.flush();
    if ((this.took.get(work) ?? Infinity) < QUICK) return this.timed(work, act, drawn);
    const done = this.begin(message);
    return new Promise((resolve, reject) => {
      const leave = (): boolean => {
        if (this.waiting !== waiting) return false;
        delete this.waiting;
        return true;
      };
      const waiting: Waiting = {
        kind,
        begin: () => {
          if (leave()) this.timed(work, act, drawn, done).then(resolve, reject);
        },
        drop: () => {
          if (!leave()) return;
          done();
          resolve();
        }
      };
      this.waiting = waiting;
      void afterPaint().then(waiting.begin);
    });
  }

  /** Does the work, noting how long it took until its picture was there. */
  private async timed(work: string, act: () => void | Promise<void>, drawn: () => Promise<void>, done?: () => void): Promise<void> {
    const start = performance.now();
    try {
      const acted = act();
      void Promise.race([drawn(), ...(acted ? [acted] : [])]).then(() => this.took.set(work, performance.now() - start), () => undefined).then(done);
      await acted;
    } catch (error) {
      done?.();
      throw error;
    }
  }

  /** Begins the work still waiting for the pill, for what comes next to find it done. */
  flush(): void {
    this.waiting?.begin();
  }

  /** Takes the pill away at once and drops the work waiting for it: the model is no longer shown. */
  clear(): void {
    this.waiting?.drop();
    this.messages.clear();
    this.hide();
  }

  private show(): void {
    const message = [...this.messages.values()].at(-1);
    clearTimeout(this.hiding);
    if (message === undefined) {
      const shown = performance.now() - this.since;
      if (!this.element.firstChild) return;
      if (shown < BUSY_DELAY || shown >= BUSY_DELAY + BUSY_STAY) this.hide();
      else this.hiding = setTimeout(() => this.hide(), BUSY_DELAY + BUSY_STAY - shown);
      return;
    }
    if (this.element.firstChild) {
      if (this.element.textContent !== message) this.element.firstChild.textContent = message;
      return;
    }
    const pill = document.createElement("span");
    pill.className = "plandl-busy-pill";
    pill.textContent = message;
    this.element.append(pill);
    this.since = performance.now();
  }

  private hide(): void {
    clearTimeout(this.hiding);
    this.element.replaceChildren();
  }
}
