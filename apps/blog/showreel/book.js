// A hardcover volume built from CSS 3D planes. Nothing here keeps time: a book
// is created once, and every frame `pose()` writes the styles for one instant.
//
// Local frame, in stage units: x runs through the thickness (front cover at
// +x), y is up at negative values with the foot of the book at 0, z runs along
// the cover width with the spine at +z. Shelved spine-out the book is unturned;
// turning it -90 degrees about y brings the front cover round to the viewer.

const BOARD = 3; // thickness of a cover board
const SQUARE = 8; // how far the boards overhang the page block
const LEAVES = 3;

const rad = (deg) => (deg * Math.PI) / 180;
const clamp01 = (x) => Math.min(1, Math.max(0, x));

const LIGHT = (() => {
  const v = [-0.45, -0.55, 0.7];
  const n = Math.hypot(...v);
  return v.map((x) => x / n);
})();

function turn([x, y, z], { ry = 0, rx = 0, rz = 0 }) {
  let c = Math.cos(rad(rz));
  let s = Math.sin(rad(rz));
  [x, y] = [x * c - y * s, x * s + y * c];
  c = Math.cos(rad(rx));
  s = Math.sin(rad(rx));
  [y, z] = [y * c - z * s, y * s + z * c];
  c = Math.cos(rad(ry));
  s = Math.sin(rad(ry));
  [x, z] = [x * c + z * s, -x * s + z * c];
  return [x, y, z];
}

/** How much shadow a surface with this world normal takes: 0 lit, ~0.45 dark. */
function shadow(normal) {
  const lit =
    0.5 +
    0.5 * (normal[0] * LIGHT[0] + normal[1] * LIGHT[1] + normal[2] * LIGHT[2]);
  return (1 - clamp01(lit)) ** 1.5 * 0.7;
}

function node(className, parent) {
  const element = document.createElement("div");
  element.className = className;
  parent?.appendChild(element);
  return element;
}

function face(parent, className, width, height, transform, normal) {
  const element = node(`face ${className}`, parent);
  Object.assign(element.style, {
    width: `${width}px`,
    height: `${height}px`,
    left: `${-width / 2}px`,
    top: `${-height / 2}px`,
    transform,
  });
  const shade = node("shade", element);
  return { element, shade, normal, last: -1 };
}

let ruler;
/** Width of `content` set at 1px in the given face, for fitting titles. */
function widthAt1px(content, font) {
  if (!ruler) {
    ruler = document.createElement("span");
    ruler.style.cssText =
      "position:absolute;left:-9999px;top:0;visibility:hidden;white-space:nowrap;font-size:100px";
    document.body.appendChild(ruler);
  }
  Object.assign(ruler.style, {
    fontFamily: font.family,
    fontWeight: font.weight,
    fontVariationSettings: `"opsz" ${font.opsz}`,
    letterSpacing: font.tracking,
  });
  ruler.textContent = content;
  return ruler.getBoundingClientRect().width / 100;
}

function text(parent, className, content, css) {
  const element = node(className, parent);
  element.textContent = content;
  if (css) {
    Object.assign(element.style, css);
  }
  return element;
}

const SPINE = { family: "Fraunces", weight: 500, opsz: 40, tracking: "0.01em" };
const COVER = {
  family: "Fraunces",
  weight: 500,
  opsz: 144,
  tracking: "-0.02em",
};

function dressSpine(spine, { d, h, title, label, numeral }) {
  const top = 54;
  const foot = 50;
  node("foil rule", spine).style.top = `${top}px`;
  node("foil rule", spine).style.top = `${h - foot}px`;
  node("foil mark", spine).style.top = `${h - foot + 16}px`;
  if (label) {
    const size = Math.min(11, (d - 10) / (label.length * 0.62));
    text(spine, "foil mono spine-label", label, {
      top: `${top - 30}px`,
      fontSize: `${size}px`,
    });
  }
  if (numeral) {
    const band = node("band", spine);
    band.style.top = `${h * 0.36}px`;
    band.style.height = "50px";
    text(band, "numeral", numeral, { fontSize: `${Math.min(19, d * 0.52)}px` });
    return;
  }
  const length = h - top - foot - 28;
  const size = Math.min(d * 0.4, 25, length / widthAt1px(title, SPINE));
  text(spine, "foil spine-title", title, {
    width: `${length}px`,
    height: `${d}px`,
    left: `${(d - length) / 2}px`,
    top: `${top + 14 + (length - d) / 2}px`,
    fontSize: `${size}px`,
  });
}

function dressCover(cover, { w, title, eyebrow, strap }) {
  node("foil frame", cover);
  text(cover, "foil mono cover-eyebrow", eyebrow);
  const room = w - 60;
  const words = title.split(" ");
  const widest = Math.max(...words.map((word) => widthAt1px(word, COVER)));
  const size = Math.min(46, room / widest);
  text(cover, "foil cover-title", title, { fontSize: `${size}px` });
  if (strap) {
    text(cover, "foil cover-strap", strap);
  }
  text(cover, "foil mono cover-foot", "www.howard86.com");
}

/**
 * spec: { w, h, d, cloth, title, label?, numeral?, eyebrow, strap?, pages? }
 * `pages` (optional) builds the opening parts: `{ recto, verso, right }` are
 * functions that fill a page element.
 */
export function makeBook(parent, spec) {
  const { w, h, d } = spec;
  const root = node("b3", parent);
  root.style.setProperty("--cloth", spec.cloth);
  const body = node("grp", root);
  const mid = -h / 2;
  const faces = [];
  const add = (...args) => {
    const made = face(...args);
    faces.push(made);
    return made;
  };

  const spine = add(
    body,
    "cloth spine",
    d,
    h,
    `translate3d(0,${mid}px,${w / 2}px)`,
    [0, 0, 1]
  );
  dressSpine(spine.element, spec);
  add(
    body,
    "cloth",
    w,
    h,
    `translate3d(${-d / 2}px,${mid}px,0) rotateY(-90deg)`,
    [-1, 0, 0]
  );
  // The tops of the back board and of the spine.
  add(
    body,
    "cloth edge",
    BOARD,
    w,
    `translate3d(${-d / 2 + BOARD / 2}px,${-h}px,0) rotateX(90deg)`,
    [0, -1, 0]
  );
  add(
    body,
    "cloth edge",
    d,
    BOARD,
    `translate3d(0,${-h}px,${w / 2 - BOARD / 2}px) rotateX(90deg)`,
    [0, -1, 0]
  );
  // The page block: fore-edge and top.
  const blockD = d - 2 * BOARD;
  add(
    body,
    "paper fore",
    blockD,
    h - 2 * SQUARE,
    `translate3d(0,${mid}px,${-(w / 2 - SQUARE)}px) rotateY(180deg)`,
    [0, 0, -1]
  );
  add(
    body,
    "paper top",
    blockD,
    w - SQUARE,
    `translate3d(0,${-(h - SQUARE)}px,${SQUARE / 2}px) rotateX(90deg)`,
    [0, -1, 0]
  );

  // The front cover, hinged where it meets the spine.
  const lid = node("grp", root);
  const lidFaces = [];
  const addLid = (...args) => {
    const made = face(...args);
    lidFaces.push(made);
    return made;
  };
  const cover = addLid(
    lid,
    "cloth cover",
    w,
    h,
    `translate3d(${d / 2}px,${mid}px,0) rotateY(90deg)`,
    [1, 0, 0]
  );
  dressCover(cover.element, spec);
  addLid(
    lid,
    "cloth edge",
    BOARD,
    w,
    `translate3d(${d / 2 - BOARD / 2}px,${-h}px,0) rotateX(90deg)`,
    [0, -1, 0]
  );

  const book = {
    root,
    spec,
    faces,
    lid,
    lidFaces,
    leaves: [],
    tab: null,
    key: "",
  };

  if (spec.pages) {
    const pageW = w - SQUARE;
    const pageH = h - 2 * SQUARE;
    const pageZ = SQUARE / 2;
    const endpaper = addLid(
      lid,
      "endpaper",
      w,
      h,
      `translate3d(${d / 2 - BOARD}px,${mid}px,0) rotateY(-90deg)`,
      [-1, 0, 0]
    );
    node("endpaper-plate", endpaper.element);
    // The inside of the back board, seen as a rim round the open pages.
    const lining = add(
      body,
      "endpaper",
      w,
      h,
      `translate3d(${-d / 2 + BOARD}px,${mid}px,0) rotateY(90deg)`,
      [1, 0, 0]
    );
    const right = add(
      body,
      "paper page",
      pageW,
      pageH,
      `translate3d(${d / 2 - BOARD - LEAVES - 2}px,${mid}px,${pageZ}px) rotateY(90deg)`,
      [1, 0, 0]
    );
    spec.pages.right(right.element);
    for (let i = 0; i < LEAVES; i += 1) {
      const group = node("grp", root);
      const recto = face(
        group,
        "paper page",
        pageW,
        pageH,
        `translate3d(0,${mid}px,${pageZ}px) rotateY(90deg)`,
        [1, 0, 0]
      );
      const verso = face(
        group,
        "paper page",
        pageW,
        pageH,
        `translate3d(0,${mid}px,${pageZ}px) rotateY(-90deg)`,
        [-1, 0, 0]
      );
      spec.pages.recto(recto.element, i);
      spec.pages.verso(verso.element, i);
      book.leaves.push({ group, faces: [recto, verso] });
    }
    // Everything that only shows when the volume is open. Shut, these planes
    // meet the spine edge-on from behind, and Chrome's depth sort was seen to
    // draw them over it depending on what it had drawn before.
    book.inside = [
      endpaper.element,
      lining.element,
      right.element,
      ...book.leaves.map((leaf) => leaf.group),
    ];
    // The bookmark: two crossed planes, so it reads from the front and the side.
    const tab = node("grp", root);
    const tabH = 74;
    book.tabPlanes = [];
    for (const spin of [90, 0]) {
      const plane = node("face tab", tab);
      book.tabPlanes.push(plane);
      Object.assign(plane.style, {
        width: "20px",
        height: `${tabH}px`,
        left: "-10px",
        top: `${-tabH / 2}px`,
        transform: `rotateY(${spin}deg)`,
      });
    }
    book.tab = tab;
    book.tabH = tabH;
  }
  return book;
}

function shadeFaces(list, rotation, extra = 0) {
  for (const item of list) {
    let { normal } = item;
    if (extra) {
      normal = turn(normal, { ry: extra });
    }
    const value = Math.round(shadow(turn(normal, rotation)) * 200) / 200;
    if (value !== item.last) {
      item.shade.style.opacity = value;
      item.last = value;
    }
  }
}

/**
 * Write one instant. pose: { x, y, z, ry, rx, rz, open, flips: [0..1], mark }
 * `open` and each flip run 0 (shut) to 1 (lying flat on the left).
 */
export function pose(book, p) {
  const { w, h, d } = book.spec;
  const { x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, open = 0 } = p;
  const key = [x, y, z, ry, rx, rz, open, p.mark ?? 0, ...(p.flips ?? [])]
    .map((v) => v.toFixed(3))
    .join(",");
  if (key === book.key) {
    return;
  }
  book.key = key;
  book.root.style.transform = `translate3d(${x}px,${y}px,${z - w / 2}px) rotateY(${ry}deg) rotateX(${rx}deg) rotateZ(${rz}deg)`;
  const rotation = { ry, rx, rz };
  shadeFaces(book.faces, rotation);
  const swing = -180 * open;
  book.lid.style.transform = `translate3d(${d / 2}px,0,${w / 2}px) rotateY(${swing}deg) translate3d(${-d / 2}px,0,${-w / 2}px)`;
  shadeFaces(book.lidFaces, rotation, swing);
  const closed = open === 0 && !p.flips?.some((k) => k > 0);
  for (const element of book.inside ?? []) {
    element.style.display = closed ? "none" : "";
  }
  book.leaves.forEach((leaf, i) => {
    const k = p.flips?.[i] ?? 0;
    // Shut, a leaf lies under the cover; turned, it lies on top of the cover.
    const under = d / 2 - BOARD - (i + 1);
    const flat = d / 2 + BOARD + (i + 1);
    const hinge = under + (flat - under) * k;
    const angle = -180 * k;
    leaf.group.style.transform = `translate3d(${hinge}px,0,${w / 2}px) rotateY(${angle}deg) translate3d(0,0,${-w / 2}px)`;
    shadeFaces(leaf.faces, rotation, angle);
  });
  if (book.tab) {
    const mark = p.mark ?? 0;
    const rise = (1 - mark) * 120;
    book.tab.style.transform = `translate3d(${d / 2 - BOARD - LEAVES - 1}px,${-(h - SQUARE) - 20 + book.tabH / 2 - rise}px,${-w * 0.22}px)`;
    for (const plane of book.tabPlanes) {
      plane.style.opacity = clamp01(mark * 4);
    }
  }
}

/** The book's outline as seen from the front, for the shadow it throws. */
export function silhouette(book, p) {
  const { w, h, d } = book.spec;
  const turnY = rad(p.ry ?? 0);
  return {
    width: Math.abs(d * Math.cos(turnY)) + Math.abs(w * Math.sin(turnY)),
    height: h,
  };
}
