/**
 * The page robot (PageRobot.astro) walks down the left margin with the
 * reader. It steps out below the hero near the top of the viewport and works
 * its way down to the bottom as the page scrolls by: facing the reader on the
 * way down, back turned on the way up, legs and arms moving with the scroll
 * speed. When scrolling stops it comes to rest and turns toward the content.
 * At each section it says a line for a few seconds, then lets you read.
 *
 * It is the room's 3D robot (src/lab/page-robot.ts) when the 3D lab is on,
 * and the flat SVG drawing otherwise. Wide screens only, and never with
 * reduced motion (the "static" mode never calls this).
 */
import type { PageRobotView } from "@/lab/page-robot";
import type { SectionContext } from "../signal";

const LINES: Record<string, string> = {
  "panda-central": "Meet Panda Central, the dashboard I built to manage client sites.",
  work: "These are websites I've built together with PandaVisuals.",
  services: "Here's what I can take care of on your project.",
  process: "This is how a project runs, from the first call to launch.",
  about: "A little about the developer behind the lab.",
  contact: "Ready when you are. Tell me about your project!",
};
/** Sections it greets with a wave; at the others it gestures toward the content. */
const WAVES = new Set(["panda-central", "contact"]);

const REST_HEADING = 0.35; // standing: turned a little toward the content
const BLINK_MS = 160;
/** Keep breathing this long after the last movement, then stop drawing. */
const IDLE_MS = 5000;
/** How long a section's line stays up. */
const BUBBLE_MS = 6000;

const damp = (from: number, to: number, lambda: number, dt: number) => to + (from - to) * Math.exp(-lambda * dt);
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function setupRobot(ctx: SectionContext): () => void {
  const robot = document.querySelector<HTMLElement>("[data-page-robot]");
  const bubble = robot?.querySelector<HTMLElement>("[data-robot-bubble]");
  const bubbleText = robot?.querySelector<HTMLElement>("[data-robot-bubble-text]");
  const canvas = robot?.querySelector<HTMLCanvasElement>("[data-robot-canvas]");
  const legs = [...(robot?.querySelectorAll<SVGGElement>("[data-robot-leg]") ?? [])];
  const arms = [...(robot?.querySelectorAll<SVGGElement>("[data-robot-arm]") ?? [])];
  const torso = robot?.querySelector<SVGGElement>("[data-robot-torso]");
  const head = robot?.querySelector<SVGGElement>("[data-robot-head]");
  const eyes = [...(robot?.querySelectorAll<SVGRectElement>(".page-robot__eye") ?? [])];
  const page = document.querySelector<HTMLElement>("[data-page-body]");
  const contact = document.getElementById("contact");
  if (!robot || !bubble || !bubbleText || !canvas || !torso || !head || !page || !contact || legs.length < 2) return () => {};

  robot.dataset.active = "";

  let view: PageRobotView | null = null;
  let stopped = false;

  // ----- state -----
  let lastY = window.scrollY;
  let velocity = 0; // smoothed scroll speed, px/s
  let phase = 0;
  let stride = 0;
  let heading = REST_HEADING;
  let look = 0;
  let lookTarget = 0;
  let y = -1; // viewport position; -1 = not placed yet
  let shown = false;
  let gesture: "wave" | "present" = "wave";
  let gestureWeight = 0;
  let gestureUntil = 0;
  let blinkStart = -Infinity;
  let activeUntil = 0;
  let talking = false;
  let talkUntil = 0;
  let raf = 0;
  let last = 0;

  /** Follow the page down; returns true while still catching up. */
  const place = (dt: number) => {
    const vh = window.innerHeight;
    const h = robot.offsetHeight || 120;
    const bodyTop = page.getBoundingClientRect().top; // where the page below the hero starts
    const contactBottom = contact.getBoundingClientRect().bottom;
    // From just under the header (leaving room for the bubble) to the bottom edge
    const read = clamp((vh - bodyTop) / Math.max(1, contactBottom - bodyTop), 0, 1);
    const top = Math.max(190, vh * 0.24);
    const wanted = top + (Math.max(top, vh - h - 40) - top) * read;
    y = y < 0 ? wanted : damp(y, wanted, 6, dt);
    // Never over the hero, never over the footer
    const at = Math.min(Math.max(y, bodyTop + 24), contactBottom - h - 24);
    robot.style.transform = `translate3d(0, ${at.toFixed(1)}px, 0)`;
    const visible = bodyTop < vh * 0.9;
    if (visible !== shown) {
      shown = visible;
      robot.style.opacity = visible ? "1" : "0";
    }
    return Math.abs(y - wanted) > 0.3;
  };

  const drawFlat = (blink: number) => {
    const s = Math.sin(phase) * stride;
    const bob = Math.abs(Math.cos(phase)) * stride * 1.5;
    legs[0]!.style.transform = `rotate(${s * 28}deg)`;
    legs[1]!.style.transform = `rotate(${-s * 28}deg)`;
    arms[0]!.style.transform = `rotate(${-s * 22}deg)`;
    arms[1]!.style.transform = `rotate(${s * 22 - gestureWeight * 95}deg)`;
    torso.style.transform = `translateY(${-bob}px)`;
    // A small tilt toward the title (pivot at the neck) and the eyes glance that way
    head.style.transform = `translateY(${-bob * 1.2}px) rotate(${s * 2 + look * 6}deg)`;
    eyes.forEach((e) => (e.style.transform = `translateX(${look * 3}px) scaleY(${blink})`));
  };

  const tick = (now: number) => {
    raf = 0;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;

    const scrollY = window.scrollY;
    velocity = damp(velocity, (scrollY - lastY) / dt, 12, dt);
    lastY = scrollY;
    const speed = Math.abs(velocity);
    const moving = speed > 20;
    if (moving) activeUntil = now + IDLE_MS;

    const catchingUp = place(dt);
    stride = damp(stride, moving ? clamp(0.45 + speed / 900, 0, 1) : 0, moving ? 10 : 7, dt);
    if (stride < 0.004) stride = 0;
    if (stride > 0) phase += dt * clamp(5 + speed * 0.006, 5, 13);

    // Down the page = toward the reader; up = turned around
    const wantHeading = moving ? (velocity > 0 ? 0.12 : Math.PI) : REST_HEADING;
    heading = damp(heading, wantHeading, 8, dt);
    look = damp(look, lookTarget, 7, dt);
    gestureWeight = damp(gestureWeight, now < gestureUntil ? 1 : 0, 8, dt);

    const sinceBlink = now - blinkStart;
    const blink = sinceBlink < BLINK_MS ? Math.abs(sinceBlink / (BLINK_MS / 2) - 1) : 1;

    if (shown) {
      if (view) {
        view.render({
          t: now / 1000,
          phase,
          stride,
          heading,
          look,
          blink,
          talking: talking && now < talkUntil,
          gesture,
          // With its back turned the arm would point away from the content
          gestureWeight: gestureWeight * Math.max(0, Math.cos(heading)),
        });
      } else drawFlat(blink);
    }

    const busy =
      moving || catchingUp || stride > 0 || sinceBlink < BLINK_MS || Math.abs(heading - wantHeading) > 0.01 || Math.abs(look - lookTarget) > 0.005 || gestureWeight > 0.005;
    if (busy || (shown && now < activeUntil)) raf = requestAnimationFrame(tick);
    else last = 0;
  };
  const wake = () => {
    if (!raf && !stopped) raf = requestAnimationFrame(tick);
  };
  const onResize = () => {
    view?.resize();
    wake();
  };

  window.addEventListener("scroll", wake, { passive: true });
  window.addEventListener("resize", onResize, { passive: true });
  wake();

  const blinker = window.setInterval(() => {
    if (!shown || document.hidden) return;
    blinkStart = performance.now();
    wake();
  }, 3800);

  // ----- 3D body: loaded once the lab itself is up, so it never competes
  // with the hero; the SVG stands in until then (and for good without WebGL) -----
  const lab = document.querySelector<HTMLElement>("[data-lab]");
  const load3d = async () => {
    if (stopped || view || document.documentElement.dataset.view !== "lab") return;
    try {
      const { createPageRobot } = await import("@/lab/page-robot");
      if (stopped || view) return;
      const created = await createPageRobot(canvas, lab?.dataset.logoSrc, () => {
        activeUntil = performance.now() + 500;
        wake();
      });
      if (stopped) return created.dispose();
      view = created;
      robot.dataset.skin = "3d";
      wake();
    } catch (error) {
      console.warn("[page robot] staying with the flat drawing:", error);
    }
  };
  if (lab?.dataset.labState === "ready") void load3d();
  else lab?.addEventListener("lab:ready", load3d, { once: true });
  const onContextLost = (event: Event) => {
    event.preventDefault();
    view?.dispose();
    view = null;
    delete robot.dataset.skin;
    wake();
  };
  canvas.addEventListener("webglcontextlost", onContextLost);

  // ----- bubbles: one line per section, up for a few seconds (or until the
  // section scrolls past, if that comes first) -----
  let current: string | null = null;
  let bubbleTimer = 0;
  const say = (id: string, text: string) => {
    const now = performance.now();
    current = id;
    bubbleText.textContent = text;
    bubble.classList.add("is-on");
    talking = true;
    talkUntil = now + 2600;
    gesture = WAVES.has(id) ? "wave" : "present";
    gestureUntil = now + 2200;
    activeUntil = now + IDLE_MS;
    lookTarget = 1; // glance at the section title while speaking
    window.clearTimeout(bubbleTimer);
    bubbleTimer = window.setTimeout(() => hush(id), BUBBLE_MS);
    wake();
  };
  const hush = (id: string) => {
    if (current !== id) return; // another section already took over
    current = null;
    window.clearTimeout(bubbleTimer);
    talking = false;
    bubble.classList.remove("is-on");
    lookTarget = 0;
    wake();
  };
  for (const [id, line] of Object.entries(LINES)) {
    const section = document.getElementById(id);
    if (!section) continue;
    ctx.ScrollTrigger.create({
      trigger: section,
      start: "top 60%",
      end: "bottom 60%",
      onEnter: () => say(id, line),
      onEnterBack: () => say(id, line),
      onLeave: () => hush(id),
      onLeaveBack: () => hush(id),
    });
  }

  return () => {
    stopped = true;
    window.removeEventListener("scroll", wake);
    window.removeEventListener("resize", onResize);
    lab?.removeEventListener("lab:ready", load3d);
    canvas.removeEventListener("webglcontextlost", onContextLost);
    if (raf) cancelAnimationFrame(raf);
    window.clearInterval(blinker);
    window.clearTimeout(bubbleTimer);
    bubble.classList.remove("is-on");
    view?.dispose();
    view = null;
    // A disposed canvas can't get a new context: leave a fresh one for next time.
    canvas.replaceWith(canvas.cloneNode());
    delete robot.dataset.skin;
    delete robot.dataset.active;
    robot.style.opacity = "0";
  };
}
