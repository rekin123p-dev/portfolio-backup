// Projects as a solar system: the 3D shark is the sun, eight planets are eight
// projects. Hovering a planet stops the whole system and locks on to it, a click
// makes its <article class="project"> fly out of it as a card. Clicking outside
// the card sends it back into the planet and everything starts moving again.
//
// The planets are real <button>s (focusable, labelled, work without WebGL).
// Three.js only draws on a canvas underneath them, from the same positions.
//
// Fallbacks:
//  - this module doesn't run   -> no .is-ready, every project is listed in full
//  - no WebGL / lost context   -> .system--flat, planets and shark are images
//  - prefers-reduced-motion    -> planets stand still, everything else works

import { buildShark, isWebglAvailable } from "./shark-logo.js";

// r: orbit radius (share of the widest one), size: diameter in px at a 560px
// system radius, year: seconds per orbit, start: starting angle in degrees.
// Order and relative speeds follow the real thing. Distances and sizes don't,
// or you wouldn't be able to click Mercury.
const PLANETS = [
    { key: "mercury", r: 0.23, size: 22, year: 46, start: 205, tilt: 0.02, day: 30 },
    { key: "venus", r: 0.33, size: 38, year: 74, start: 320, tilt: 0.1, day: -40 },
    { key: "earth", r: 0.43, size: 40, year: 100, start: 140, tilt: 0.41, day: 14 },
    { key: "mars", r: 0.52, size: 30, year: 140, start: 30, tilt: 0.44, day: 15 },
    { key: "jupiter", r: 0.66, size: 98, year: 220, start: 235, tilt: 0.06, day: 9 },
    { key: "saturn", r: 0.8, size: 66, year: 290, start: 345, tilt: 0.47, day: 10 },
    { key: "uranus", r: 0.9, size: 50, year: 360, start: 165, tilt: 1.5, day: 18 },
    { key: "neptune", r: 1, size: 48, year: 430, start: 75, tilt: 0.49, day: 17 },
];

const ORBIT_COLOR = 0x35415f;

const system = document.getElementById("system");
if (system) initSystem();

function initSystem() {
    const canvas = system.querySelector(".system__canvas");
    const sharkImg = system.querySelector(".system__shark");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const bodies = PLANETS.map((p) => {
        const button = system.querySelector(`[data-planet="${p.key}"]`);
        return {
            ...p,
            button,
            label: button.querySelector(".planet__label"),
            keyButton: document.querySelector(`[data-key="${p.key}"]`), // its tile in the list above
            project: document.getElementById(button.getAttribute("aria-controls")),
            color: getComputedStyle(button).getPropertyValue("--c").trim(),
            angle: (p.start * Math.PI) / 180,
            scale: 1,
            heat: 0, // 0..1, how much this planet is the hovered / open one
            x: 0,
            y: 0,
            z: 0,
        };
    });

    let hovered = -1;
    let opened = -1;
    const hot = () => (opened >= 0 ? opened : hovered);
    let layout = null;
    let gl = null; // set once Three.js is up
    let onScreen = false;

    // ---------- Layout, shared by the buttons and the 3D scene ----------

    function measure() {
        const w = system.clientWidth;
        const h = system.clientHeight;
        const compact = w < 700;
        const radius = Math.min(w / 2 - (compact ? 26 : 84), 700);
        // How far the orbits are tipped towards us: whatever fits the height
        const sin = Math.min(0.95, (h / 2 - (compact ? 30 : 84)) / radius);
        layout = {
            w,
            h,
            radius,
            sin,
            cos: Math.sqrt(1 - sin * sin),
            unit: Math.max(0.42, radius / 560),
            shark: compact ? 62 : Math.min(150, radius * 0.27),
            compact,
        };
        system.style.setProperty("--shark", `${layout.shark}px`);
        bodies.forEach((b) => {
            b.px = Math.max(12, b.size * layout.unit);
            b.button.style.setProperty("--size", `${b.px}px`);
            b.labelW = b.label.offsetWidth;
            b.labelH = b.label.offsetHeight;
        });
    }

    function place() {
        const { w, h, radius, sin, cos } = layout;
        bodies.forEach((b) => {
            const r = b.r * radius;
            b.x = Math.cos(b.angle) * r;
            b.y = Math.sin(b.angle) * r * sin; // down the screen = closer to us
            b.z = Math.sin(b.angle) * r * cos;
            b.button.style.transform = `translate(${w / 2 + b.x}px, ${h / 2 + b.y}px) translate(-50%, -50%)`;
            b.button.style.zIndex = String(Math.round(1000 + b.z));
            b.button.classList.toggle("is-far", b.z < 0);
        });
    }

    // Planets overtake each other, so names would pile up. Whoever is closest to
    // us gets to keep its name, the rest only if there's room.
    function sortLabels() {
        if (layout.compact || hot() >= 0) return; // locked: CSS shows just that one
        const rect = (b) => {
            const top = b.y + (b.px * b.scale) / 2 + 4;
            return [b.x - b.labelW / 2 - 8, top, b.x + b.labelW / 2 + 8, top + b.labelH];
        };
        const s = layout.shark / 2;
        const taken = [[-s, -s, s, s]];
        [...bodies]
            .sort((a, b) => b.z - a.z)
            .forEach((b) => {
                const a = rect(b);
                const free = taken.every((t) => a[2] < t[0] || a[0] > t[2] || a[3] < t[1] || a[1] > t[3]);
                b.button.classList.toggle("is-quiet", !free);
                if (free) taken.push(a);
            });
    }

    // Phones have no hover and no room for names: introduce the planets one by one
    let named = 0;
    setInterval(() => {
        if (!onScreen || !layout.compact || hot() >= 0) return;
        bodies[named].button.classList.remove("is-named");
        named = (named + 1) % bodies.length;
        bodies[named].button.classList.add("is-named");
    }, 2200);

    // ---------- Lock-on ----------

    function applyHot() {
        const i = hot();
        system.classList.toggle("is-locked", i >= 0);
        system.classList.toggle("is-opened", opened >= 0);
        bodies.forEach((b, n) => {
            b.button.classList.toggle("is-hot", n === i);
            b.keyButton.classList.toggle("is-hot", n === i);
        });
        if (reduced) draw(0);
    }

    // Letting go waits a moment, so a cursor grazing the edge doesn't make the
    // whole system stutter between stopped and moving.
    let letGo = 0;
    let touched = false; // the visitor has found out planets react

    function hover(i) {
        clearTimeout(letGo);
        if (i < 0) {
            letGo = setTimeout(() => { hovered = -1; applyHot(); }, 140);
            return;
        }
        touched = true;
        if (hovered === i) return;
        hovered = i;
        applyHot();
    }

    // A planet outside the window can't shoot out a card, so bring it in first
    async function choose(i) {
        const { y } = card.locate(i);
        if (y < 110 || y > window.innerHeight - 50) {
            system.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
            if (!reduced) {
                await Promise.race([
                    new Promise((r) => document.addEventListener("scrollend", r, { once: true })),
                    new Promise((r) => setTimeout(r, 900)),
                ]);
            }
        }
        card.open(i);
    }

    // First time the system is in view: lock on to one planet for a moment, so
    // it's obvious they can be hovered and clicked. Skipped once anyone has.
    function demo() {
        if (touched || reduced || opened >= 0) return;
        hovered = 4; // Jupiter, the biggest one
        applyHot();
        setTimeout(() => {
            if (touched || opened >= 0) return;
            hovered = -1;
            applyHot();
        }, 2000);
    }
    const seen = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.intersectionRatio >= 0.5)) return;
        seen.disconnect();
        setTimeout(demo, 900);
    }, { threshold: 0.5 });
    seen.observe(system);

    bodies.forEach((b, i) => {
        [b.button, b.keyButton].forEach((el) => {
            el.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") hover(i); });
            el.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") hover(-1); });
            el.addEventListener("focus", () => { if (el.matches(":focus-visible")) hover(i); });
            el.addEventListener("blur", () => hover(-1));
            el.addEventListener("click", () => choose(i));
        });
    });

    const card = createCard({
        bodies,
        reduced,
        // Planet's centre and radius in viewport pixels
        locate(i) {
            const box = system.getBoundingClientRect();
            const b = bodies[i];
            return { x: box.left + layout.w / 2 + b.x, y: box.top + layout.h / 2 + b.y, r: (b.px * b.scale) / 2 };
        },
        onOpen(i) {
            opened = i;
            touched = true;
            bodies[i].scale = 0.8; // recoil as the card shoots out
            applyHot();
        },
        onClosed(i) {
            opened = -1;
            bodies[i].scale = 1.9; // gulp, the card is back inside
            clearTimeout(letGo);
            hovered = bodies.findIndex((b) => b.button.matches(":hover") || b.keyButton.matches(":hover"));
            if (layout.compact) hovered = -1;
            applyHot();
        },
    });

    // ---------- Motion ----------

    // speed goes to 0 while a planet is hovered or its card is open, so you never
    // have to chase a moving target, then eases back to 1.
    let speed = 1;

    function draw(dt) {
        const target = hot();
        speed += ((target >= 0 ? 0 : 1) - speed) * Math.min(1, dt * (target >= 0 ? 16 : 1.6));
        if (target >= 0 && speed < 0.02) speed = 0;
        bodies.forEach((b, i) => {
            b.angle -= ((Math.PI * 2) / b.year) * dt * speed;
            const on = i === target ? 1 : 0;
            b.scale = dt ? b.scale + (1 + on * 0.45 - b.scale) * Math.min(1, dt * 9) : 1 + on * 0.45;
            b.heat = dt ? b.heat + (on - b.heat) * Math.min(1, dt * 9) : on;
        });
        place();
        gl?.render(dt, speed, target);
    }

    let raf = null;
    let last = 0;
    let lastLabels = 0;
    const FRAME_MS = 1000 / 50;

    function frame(now) {
        raf = requestAnimationFrame(frame);
        if (now - last < FRAME_MS) return;
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        draw(dt);
        if (now - lastLabels > 250) {
            lastLabels = now;
            sortLabels();
        }
    }

    function run(on) {
        if (reduced) return;
        if (on && raf === null) {
            last = performance.now();
            raf = requestAnimationFrame(frame);
        } else if (!on && raf !== null) {
            cancelAnimationFrame(raf);
            raf = null;
        }
    }

    new IntersectionObserver((entries) => {
        onScreen = entries[entries.length - 1].isIntersecting;
        run(onScreen && !document.hidden);
    }).observe(system);
    document.addEventListener("visibilitychange", () => run(onScreen && !document.hidden));

    function refresh() {
        measure();
        place();
        gl?.resize();
        card.relayout();
        if (flatOrbits) drawFlatOrbits();
        sortLabels();
        if (reduced) draw(0);
    }

    // ---------- 3D, loaded only when the section gets close ----------

    let flatOrbits = null;

    function goFlat() {
        gl = null;
        system.classList.remove("system--3d");
        system.classList.add("system--flat");
        flatOrbits = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        flatOrbits.setAttribute("class", "system__orbits");
        flatOrbits.setAttribute("aria-hidden", "true");
        system.prepend(flatOrbits);
        if (layout) drawFlatOrbits();
    }

    function drawFlatOrbits() {
        const { w, h, radius, sin } = layout;
        flatOrbits.innerHTML = bodies
            .map((b) => `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${b.r * radius}" ry="${b.r * radius * sin}" />`)
            .join("");
    }

    if (isWebglAvailable() && typeof SHARK_SHAPE_DATA !== "undefined") {
        const near = new IntersectionObserver((entries) => {
            if (!entries.some((e) => e.isIntersecting)) return;
            near.disconnect();
            import("./vendor/three.module.min.js")
                .then((THREE) => {
                    gl = createScene(THREE, canvas, bodies, () => layout, reduced, goFlat);
                    system.classList.add("system--3d");
                    gl.resize();
                    gl.ready.then(() => {
                        if (!reduced) return;
                        draw(0);
                        // The very first frame can come out on black instead of
                        // transparent. With no loop running, draw a second one.
                        requestAnimationFrame(() => draw(0));
                    });
                })
                .catch((err) => {
                    console.warn("Solar system: 3D failed, using images:", err);
                    goFlat();
                });
        }, { rootMargin: "800px 0px" });
        near.observe(system);
    } else {
        goFlat();
    }

    system.closest(".solar").classList.add("is-ready");
    sharkImg.hidden = false;
    measure();
    place();
    sortLabels();
    new ResizeObserver(refresh).observe(system);
    document.fonts?.ready.then(refresh);
    document.addEventListener("languagechange", refresh);
}

// The card: a <dialog>, so focus, Esc and "everything else is inert" come for
// free. It starts as a disc the size of the planet, wearing the planet's
// texture, and unfolds into a portrait card next to it.
function createCard({ bodies, reduced, locate, onOpen, onClosed }) {
    const layer = document.getElementById("planetCard");
    const card = layer.querySelector(".pcard");
    const scroll = layer.querySelector(".pcard__scroll");
    const cover = layer.querySelector(".pcard__cover");
    const fx = layer.querySelector(".pcard-fx");
    const beam = layer.querySelector(".pcard-beam > path");
    const beamFill = layer.querySelector("#beamFill");

    scroll.append(document.querySelector(".projects-list"));

    let current = -1;
    let busy = false;

    // Beside the planet, on the side with more room. Returns the transform that
    // puts the card exactly over the planet as a circle.
    function position() {
        const p = locate(current);
        const vw = document.documentElement.clientWidth;
        const vh = window.innerHeight;
        const w = card.offsetWidth;
        const h = card.offsetHeight;
        const clamp = (v, max) => Math.max(16, Math.min(v, max));
        const gap = p.r + 96;
        const right = p.x < vw / 2;
        const beside = vw >= 760;
        const x = beside ? clamp(right ? p.x + gap : p.x - gap - w, vw - w - 16) : (vw - w) / 2;
        const y = clamp(p.y - h / 2, Math.max(16, vh - h - 16));
        card.style.left = `${x}px`;
        card.style.top = `${y}px`;
        layer.style.setProperty("--px", `${p.x}px`);
        layer.style.setProperty("--py", `${p.y}px`);
        layer.style.setProperty("--pr", `${p.r * 1.7 + 14}px`);

        // Projector beam from the planet's edge to the near side of the card
        const edge = right ? x : x + w;
        const clear = beside && (right ? edge > p.x + p.r : edge < p.x - p.r);
        const limb = `A ${p.r} ${p.r} 0 0 ${right ? 0 : 1} ${p.x} ${p.y - p.r}`; // follows the planet's edge
        beam.setAttribute("d", clear ? `M ${p.x} ${p.y - p.r} L ${edge} ${y + 14} V ${y + h - 14} L ${p.x} ${p.y + p.r} ${limb} Z` : "");
        Object.entries({ x1: p.x, y1: p.y, x2: edge, y2: p.y }).forEach(([k, v]) => beamFill.setAttribute(k, v));

        const dx = p.x - (x + w / 2);
        const dy = p.y - (y + h / 2);
        const d = p.r * 2;
        return {
            p,
            dir: right ? 1 : -1,
            at: (k, size, extra = "") =>
                `translate(${dx * k}px, ${dy * k}px) perspective(1400px) ${extra} scale(${(d / w) * size}, ${(d / h) * size})`,
            mid: (k, extra, sx, sy) => `translate(${dx * k}px, ${dy * k - 10}px) perspective(1400px) ${extra} scale(${sx}, ${sy})`,
        };
    }

    function burst({ x, y, r }) {
        const add = (cls, size) => {
            const el = document.createElement("span");
            el.className = cls;
            el.style.cssText = `left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px`;
            fx.append(el);
            return el;
        };
        [0, 110].forEach((delay) => {
            add("shock", r * 2).animate(
                [{ transform: "scale(1)", opacity: 1 }, { transform: `scale(${4 + 60 / r})`, opacity: 0 }],
                { duration: 650, delay, easing: "cubic-bezier(.1,.7,.3,1)", fill: "both" }
            );
        });
        for (let i = 0; i < 22; i++) {
            const angle = (i / 22) * Math.PI * 2 + Math.random() * 0.3;
            const far = r + 60 + Math.random() * 130;
            const to = `translate(${Math.cos(angle) * far}px, ${Math.sin(angle) * far}px)`;
            add("spark", 3 + Math.random() * 5).animate(
                [{ transform: "none", opacity: 1 }, { transform: `${to} scale(0)`, opacity: 1 }],
                { duration: 450 + Math.random() * 450, easing: "cubic-bezier(.1,.8,.3,1)", fill: "both" }
            );
        }
    }

    function open(i) {
        if (busy || current >= 0) return;
        current = i;
        const b = bodies[i];
        bodies.forEach((o) => o.project.classList.toggle("is-active", o === b));
        layer.style.setProperty("--c", b.color);
        // Saturn's render includes the rings, so its disc uses the plain texture
        layer.style.setProperty("--cover", `url("${new URL(`data/images/planets/${b.key}.${b.key === "saturn" ? "jpg" : "webp"}`, document.baseURI)}")`);
        layer.setAttribute("aria-label", b.project.querySelector("h3").textContent);
        layer.showModal();
        scroll.scrollTop = 0;
        const { p, dir, at, mid } = position();
        onOpen(i);
        layer.classList.add("is-lit");

        if (reduced) {
            layer.classList.add("is-open");
            return;
        }

        busy = true;
        fx.replaceChildren();
        burst(p);
        const timing = { duration: 820, fill: "backwards" };
        cover.animate(
            [
                { opacity: 1, backgroundSize: "100% 100%" },
                { opacity: 1, backgroundSize: "100% 100%", offset: 0.24 },
                { opacity: 0, backgroundSize: "150% 150%", offset: 0.62 }, // fills the corners as the disc squares off
                { opacity: 0, backgroundSize: "150% 150%" },
            ],
            timing
        );
        scroll.animate([{ opacity: 0 }, { opacity: 0, offset: 0.38 }, { opacity: 1, offset: 0.72 }, { opacity: 1 }], timing);
        const flight = card.animate(
            [
                { transform: at(1, 0.9), borderRadius: "50%", easing: "cubic-bezier(.2,.8,.4,1)" },
                { transform: at(0.9, 1.7), borderRadius: "50%", offset: 0.22, easing: "cubic-bezier(.4,0,.2,1)" },
                { transform: mid(0.14, `rotateY(${dir * -38}deg) rotate(${dir * 5}deg)`, 0.8, 0.86), borderRadius: "16%", offset: 0.6, easing: "cubic-bezier(.2,.9,.3,1)" },
                { transform: mid(0, `rotateY(${dir * 7}deg) rotate(${dir * -1}deg)`, 1.035, 1.025), borderRadius: "14px", offset: 0.82, easing: "ease-in-out" },
                { transform: "none", borderRadius: "14px" },
            ],
            timing
        );
        setTimeout(() => { if (current === i) layer.classList.add("is-open"); }, 480);
        flight.onfinish = () => { busy = false; };
    }

    function finish() {
        const i = current;
        current = -1;
        busy = false;
        layer.close();
        layer.classList.remove("is-lit", "is-open");
        fx.replaceChildren();
        onClosed(i);
    }

    function close(instant) {
        if (current < 0 || (busy && !instant)) return;
        if (instant || reduced) {
            card.getAnimations().forEach((a) => a.cancel());
            finish();
            return;
        }
        busy = true;
        layer.classList.remove("is-lit", "is-open");
        const { dir, at, mid } = position();
        const timing = { duration: 420, fill: "forwards" };
        const anims = [
            cover.animate([{ opacity: 0 }, { opacity: 1, offset: 0.5 }, { opacity: 1 }], timing),
            card.animate(
                [
                    { transform: "none", borderRadius: "14px", easing: "cubic-bezier(.5,0,.8,.4)" },
                    { transform: mid(0.25, `rotateY(${dir * -25}deg)`, 0.7, 0.66), borderRadius: "30%", offset: 0.45, easing: "cubic-bezier(.3,0,.7,1)" },
                    { transform: at(1, 0.7), borderRadius: "50%" },
                ],
                timing
            ),
        ];
        anims[1].onfinish = () => {
            finish();
            anims.forEach((a) => a.cancel());
        };
    }

    layer.querySelector(".pcard__close").addEventListener("click", () => close());
    layer.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
    layer.addEventListener("click", (e) => {
        if (!card.contains(e.target)) close();
    });
    // Links to other sections and "Show card" leave the card, so it gets out of
    // the way first (capture: before their own handlers run)
    card.addEventListener("click", (e) => {
        if (e.target.closest('a[href^="#"], [data-open-card]')) close(true);
    }, true);
    // The page behind shouldn't scroll away from under the card
    const block = (e) => {
        const inside = card.contains(e.target) && scroll.scrollHeight > scroll.clientHeight;
        if (!inside) e.preventDefault();
    };
    layer.addEventListener("wheel", block, { passive: false });
    layer.addEventListener("touchmove", block, { passive: false });

    function relayout() {
        if (current >= 0 && !busy) position();
    }
    window.addEventListener("scroll", relayout, { passive: true });
    window.addEventListener("resize", relayout);

    return { open, relayout, locate };
}

// Orthographic, 1 unit = 1 CSS px, so positions match the buttons exactly.
function createScene(THREE, canvas, bodies, getLayout, reduced, onLost) {
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.autoClear = false;

    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 6000);
    camera.position.z = 3000;

    const loader = new THREE.TextureLoader();
    const loads = [];
    const texture = (url) => {
        let done;
        loads.push(new Promise((resolve) => { done = resolve; }));
        const t = loader.load(url, done, undefined, done);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 4;
        return t;
    };

    // Shark: its own scene, because three.js lights can't be limited to one object
    const sunScene = new THREE.Scene();
    const shark = buildShark(THREE);
    const sharkUnit = shark.scale.x / 2.6; // buildShark() returns it 2.6 units tall
    sunScene.add(shark, new THREE.AmbientLight(0xffffff, 1.9));
    const key = new THREE.DirectionalLight(0xfff2cc, 2.4);
    key.position.set(4, 6, 8);
    sunScene.add(key);

    const corona = new THREE.Sprite(new THREE.SpriteMaterial({ map: coronaTexture(THREE), depthWrite: false, transparent: true }));
    corona.position.z = -2500;
    sunScene.add(corona);

    // Planets
    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, 0.45));
    const light = new THREE.PointLight(0xfff3da, 3.6, 0, 0);
    scene.add(light);

    const sphere = new THREE.SphereGeometry(0.5, 48, 32);
    const circle = new THREE.BufferGeometry().setFromPoints(
        Array.from({ length: 200 }, (_, i) => {
            const a = (i / 200) * Math.PI * 2;
            return new THREE.Vector3(Math.cos(a), Math.sin(a), 0);
        })
    );

    const glowMap = glowTexture(THREE);
    const dimOrbit = new THREE.Color(ORBIT_COLOR);
    let dim = 0; // 0..1, everything but the locked planet fades back

    const items = bodies.map((b) => {
        const url = b.key === "earth" ? "data/images/earth_equirect.jpg" : `data/images/planets/${b.key}.jpg`;
        const material = new THREE.MeshLambertMaterial({ map: texture(url) });
        // The NASA photo has almost black oceans, which vanish at this size
        if (b.key === "earth") material.emissive.set(0x0f3468);
        const mesh = new THREE.Mesh(sphere, material);
        const group = new THREE.Group();
        group.rotation.set(0.3, 0, -b.tilt);
        group.add(mesh);
        if (b.key === "saturn") group.add(ring(THREE, texture("data/images/planets/ring.png")));
        scene.add(group);

        const orbit = new THREE.LineLoop(circle, new THREE.LineBasicMaterial({ color: ORBIT_COLOR }));
        scene.add(orbit);

        // Atmosphere glow, only visible on the locked planet
        const glow = new THREE.Sprite(
            new THREE.SpriteMaterial({ map: glowMap, color: b.color, transparent: true, opacity: 0, depthWrite: false })
        );
        scene.add(glow);
        return { mesh, group, orbit, glow, hue: new THREE.Color(b.color), ring: group.children[1] };
    });

    canvas.addEventListener("webglcontextlost", (event) => {
        event.preventDefault();
        onLost();
    });

    let t = 0;
    let slow = 0;

    return {
        ready: Promise.all(loads),

        resize() {
            const l = getLayout();
            renderer.setSize(l.w, l.h, false);
            camera.left = -l.w / 2;
            camera.right = l.w / 2;
            camera.top = l.h / 2;
            camera.bottom = -l.h / 2;
            camera.updateProjectionMatrix();
            shark.scale.setScalar(sharkUnit * l.shark);
            corona.scale.setScalar(l.shark * 3.1);
            // A bit above and in front of the shark. Exactly at its centre would
            // be correct, but then every planet on our side shows its night side.
            light.position.set(0, l.radius * 0.25, l.radius * 0.95);
            items.forEach(({ orbit }, i) => {
                const r = bodies[i].r * l.radius;
                orbit.scale.setScalar(r);
                orbit.rotation.x = -Math.acos(l.sin);
            });
        },

        render(dt, speed, target) {
            t += dt * speed;
            dim = dt ? dim + ((target >= 0 ? 1 : 0) - dim) * Math.min(1, dt * 8) : target >= 0 ? 1 : 0;

            // Idle: the shark swings (edge-on it would stop reading as a shark).
            // Locked: it turns its nose towards the planet.
            let turn = reduced ? 0.45 : Math.sin(t * 0.6) * 0.95;
            if (target >= 0) {
                const b = bodies[target];
                turn = Math.atan2(b.z * 0.45, -b.x);
            }
            const delta = Math.atan2(Math.sin(turn - shark.rotation.y), Math.cos(turn - shark.rotation.y));
            shark.rotation.y += dt ? delta * Math.min(1, dt * 7) : delta;

            items.forEach(({ mesh, group, orbit, glow, hue, ring: rings }, i) => {
                const b = bodies[i];
                const size = b.px * b.scale;
                const light01 = 1 - dim * (1 - b.heat) * 0.72;
                group.position.set(b.x, -b.y, b.z);
                group.scale.setScalar(size);
                // The locked one spins up, the rest stand still
                mesh.rotation.y += ((Math.PI * 2) / b.day) * dt * (speed + b.heat * 5);
                mesh.material.color.setScalar(light01);
                if (b.key === "earth") mesh.material.emissiveIntensity = light01;
                if (rings) rings.material.color.setScalar(light01);
                orbit.material.color.copy(dimOrbit).multiplyScalar(1 - dim * 0.45).lerp(hue, b.heat);
                glow.position.set(b.x, -b.y, b.z - 60);
                glow.scale.setScalar(size * (2.5 + Math.sin(performance.now() / 260) * 0.12));
                glow.material.opacity = b.heat * 0.95;
            });
            corona.material.opacity = 1 - dim * 0.45;
            const started = performance.now();
            renderer.clear();
            renderer.render(sunScene, camera);
            renderer.render(scene, camera);
            // Struggling device: drop the resolution before anything else
            slow = performance.now() - started > 20 ? slow + 1 : 0;
            if (slow > 20 && pixelRatio > 1) {
                pixelRatio = Math.max(1, pixelRatio - 0.5);
                renderer.setPixelRatio(pixelRatio);
                slow = 0;
            }
        },
    };
}

function ring(THREE, map) {
    const inner = 0.62;
    const outer = 1.12;
    const geo = new THREE.RingGeometry(inner, outer, 96, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const d = Math.hypot(pos.getX(i), pos.getY(i));
        geo.attributes.uv.setXY(i, (d - inner) / (outer - inner), 0.5);
    }
    const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, depthWrite: false })
    );
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
}

function glowTexture(THREE) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 20, 64, 64, 64);
    g.addColorStop(0, "rgba(255, 255, 255, 0.9)");
    g.addColorStop(0.4, "rgba(255, 255, 255, 0.35)");
    g.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
}

function coronaTexture(THREE) {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, "rgba(255, 170, 60, 0.55)");
    g.addColorStop(0.35, "rgba(255, 140, 40, 0.26)");
    g.addColorStop(1, "rgba(255, 120, 30, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}
