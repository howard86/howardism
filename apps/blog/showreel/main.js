// The film: one paper page with three ledges on it, and a camera that reads
// down the page. render(t) writes every style for the instant t and keeps no
// state between frames, so any frame can be drawn alone and in any order.

import { makeBook, pose, silhouette } from "./book.js";
import { DOMAINS, OPENED, oklch, THEME } from "./data.js";
import {
  ease,
  glide,
  lerp,
  loadFonts,
  pulse,
  random,
  seg,
  shake,
  snap,
  stageSize,
  tween,
} from "./motion.js";
import { BEAT, b, DOMAIN_LANDS, DUR, ISSUE_LANDS, T } from "./timeline.js";

const { W, H } = stageSize();
const U = Math.min(W, H) / 1080; // one stage unit in pixels
const QUERY = new URLSearchParams(location.search);
const DIR = QUERY.get("dir") || "a";
const FOCAL = 2600;
const WALL = -300; // the page stands this far behind the spines
const AIM_Z = -100;
const pad = (n) => String(n).padStart(2, "0");

// ── theme ──

const theme = DIR === "b" ? THEME.dark : THEME.light;
const POSTER = [
  "oklch(0.55 0.155 35)",
  "oklch(0.3 0.03 45)",
  "oklch(0.9 0.04 80)",
];
const INK_CLOTH = DIR === "b" ? "oklch(0.42 0.02 260)" : "oklch(0.31 0.02 45)";

function clothFor(index) {
  if (DIR === "c") {
    return POSTER[index % 2];
  }
  const domain = DOMAINS[index];
  return DIR === "b" ? oklch(domain.dark, -0.2) : oklch(domain.light);
}

function weave() {
  const size = 96;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(size, size);
  const next = random(86);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const thread = x % 3 === 0 || y % 3 === 0 ? 16 : 0;
      const value = 255 - thread - next() * 34;
      const at = (y * size + x) * 4;
      image.data[at] = value;
      image.data[at + 1] = value;
      image.data[at + 2] = value;
      image.data[at + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return `url(${canvas.toDataURL()})`;
}

const vars = {
  "--paper": DIR === "c" ? "oklch(0.9 0.04 80)" : theme.paper,
  "--card": theme.card,
  "--ink": theme.ink,
  "--subtle": theme.subtle,
  "--muted": theme.muted,
  "--border": theme.border,
  "--greek": DIR === "b" ? "oklch(0.5 0.02 260)" : "oklch(0.8 0.02 65)",
  "--brand": theme.brand,
  "--brand-soft": theme.brandSoft,
  "--brand-on-ink": DIR === "b" ? THEME.light.brand : THEME.dark.brand,
  "--foil": "oklch(0.93 0.045 88)",
  "--pages": DIR === "b" ? "oklch(0.8 0.03 85)" : "oklch(0.93 0.028 88)",
  "--cast": DIR === "b" ? "oklch(0.08 0.01 260)" : "oklch(0.3 0.045 50)",
  "--ledge": DIR === "b" ? "oklch(0.3 0.02 260)" : "oklch(0.25 0.02 45)",
  "--ledge-top": DIR === "b" ? "oklch(0.4 0.02 260)" : "oklch(0.36 0.022 48)",
  "--weave": weave(),
};
for (const [name, value] of Object.entries(vars)) {
  document.documentElement.style.setProperty(name, value);
}
document.documentElement.classList.add(`dir-${DIR}`);

await loadFonts([
  '500 40px "Fraunces"',
  'italic 400 40px "Fraunces"',
  '400 20px "Newsreader"',
  '500 12px "JetBrains Mono"',
]);

// ── scene ──

const stage = document.getElementById("stage");
const world = document.getElementById("world");
Object.assign(stage.style, {
  width: `${W}px`,
  height: `${H}px`,
  perspective: `${FOCAL * U}px`,
});

function node(className, parent, css) {
  const element = document.createElement("div");
  element.className = className;
  if (css) {
    Object.assign(element.style, css);
  }
  parent.appendChild(element);
  return element;
}
const px = (n) => `${n}px`;

const wall = node("wall", world, { transform: `translateZ(${WALL}px)` });

const HERO = { w: 280, h: 420, d: 92 };
const ledgeA = { y: 0, slots: [], end: 0 };
const ledgeB = { y: 640, slots: [], end: 0 };
const ledgeC = { y: 1000, slots: [], start: 640, end: 1160 };

const hero = makeBook(world, {
  ...HERO,
  cloth: DIR === "c" ? POSTER[1] : theme.brand,
  title: "Howardism",
  eyebrow: "A wiki",
  strap: "Working notes on interaction-era AI",
});
const HERO_X = HERO.d / 2;

function bar(parent, width) {
  node("bar", parent, { width: `${width}%` });
}

const live = {};
const openedPages = {
  right(page) {
    live.progress = node("progress", page);
    node("kind mono", page).textContent = "Concept";
    const heading = document.createElement("h1");
    heading.textContent = "Interpretability";
    page.appendChild(heading);
    const blurb = document.createElement("p");
    live.lit = OPENED.lines.map((line) => {
      const span = document.createElement("span");
      span.className = "lit";
      span.textContent = line;
      blurb.append(span, document.createElement("br"));
      return span;
    });
    page.appendChild(blurb);
    for (const width of [100, 94, 62]) {
      bar(page, width);
    }
    node("kind mono", page, { margin: "16px 0 10px" }).textContent = "Sources";
    for (const width of [88, 70, 80]) {
      const row = node("row", page);
      node("pip", row);
      bar(row, width);
    }
  },
  recto(page, i) {
    if (i === 0) {
      const half = node("half", page);
      node("kind mono", half).textContent = "Howardism";
      const name = document.createElement("b");
      name.textContent = "Interpretability";
      half.appendChild(name);
      return;
    }
    for (const width of [100, 96, 90, 100, 84, 97, 40]) {
      bar(page, width);
    }
  },
  verso(page, i) {
    page.classList.add("verso-side");
    if (i === 2) {
      node("kind mono", page).textContent = "Open questions";
      node("query", page).textContent = "?";
      for (const width of [92, 76, 84]) {
        const row = node("row", page);
        node("pip", row);
        bar(row, width);
      }
      return;
    }
    for (const width of [98, 100, 88, 95, 60]) {
      bar(page, width);
    }
  },
};

const OPENED_I = DOMAINS.findIndex((domain) => domain.slug === OPENED.slug);
const SAVED_I = 0; // Agent Systems also goes to the reader's shelf

// Heights and thicknesses differ a little from volume to volume, so the row
// reads as books and not as a bar chart. Fixed lists: nothing here is random.
const DOMAIN_HEIGHTS = [
  373, 413, 381, 398, 387, 409, 394, 409, 404, 392, 383, 375, 398, 414, 398,
];
const DOMAIN_DEPTHS = [
  67, 73, 50, 59, 72, 75, 54, 58, 48, 73, 52, 59, 53, 49, 70,
];
const ISSUE_DEPTHS = [37, 39, 36, 35, 38, 40, 39, 34, 35, 38, 34, 35];

let cursor = HERO.d + 12;
const domains = DOMAINS.map((domain, i) => {
  const h = DOMAIN_HEIGHTS[i];
  const d = DOMAIN_DEPTHS[i];
  const spec = {
    w: Math.round(h * 0.665),
    h,
    d,
    cloth: clothFor(i),
    title: domain.label,
    label: pad(i + 1),
    eyebrow: `Domain ${pad(i + 1)}`,
    pages: i === OPENED_I ? openedPages : undefined,
  };
  ledgeA.slots.push(cursor + d / 2);
  cursor += d + 1;
  return makeBook(world, spec);
});
ledgeA.end = cursor;

cursor = 0;
const SAVED_ISSUE = 6;
const issues = ISSUE_LANDS.map((_, i) => {
  const d = ISSUE_DEPTHS[i];
  ledgeB.slots.push(cursor + d / 2);
  cursor += d + 1;
  return makeBook(world, {
    w: 224,
    h: 336,
    d,
    cloth: DIR === "c" ? POSTER[i % 2] : INK_CLOTH,
    title: `Issue ${pad(i + 1)}`,
    label: "Issue",
    numeral: pad(i + 1),
    eyebrow: "Archive",
  });
});
ledgeB.end = cursor;

// Where the saved volumes stand on the reader's shelf, left to right.
cursor = ledgeC.start + 16;
for (const book of [issues[SAVED_ISSUE], domains[SAVED_I], domains[OPENED_I]]) {
  ledgeC.slots.push(cursor + book.spec.d / 2);
  cursor += book.spec.d + 2;
}
const HERO_END_X = cursor + 34 + HERO.w / 2;

function ledge(x0, x1, y) {
  const length = x1 - x0;
  const depth = 40 - WALL;
  const thick = 20;
  const group = node("grp", world, {
    transform: `translate3d(${(x0 + x1) / 2}px,${y}px,0)`,
  });
  node("face ledge-top", group, {
    width: px(length),
    height: px(depth),
    left: px(-length / 2),
    top: px(-depth / 2),
    transform: `translateZ(${(40 + WALL) / 2}px) rotateX(90deg)`,
  });
  node("face ledge-front", group, {
    width: px(length),
    height: px(thick),
    left: px(-length / 2),
    top: "0",
    transform: "translateZ(40px)",
  });
  return node("cast", wall, {
    left: px(x0 + 10),
    top: px(y + thick - 4),
    width: px(length),
    height: "30px",
    filter: "blur(14px)",
    opacity: LEDGE_CAST,
  });
}
const LEDGE_CAST = 0.3;
ledge(-56, ledgeA.end + 56, ledgeA.y);
const archiveCast = ledge(-56, ledgeB.end + 56, ledgeB.y);
ledge(ledgeC.start - 40, ledgeC.end, ledgeC.y);

const everyBook = [hero, ...domains, ...issues];
for (const book of everyBook) {
  book.cast = node("cast", wall);
}

// The archive ledge goes faint behind this when the reader is offline.
const veil = node("veil", world, {
  left: "-460px",
  top: "160px",
  width: "1050px",
  height: "548px",
  transform: "translateZ(70px)",
});

// ── type printed on the page ──

// `small` is the size of the mono lines. It differs from caption to caption
// because the camera stands at a different distance in each shot: every one of
// them comes out at 36 px or more on a 1080 px frame (see qa/review_log.md).
function caption({ x, y, eyebrow, lines, size, small, sub, from, until }) {
  const box = node("caption", wall, { left: px(x), top: px(y) });
  const rows = [];
  const add = (className, content, css) => {
    const line = node(`line ${className}`, box, css);
    const span = document.createElement("span");
    for (const [i, part] of content.split("*").entries()) {
      const piece = i % 2 ? document.createElement("em") : new Text(part);
      if (i % 2) {
        piece.textContent = part;
      }
      span.appendChild(piece);
    }
    line.appendChild(span);
    rows.push(span);
    return line;
  };
  if (eyebrow) {
    add("eyebrow mono", eyebrow, {
      fontSize: px(small),
      marginBottom: px(small * 0.5),
    });
  }
  for (const line of lines) {
    add("head", line, { fontSize: px(size), paddingBottom: px(size * 0.1) });
  }
  for (const [i, row] of [sub ?? []].flat().entries()) {
    add("sub mono", row, {
      fontSize: px(small),
      marginTop: px(small * (i === 0 ? 0.7 : 0.22)),
    });
  }
  return { box, rows, from, until };
}

function setCaption(item, t) {
  item.rows.forEach((span, i) => {
    const start = item.from + i * 0.09;
    const k = snap(seg(t, start, start + 0.55));
    const gone = ease.inCubic(seg(t, item.until, item.until + 0.24));
    span.style.transform = `translateY(${(1 - k) * 112 - gone * 112}%)`;
    // Out of sight is also out of the layout tree's visible text.
    span.style.visibility = k === 0 || gone === 1 ? "hidden" : "visible";
  });
}

const captions = [
  caption({
    x: 392,
    y: -372,
    eyebrow: "www.howard86.com",
    lines: ["A wiki, set", "*in plates.*"],
    size: 88,
    small: 24,
    from: b(0.9),
    until: b(3.3),
  }),
  caption({
    x: 0,
    y: 96,
    eyebrow: "01 · Domains",
    lines: ["Every domain,", "*a volume.*"],
    size: 80,
    small: 33,
    from: b(12.4),
    until: b(16.1),
  }),
  caption({
    x: 0,
    y: -868,
    eyebrow: "02 · Articles",
    lines: ["Notes, with", "*their sources.*"],
    size: 66,
    small: 27,
    sub: ["Articles", "Questions", "Search"],
    from: b(18.2),
    until: b(24.6),
  }),
  caption({
    x: 520,
    y: 392,
    eyebrow: "03 · Archive",
    lines: ["Released in", "*numbered issues.*"],
    size: 60,
    small: 24,
    sub: "Batched, not scheduled",
    from: b(27.4),
    until: b(34.2),
  }),
  caption({
    x: 0,
    y: 742,
    eyebrow: "04 · Your shelf",
    lines: ["Save offline.", "*Keep reading.*"],
    size: 72,
    small: 30,
    from: b(36),
    until: b(42.2),
  }),
  caption({
    x: 30,
    y: 716,
    eyebrow: "www.howard86.com",
    lines: ["Howardism"],
    size: 116,
    small: 29,
    from: T.title,
    until: DUR + 9,
  }),
];
const endStrap = caption({
  x: 34,
  y: 912,
  lines: ["*A wiki, set in plates.*"],
  size: 46,
  from: T.title + 0.3,
  until: DUR + 9,
});

// The site's own action, drawn rather than screenshotted.
const pillLine = node("line", wall, {
  left: "0",
  top: "984px",
  overflow: "hidden",
  padding: "6px 6px 6px 0",
});
const pill = node("pill", pillLine);
const glyph = node("glyph", pill);
const arrow = node("arrow", glyph);
node("tray", glyph);
const tick = node("tick", glyph);
pill.append("Save offline");

const statusLine = node("line", wall, {
  left: "656px",
  top: "500px",
  overflow: "hidden",
});
const status = node("status mono", statusLine);
node("dot", status);
status.append("Offline");

// ── poses ──

const REST = { x: 0, y: 0, z: 0, ry: 0, rx: 0, rz: 0 };
const mixPose = (a, c, k) => {
  const out = {};
  for (const key of Object.keys(REST)) {
    out[key] = lerp(a[key] ?? 0, c[key] ?? 0, k);
  }
  return out;
};
const slide = (u) => 1 - (1 - u) ** 1.7; // arrives with a little speed left

/** A volume leaves `from`, comes forward off its ledge and settles at `to`. */
function hop(t, start, land, from, to) {
  const k = seg(t, start, land);
  if (k <= 0) {
    return from;
  }
  const out = mixPose(from, to, ease.inOutCubic(seg(k, 0.12, 0.92)));
  const lift = Math.sin(Math.PI * k) ** 0.7;
  out.z += 190 * lift;
  out.rx += -9 * lift;
  out.ry += -24 * lift;
  return out;
}

function heroPose(t) {
  const back = seg(t, T.heroReturn, T.heroReturn + BEAT);
  if (back > 0) {
    return {
      x: HERO_END_X,
      y: ledgeC.y - 620 * (1 - ease.inQuad(back)),
      z: 40,
      ry: -80,
    };
  }
  const turnK = snap(seg(t, T.heroTurn, T.heroTurn + 0.85));
  return {
    x: lerp(156, HERO_X, turnK),
    y: -400 * (1 - ease.inQuad(seg(t, 0, T.heroLand))),
    z: lerp(70, 0, turnK),
    ry: lerp(-78, 0, turnK),
  };
}

function shelved(t, slotX, lands, next) {
  // The volume to the right knocks this one as it lands.
  const knock = next === undefined ? 0 : pulse(t, next, 0.11);
  return { ...REST, x: slotX, rz: -1.3 * knock * (t >= lands ? 1 : 0) };
}

function domainPose(t, i) {
  const lands = DOMAIN_LANDS[i];
  const home = shelved(t, ledgeA.slots[i], lands, DOMAIN_LANDS[i + 1]);
  home.y = ledgeA.y;
  if (t < lands - 0.62) {
    return null;
  }
  const k = slide(seg(t, lands - 0.62, lands));
  const p = {
    ...home,
    x: home.x + 250 * (1 - k),
    y: home.y - 70 * (1 - k) ** 2,
    z: 230 * (1 - k),
    ry: -62 * (1 - k),
    rz: home.rz + 9 * (1 - k),
  };
  if (i === SAVED_I) {
    const to = { ...REST, x: ledgeC.slots[1], y: ledgeC.y };
    return hop(t, T.picks[1], T.shelved[1], p, to);
  }
  if (i !== OPENED_I) {
    return p;
  }
  // The one volume the film takes down, opens, marks and puts back.
  // Cover to the viewer, leaning back a little as if on a stand.
  const lectern = { x: 842, y: -448, z: 60, ry: -90, rx: 0, rz: -7 };
  const tip = ease.outCubic(seg(t, T.pull, T.pull + 0.3));
  const out = ease.inOutCubic(seg(t, T.pull + 0.22, T.open - 0.2));
  const back = ease.inOutCubic(seg(t, T.close + 0.34, T.home));
  const away = out * (1 - back);
  const q = mixPose(p, lectern, away);
  const leaving = tip * (1 - out) + Math.sin(Math.PI * back) * 0.6;
  q.rx += -9 * leaving;
  q.z += 60 * leaving + 150 * Math.sin(Math.PI * away) * (back > 0 ? 1 : 0.4);
  const shut = ease.inOutCubic(seg(t, T.close, T.close + 0.42));
  q.open = ease.inOutCubic(seg(t, T.open, T.open + 0.9)) * (1 - shut);
  q.flips = T.leaves.map(
    (at, n) =>
      ease.inOutCubic(seg(t, at, at + 0.62)) *
      (1 - ease.inOutCubic(seg(t, T.close - 0.12 + n * 0.03, T.close + 0.3)))
  );
  q.mark = glide(seg(t, T.mark, T.mark + 0.45));
  const to = { ...REST, x: ledgeC.slots[2], y: ledgeC.y };
  const hopped = hop(t, T.picks[2], T.shelved[2], q, to);
  return { ...hopped, open: q.open, flips: q.flips, mark: q.mark };
}

// The first issue falls the whole way down the page from the domain shelf, and
// the camera goes down with it, so the move to the archive has a subject. It
// falls clear in front of the domain row: any nearer the wall and it would pass
// through the volumes standing there.
const CARRY = {
  above: -330,
  aside: 250,
  forward: 380,
  from: b(25),
  to: ISSUE_LANDS[0],
};
function carriedPose(t) {
  const k = seg(t, CARRY.from, CARRY.to);
  if (k <= 0) {
    return null;
  }
  const rest = ledgeB.y - tween(CARRY.to, CAMERA)[1];
  // Like the domain volumes, it comes in from the right and turns to its slot.
  const away = 1 - ease.inOutCubic(seg(t, CARRY.to - 0.6, CARRY.to));
  return {
    ...REST,
    x: ledgeB.slots[0] + CARRY.aside * away,
    y: tween(t, CAMERA)[1] + lerp(CARRY.above, rest, k ** 1.15),
    z: CARRY.forward * away,
    ry: -32 * away,
  };
}

function issuePose(t, i) {
  const lands = ISSUE_LANDS[i];
  if (i === 0 && t < lands) {
    return carriedPose(t);
  }
  if (t < lands - 0.34) {
    return null;
  }
  const home = shelved(t, ledgeB.slots[i], lands, ISSUE_LANDS[i + 1]);
  home.y = ledgeB.y - 230 * (1 - ease.inQuad(seg(t, lands - 0.34, lands)));
  if (i !== SAVED_ISSUE) {
    return home;
  }
  const to = { ...REST, x: ledgeC.slots[0], y: ledgeC.y };
  return hop(t, T.picks[0], T.shelved[0], home, to);
}

// What the camera can see, with room to spare, as a box on the page. A volume
// outside it is taken out of the document for that frame. Headless Chrome was
// seen to drop faces of volumes in view (a spine drawn as a hole) when every
// volume in the film kept its layers alive, and which faces it dropped depended
// on the frames drawn before, so the determinism check failed.
function viewBox(aimX, aimY, scale) {
  const atWall = FOCAL / (FOCAL / scale + AIM_Z - WALL);
  return {
    halfH: (H / 2 / (U * atWall)) * 1.3 + 150,
    halfW: (W / 2 / (U * atWall)) * 1.3 + 300,
    x: aimX,
    y: aimY,
  };
}
// ?cull=off draws every volume in every frame, to check the box is wide enough.
const CULL = DIR === "a" && QUERY.get("cull") !== "off";
function inView(book, p, view) {
  const { h } = book.spec;
  return (
    Math.abs(p.x - view.x) < view.halfW + 320 &&
    p.y + 60 > view.y - view.halfH &&
    p.y - h - 80 < view.y + view.halfH
  );
}

function place(book, pose3d, shade = 1, view = null) {
  const p = pose3d && (!view || inView(book, pose3d, view)) ? pose3d : null;
  if (!p) {
    book.root.style.display = "none";
    book.cast.style.display = "none";
    return;
  }
  book.root.style.display = "";
  pose(book, p);
  const { width, height } = silhouette(book, p);
  const reach = Math.max(0, p.z) + 46;
  const drift = 10 + reach * 0.11;
  Object.assign(book.cast.style, {
    display: "",
    left: px(p.x - width / 2 + drift - (p.open ?? 0) * book.spec.w),
    top: px(p.y - height + drift * 0.6),
    width: px(width + (p.open ?? 0) * book.spec.w),
    height: px(height),
    filter: DIR === "c" ? "none" : `blur(${(9 + reach * 0.06).toFixed(2)}px)`,
    opacity: ((0.36 * shade) / (1 + reach / 300)).toFixed(3),
  });
}

// ── camera ──

const soft = ease.inOutSine;
// [aim x, aim y, scale, yaw, pitch]; the easing on a key shapes the move to it.
const CAMERA = [
  [0, [352, -212, 1.86, -11, 4]],
  [T.heroTurn, [358, -214, 1.92, -9, 4], soft],
  [b(5), [200, -200, 1.74, -5, 5]],
  [b(11.6), [200, -200, 1.74, 3, 5], soft],
  [b(13.6), [530, -66, 1.34, 7, 6]],
  [b(16.2), [538, -70, 1.37, 8, 6], soft],
  [b(18.6), [512, -652, 1.7, 6, 7]],
  [b(24.6), [520, -656, 1.76, 9, 7], soft],
  [b(27.2), [430, 470, 1.8, -7, 4]],
  [b(34), [440, 474, 1.86, -9, 4], soft],
  [b(36.6), [550, 750, 1.5, 4, 4]],
  [b(42), [556, 754, 1.54, 6, 4], soft],
  [b(44.6), [580, 800, 1.54, 2, 3]],
  [DUR, [583, 802, 1.57, 1, 3], soft],
];
// While the row fills, the camera walks right with each landing.
const ROW_WALK = ledgeA.slots.map((x, i) => [
  DOMAIN_LANDS[i],
  i === 0 ? 0 : x - ledgeA.slots[i - 1],
]);
const rowWalk = (t) =>
  ROW_WALK.reduce(
    (sum, [at, step]) => sum + step * soft(seg(t, at - 1.0, at + 0.35)),
    0
  );
const DIRECTION_CAMERA = {
  b: [470, -236, 1.72, 26, -3],
  c: [560, -150, 1.16, 34, 30],
};

function camera(t) {
  if (DIRECTION_CAMERA[DIR]) {
    return DIRECTION_CAMERA[DIR];
  }
  const [x, y, scale, yaw, pitch] = tween(t, CAMERA);
  // The walk is undone as the camera pulls out to show the whole row.
  const walking = 1 - ease.inOutCubic(seg(t, b(11.6), b(13.6)));
  return [x + rowWalk(t) * walking * 0.72, y, scale, yaw, pitch];
}

// ── frame ──

const HITS = [T.heroLand, T.heroReturn + BEAT];

window.DUR = DUR;
window.render = (t) => {
  const [aimX, aimY, scale, yaw, pitch] = camera(t);
  const [shakeX, shakeY] = shake(t, HITS, 7 * U, 0.16);
  world.style.transform = `translate3d(${W / 2 + shakeX}px,${H / 2 + shakeY}px,0) scale3d(${U},${U},${U}) translateZ(${FOCAL - FOCAL / scale}px) rotateX(${-pitch}deg) rotateY(${-yaw}deg) translate3d(${-aimX}px,${-aimY}px,${-AIM_Z}px)`;

  // See `.face` in film.css: a value that is different for every frame.
  world.style.setProperty("--tick", (t / 1000).toFixed(6));
  const view = CULL ? viewBox(aimX, aimY, scale) : null;
  place(hero, heroPose(t), 1, view);
  domains.forEach((book, i) => {
    place(book, domainPose(t, i), 1, view);
  });
  // Offline, the archive goes faint behind a veil of paper, and by the end
  // card it is gone. Its shadows on the wall fade with it.
  const gone =
    ease.inOutCubic(seg(t, T.offline, T.offline + 0.7)) * 0.8 +
    ease.inOutCubic(seg(t, b(42.2), b(43.6))) * 0.2;
  const veiled = DIR === "a" ? gone : 0;
  veil.style.opacity = veiled;
  archiveCast.style.opacity = LEDGE_CAST * (1 - veiled);
  issues.forEach((book, i) => {
    const kept = i === SAVED_ISSUE;
    // Behind a veil that has gone solid there is nothing left to draw.
    const p = kept || veiled < 1 ? issuePose(t, i) : null;
    place(book, p, kept ? 1 : 1 - veiled, view);
  });

  for (const item of captions) {
    setCaption(item, t);
  }
  setCaption(endStrap, t);

  // The opened page: reading progress, then the line that gets marked.
  const read = seg(t, b(21.4), b(23.4));
  live.progress.style.width = `${ease.inOutSine(read) * 100}%`;
  live.lit.forEach((span, i) => {
    const at = b(21.7) + i * 0.3;
    span.style.backgroundSize = `${ease.inOutCubic(seg(t, at, at + 0.34)) * 100}% 100%`;
  });

  // "Save offline": slides in under the caption, is pressed, then the archive
  // ledge goes faint while the reader's shelf stays.
  const pillIn = snap(seg(t, b(36.5), b(36.5) + 0.5));
  const pillOut = ease.inCubic(seg(t, b(42.2), b(42.2) + 0.24));
  const press = pulse(t, T.save, 0.1);
  pill.style.transform = `translateY(${(1 - pillIn) * 120 - pillOut * 120}%) scale(${1 - 0.07 * press})`;
  pill.style.visibility = pillIn === 0 || pillOut === 1 ? "hidden" : "visible";
  const saved = t >= T.save + 0.04;
  arrow.style.opacity = saved ? 0 : 1;
  tick.style.opacity = saved ? 1 : 0;

  const statusIn = snap(seg(t, T.offline + 0.1, T.offline + 0.6));
  status.style.transform = `translateY(${(1 - statusIn) * 120 - pillOut * 120}%)`;
  status.style.visibility =
    statusIn === 0 || pillOut === 1 ? "hidden" : "visible";
};

window.render(0);
window.READY = true;
