/** The opening story: scrolling turns one cardboard box through five scenes. Only draws while something moves. */
class Box {
  static TURN = [-34, -66, -154, -348, -374];
  static TILT = [-20, -12, -14, -6, -9];
  static LAST = Box.TURN.length - 1;

  /** The angle at scene p, held still for the first third of each scene. */
  static at(angles, p) {
    const i = Math.min(Math.floor(p), Box.LAST - 1), t = Math.min(1, Math.max(0, (p - i - 0.3) / 0.7));
    return angles[i] + (angles[i + 1] - angles[i]) * t * t * (3 - 2 * t);
  }

  constructor(track) {
    this.track = track;
    this.stage = track.querySelector(".stage");
    this.cube = track.querySelector("#cube");
    this.sides = [".front", ".right", ".back", ".left"].map((s, i) => [this.cube.querySelector(s), i * 90]);
    this.scenes = [...track.querySelectorAll(".say")];
    this.dots = [...track.querySelectorAll(".dots i")];
    this.covers = [...track.querySelectorAll(".hide dd")];
    this.calm = matchMedia("(prefers-reduced-motion: reduce)");
    this.now = this.goal();
    this.frame = 0;
    addEventListener("scroll", () => this.wake(), { passive: true });
    addEventListener("resize", () => { this.fit(); this.wake(); });
    // A link in a scene that is not on screen brings its scene with it.
    this.scenes.forEach((scene, i) => scene.addEventListener("focusin", () => { if (i !== this.shown) scrollTo(0, this.track.offsetTop + this.room() * i / Box.LAST); }));
    this.fit();
    this.draw(this.now);
  }

  room() { return this.track.offsetHeight - innerHeight; }
  goal() { return Math.min(Box.LAST, Math.max(0, (scrollY - this.track.offsetTop) / this.room() * Box.LAST)); }
  fit() { this.stage.style.setProperty("--k", innerWidth < 900 ? Math.min(0.68, innerHeight / 1240) : Math.min(1.15, innerWidth / 1440, innerHeight / 800)); }
  wake() { this.frame ||= requestAnimationFrame(() => this.step()); }

  step() {
    this.frame = 0;
    const goal = this.calm.matches ? Math.round(this.goal()) : this.goal(), gap = goal - this.now;
    const still = this.calm.matches || Math.abs(gap) < 0.002;
    this.now = still ? goal : this.now + gap * 0.14;
    this.draw(this.now);
    if (!still) this.wake();
  }

  draw(p) {
    const y = Box.at(Box.TURN, p);
    this.cube.style.transform = `rotateX(${Box.at(Box.TILT, p)}deg) rotateY(${y}deg)`;
    for (const [side, angle] of this.sides) side.style.filter = `brightness(${(0.5 + 0.56 * Math.max(0, Math.cos((y + angle + 18) * Math.PI / 180))).toFixed(3)})`;
    this.covers.forEach((cover, i) => cover.style.setProperty("--c", Math.min(1, Math.max(0, (p - 2.95 - i * 0.16) / 0.22)).toFixed(3)));
    const scene = Math.round(p);
    if (scene === this.shown) return;
    this.shown = scene;
    this.stage.dataset.s = scene;
    for (const list of [this.scenes, this.dots]) list.forEach((el, i) => el.classList.toggle("on", i === scene));
  }
}
if (!new URLSearchParams(location.search).has("try")) new Box(document.querySelector(".track"));
