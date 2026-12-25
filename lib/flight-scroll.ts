/** Maps scroll position to a continuous position along the flight. */

interface Stop { top: number; bottom: number }

export class FlightScroll {
  private stops: Stop[] = [];
  private observer: ResizeObserver;

  constructor() {
    this.measure();
    this.observer = new ResizeObserver(() => this.measure());
    this.observer.observe(document.body);
  }

  measure = () => {
    this.stops = [...document.querySelectorAll<HTMLElement>("[data-stop]")].map((el) => {
      const box = el.getBoundingClientRect();
      return { top: box.top + scrollY, bottom: box.bottom + scrollY };
    });
  };

  /** t is the stop index plus travel fraction; drift is -0.5..0.5 within a stop. */
  read = () => {
    const { stops } = this;
    if (!stops.length) return { t: 0, drift: 0 };
    const half = innerHeight / 2;
    const y = scrollY + half;
    // A stop is held while it covers the middle of the screen, with some slack
    // at either end so travel starts before its text has left.
    const hold = stops.map((s) => {
      const slack = Math.min(half * 0.9, (s.bottom - s.top) / 2);
      return { from: s.top + slack, to: s.bottom - slack };
    });
    for (let i = 0; i < hold.length; i++) {
      const { from, to } = hold[i];
      if (y < from) {
        if (i === 0) return { t: 0, drift: -0.5 };
        const start = hold[i - 1].to;
        return { t: i - 1 + (y - start) / Math.max(1, from - start), drift: 0.5 * (1 - 2 * ((y - start) / Math.max(1, from - start))) };
      }
      if (y <= to) return { t: i, drift: (y - from) / Math.max(1, to - from) - 0.5 };
    }
    return { t: hold.length - 1, drift: 0.5 };
  };

  dispose() {
    this.observer.disconnect();
  }
}
