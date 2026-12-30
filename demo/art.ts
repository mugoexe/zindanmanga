import sharp from "sharp";

// Demo görselleri burada koddan çizilir: hazır resim, telifli karakter yok.

export type Scene =
  | "salt"
  | "ferry"
  | "orbit"
  | "ledger"
  | "stairs"
  | "barber"
  | "wind"
  | "cats"
  | "neon"
  | "rain"
  | "crane"
  | "gate";

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= max) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else lines.push(word);
  }
  return lines;
}

/** Aynı sahne hep aynı çizilsin diye tohumlu sayı üreteci. */
function random(seed: number) {
  let state = seed * 9301 + 49297;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

const stars = (w: number, h: number, count: number, seed: number) => {
  const next = random(seed);
  return Array.from(
    { length: count },
    () =>
      `<circle cx="${next() * w}" cy="${next() * h}" r="${0.8 + next() * 2.2}" fill="#fff" opacity="${0.3 + next() * 0.7}"/>`,
  ).join("");
};

const person = (x: number, y: number, s: number, fill: string) =>
  `<g transform="translate(${x} ${y}) scale(${s})" fill="${fill}"><circle cx="0" cy="-88" r="14"/><path d="M-6-74h12c14 2 18 12 20 30l5 44h-20l-3 0h-16l-3 0h-20l5-44c2-18 6-28 20-30z"/><path d="M-14 0h11v36h-11zM3 0h11v36H3z"/></g>`;

const cat = (x: number, y: number, s: number, fill: string, eye: string) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M34-6c30-4 34-44 18-58" stroke="${fill}" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M-32 0c-4-40 8-58 32-58s38 18 34 58z" fill="${fill}"/><path d="M-26-60l-6-34 20 14h22l20-14-6 34c0 18-12 26-25 26s-25-8-25-26z" fill="${fill}"/><circle cx="-10" cy="-60" r="4.5" fill="${eye}"/><circle cx="12" cy="-60" r="4.5" fill="${eye}"/><path d="M-3-51h7l-3.500 4z" fill="#e88"/></g>`;

function skyline(w: number, base: number, fill: string, lit: string, seed = 3) {
  const next = random(seed);
  let out = "";
  for (let x = -10; x < w;) {
    const bw = 60 + next() * 70;
    const bh = 120 + next() * 260;
    out += `<rect x="${x}" y="${base - bh}" width="${bw}" height="${bh}" fill="${fill}"/>`;
    for (let wy = base - bh + 18; wy < base - 20; wy += 34) {
      for (let wx = x + 12; wx < x + bw - 16; wx += 24) {
        if (next() > 0.55)
          out += `<rect x="${wx}" y="${wy}" width="10" height="15" fill="${lit}" opacity="${0.5 + next() * 0.5}"/>`;
      }
    }
    x += bw + 4;
  }
  return out;
}

const hills = (w: number, y: number, h: number, fill: string, k: number) =>
  `<path d="M0 ${y} Q ${w * 0.2} ${y - 110 * k} ${w * 0.42} ${y - 20} T ${w * 0.78} ${y - 50 * k} T ${w} ${y - 20} V ${h} H 0 Z" fill="${fill}"/>`;

const paperCrane = (x: number, y: number, s: number, a: string, b: string) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0L-90-60L-20 20z" fill="${a}"/><path d="M0 0L90-74L22 22z" fill="${b}"/><path d="M-20 20L0 0L22 22L0 60z" fill="${a}"/><path d="M22 22L84 30L70 12z" fill="${b}"/><path d="M-20 20L-96 44L0 60z" fill="${b}"/></g>`;

const sky = (id: string, stops: string[]) =>
  `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map((color, index) => `<stop offset="${index / (stops.length - 1)}" stop-color="${color}"/>`).join("")}</linearGradient></defs><rect width="100%" height="100%" fill="url(#${id})"/>`;

/** Sahnenin zemini ve öğeleri. `shot` aynı sahnenin farklı karelerini verir. */
function draw(scene: Scene, w: number, h: number, shot = 0): string {
  const id = `g${scene}${shot}${Math.round(w)}${Math.round(h)}`;
  const ground = h * 0.78;
  const shift = [0.5, 0.32, 0.68, 0.42, 0.6][shot % 5]! * w;
  const size = [1, 1.7, 0.8, 1.35, 1.1][shot % 5]!;
  switch (scene) {
    case "salt":
      return `${sky(id, ["#f7b267", "#f4845f", "#f9e0c7"])}<circle cx="${w * 0.72}" cy="${h * 0.24}" r="${w * 0.11}" fill="#fff3d6"/>${hills(w, ground, h, "#fdf6ec", 0.4)}${hills(w, ground + h * 0.08, h, "#efe0cf", 0.2)}<rect x="${shift - 46 * size}" y="${ground - 190 * size}" width="${92 * size}" height="${190 * size}" rx="${46 * size}" fill="#23395b"/><rect x="${shift - 34 * size}" y="${ground - 176 * size}" width="${68 * size}" height="${176 * size}" rx="${34 * size}" fill="#406e8e"/><circle cx="${shift + 20 * size}" cy="${ground - 86 * size}" r="${6 * size}" fill="#ffd166"/>${person(w * 0.24, ground + h * 0.07, 0.8 * size, "#3d2c2e")}`;
    case "ferry":
      return `${sky(id, ["#0b1d3a", "#27496d", "#c9738a"])}${stars(w, h * 0.45, 60, 11)}<circle cx="${w * 0.24}" cy="${h * 0.2}" r="${w * 0.07}" fill="#f6e7c1"/>${skyline(w, ground - 30, "#12253f", "#ffd37a", 5)}<rect y="${ground - 34}" width="${w}" height="${h}" fill="#0f2c4a"/><g transform="translate(${shift} ${ground + 40}) scale(${size * 1.3})"><path d="M-170 0h340l-34 60h-272z" fill="#f4f1ea"/><rect x="-120" y="-46" width="230" height="46" fill="#e9e2d2"/><rect x="-80" y="-84" width="150" height="38" fill="#f4f1ea"/><rect x="-6" y="-134" width="34" height="50" fill="#d1495b"/>${[-100, -60, -20, 20, 60].map((x) => `<rect x="${x}" y="-34" width="24" height="20" fill="#ffd37a"/>`).join("")}</g>${[0, 1, 2, 3].map((i) => `<path d="M0 ${ground + 130 + i * 40}q${w / 8}-16 ${w / 4} 0t${w / 4} 0t${w / 4} 0t${w / 4} 0" stroke="#5f8fb4" stroke-width="3" fill="none" opacity=".5"/>`).join("")}`;
    case "orbit":
      return `${sky(id, ["#05060f", "#10163a", "#2b1b4d"])}${stars(w, h, 170, 7)}<circle cx="${w * 0.5}" cy="${h * 1.02}" r="${w * 0.62}" fill="#b5532a"/><circle cx="${w * 0.42}" cy="${h * 1.06}" r="${w * 0.6}" fill="#8f3b1e" opacity=".7"/><g transform="translate(${shift} ${h * 0.36}) rotate(${-18 + shot * 9}) scale(${size * 1.2})"><ellipse rx="180" ry="52" fill="none" stroke="#b8c4d6" stroke-width="20"/><ellipse rx="180" ry="52" fill="none" stroke="#c96f3b" stroke-width="5" stroke-dasharray="26 38"/><rect x="-26" y="-70" width="52" height="140" rx="20" fill="#dfe7f2"/><rect x="-12" y="-44" width="24" height="16" fill="#6fd3ff"/><rect x="-12" y="-14" width="24" height="16" fill="#ffd166"/></g>`;
    case "ledger":
      return `${sky(id, ["#2b2d2f", "#4a3f35", "#8a6d4d"])}${stars(w, h, 50, 21)}<g transform="translate(${shift} ${h * 0.56}) rotate(-8) scale(${size * 1.25})"><rect x="-130" y="-170" width="260" height="340" rx="10" fill="#5b2333"/><rect x="-112" y="-156" width="232" height="312" fill="#f3e9d2"/>${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="-88" y="${-120 + i * 40}" width="${180 - (i % 3) * 38}" height="7" fill="#7a6a58" opacity=".6"/>`).join("")}<path d="M20 156l100-98v98z" fill="#1f1f1f"/><path d="M34 156l70-70 16 10v60z" fill="#e4572e" opacity=".85"/></g>`;
    case "stairs":
      return `${sky(id, ["#0a0a0d", "#17181f", "#2c2f3a"])}${[0, 1, 2, 3, 4, 5, 6].map((i) => `<rect x="${w * 0.1 + i * w * 0.055}" y="${h * 0.34 + i * h * 0.085}" width="${w * 0.8 - i * w * 0.11}" height="${h * 0.085}" fill="hsl(230 12% ${26 - i * 3}%)"/>`).join("")}<circle cx="${shift}" cy="${h * 0.2}" r="${w * 0.05}" fill="#ffe9a8"/><circle cx="${shift}" cy="${h * 0.2}" r="${w * 0.17}" fill="#ffe9a8" opacity=".13"/><rect x="${shift - 2}" width="4" height="${h * 0.16}" fill="#555"/>`;
    case "barber":
      return `${sky(id, ["#9ad1d4", "#f6ead7"])}<rect x="${w * 0.08}" y="${h * 0.3}" width="${w * 0.84}" height="${h * 0.5}" fill="#c8553d"/><rect x="${w * 0.08}" y="${h * 0.3}" width="${w * 0.84}" height="${h * 0.09}" fill="#f28f3b"/><rect x="${w * 0.16}" y="${h * 0.45}" width="${w * 0.4}" height="${h * 0.27}" fill="#dff3f5"/><rect x="${w * 0.64}" y="${h * 0.45}" width="${w * 0.2}" height="${h * 0.35}" fill="#588b8b"/><g transform="translate(${w * 0.6} ${h * 0.44})"><rect width="22" height="150" rx="11" fill="#fff"/>${[0, 1, 2, 3].map((i) => `<path d="M0 ${20 + i * 34}l22-16v14l-22 16z" fill="${i % 2 ? "#3a6ea5" : "#d1495b"}"/>`).join("")}</g><rect y="${h * 0.8}" width="${w}" height="${h}" fill="#6b705c"/>${person(shift * 0.8, h * 0.83, 1.1 * size, "#2f3e46")}${cat(w * 0.82, h * 0.87, 0.8, "#f4f1de", "#333")}`;
    case "wind":
      return `${sky(id, ["#6ec6ca", "#cdeac0", "#fef9ef"])}${hills(w, ground, h, "#74a57f", 1.2)}${hills(w, ground + h * 0.08, h, "#4f7f5c", 0.6)}<path d="M${shift - 40} ${ground - 10}l20-250h40l20 250z" fill="#fff"/><path d="M${shift - 30} ${ground - 258}h60l-30-46z" fill="#d1495b"/>${[0, 1, 2, 3, 4].map((i) => `<g transform="translate(${w * (0.12 + i * 0.18)} ${h * (0.16 + (i % 3) * 0.09)}) rotate(${-14 + i * 9})"><rect width="76" height="50" rx="4" fill="#fffdf5"/><path d="M0 0l38 28 38-28" fill="none" stroke="#c9b79c" stroke-width="4"/></g>`).join("")}`;
    case "cats":
      return `${sky(id, ["#2d3561", "#c05c7e", "#ffb26b"])}<circle cx="${w * 0.7}" cy="${h * 0.26}" r="${w * 0.13}" fill="#ffe8c2"/>${skyline(w, ground, "#3b2a4a", "#ffcf6f", 9 + shot)}<path d="M0 ${ground + 20}L${w * 0.5} ${ground - 70}L${w} ${ground + 20}V${h}H0z" fill="#7d3c4d"/>${cat(shift * 0.8, ground - 12, 1.7 * size, "#22223b", "#ffd166")}${cat(shift * 0.8 + 170 * size, ground + 8, 1.3 * size, "#f2a65a", "#20301f")}`;
    case "neon":
      return `${sky(id, ["#0d0221", "#3a0ca3", "#0f4c81"])}${skyline(w, ground, "#130b2e", "#ff4fd8", 13 + shot)}<rect y="${ground}" width="${w}" height="${h}" fill="#071a2f"/><g transform="translate(${shift} ${ground + 30}) scale(${size * 1.2})"><path d="M-120 0h240l-30 42h-180z" fill="#f72585"/></g>${person(shift, ground + 12, size, "#05010f")}<path d="M${shift + 20} ${ground - 60}q${w * 0.22}-90 ${w * 0.26} 150" stroke="#4cc9f0" stroke-width="3" fill="none"/><g transform="translate(${shift + w * 0.26} ${ground + 120})"><path d="M0 0q34-28 72 0q-38 28-72 0z" fill="#4cc9f0"/><path d="M68 0l28-18v36z" fill="#4cc9f0"/></g>`;
    case "rain": {
      const next = random(17 + shot);
      return `${sky(id, ["#52616b", "#8fa3ad", "#c9d6df"])}${skyline(w, ground, "#6c7a85", "#f7e3af", 19)}<rect y="${ground}" width="${w}" height="${h}" fill="#4b5a63"/><path d="M${w * 0.16} ${ground - 230}h${w * 0.68}v22h-${w * 0.68}z" fill="#d1495b"/><rect x="${w * 0.2}" y="${ground - 210}" width="10" height="215" fill="#333"/><rect x="${w * 0.78}" y="${ground - 210}" width="10" height="215" fill="#333"/>${person(w * 0.4, ground - 28, 1.25 * size, "#1f3044")}${person(w * 0.62, ground - 28, 1.15 * size, "#7b2d43")}${Array.from(
        { length: 90 },
        () => {
          const x = next() * w;
          const y = next() * h;
          return `<path d="M${x} ${y}l-7 26" stroke="#eef6fb" stroke-width="2" opacity=".55"/>`;
        },
      ).join("")}`;
    }
    case "crane":
      return `${sky(id, ["#f7f7f7", "#dcdcdc"])}${hills(w, ground, h, "#a7a7a7", 1.4)}${hills(w, ground + h * 0.07, h, "#5c5c5c", 0.7)}<circle cx="${w * 0.76}" cy="${h * 0.2}" r="${w * 0.1}" fill="none" stroke="#222" stroke-width="5"/>${paperCrane(shift, h * 0.4, size * 1.7, "#ffffff", "#2b2b2b")}${paperCrane(w * 0.2, h * 0.18, 0.5, "#fff", "#444")}${person(w * 0.3, ground + h * 0.05, 1.1 * size, "#111")}`;
    case "gate":
      return `${sky(id, ["#0b3d3a", "#2a9d8f", "#e9d8a6"])}${hills(w, ground - h * 0.12, h, "#1d6f68", 2)}${hills(w, ground, h, "#134e4a", 1)}<g transform="translate(${shift} ${ground + 20}) scale(${size * 1.3})"><rect x="-110" y="-210" width="26" height="210" fill="#7f1d1d"/><rect x="84" y="-210" width="26" height="210" fill="#7f1d1d"/><path d="M-160-226q160-34 320 0l-14 30h-292z" fill="#94d2bd"/><rect x="-126" y="-182" width="252" height="16" fill="#991b1b"/><circle cy="-90" r="46" fill="#94d2bd" opacity=".45"/><circle cy="-90" r="26" fill="#e9fff7" opacity=".8"/></g>${person(w * 0.2, ground + h * 0.08, size, "#0a1f1e")}`;
  }
}

const svg = (w: number, h: number, body: string) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Noto Sans, DejaVu Sans, sans-serif">${body}</svg>`,
  );

export function cover(
  scene: Scene,
  title: string,
  author: string,
): Promise<Buffer> {
  const lines = wrap(title.toLocaleUpperCase("tr"), 13);
  return sharp(
    svg(
      800,
      1200,
      `${draw(scene, 800, 1200)}<defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".62"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient></defs><rect width="800" height="520" fill="url(#shade)"/>${lines.map((line, index) => `<text x="400" y="${150 + index * 92}" text-anchor="middle" font-size="80" font-weight="800" fill="#fff" letter-spacing="2">${escape(line)}</text>`).join("")}<text x="400" y="1140" text-anchor="middle" font-size="34" font-weight="600" fill="#fff" stroke="#000" stroke-opacity=".5" stroke-width="6" paint-order="stroke">${escape(author)}</text>`,
    ),
  )
    .webp({ quality: 86 })
    .toBuffer();
}

export function avatar(name: string, hue: number): Promise<Buffer> {
  return sharp(
    svg(
      256,
      256,
      `<rect width="256" height="256" fill="hsl(${hue} 45% 38%)"/><circle cx="196" cy="58" r="74" fill="hsl(${hue + 40} 60% 58%)" opacity=".55"/><text x="128" y="172" text-anchor="middle" font-size="126" font-weight="800" fill="#fff">${escape(name.slice(0, 1).toLocaleUpperCase("tr"))}</text>`,
    ),
  )
    .webp()
    .toBuffer();
}

export type Panel = { say?: string; caption?: string };

/** Çizgi bölümün bir sayfası: alt alta kareler, konuşma balonu ve anlatım. */
export function comicPage(
  scene: Scene,
  panels: Panel[],
  options: { width: number; panelHeight: number; first: number },
): Promise<Buffer> {
  const { width: w, panelHeight: ph, first } = options;
  const gap = 26;
  const h = panels.length * (ph + gap) + gap;
  const body = panels
    .map((panel, index) => {
      const y = gap + index * (ph + gap);
      const say = panel.say ? wrap(panel.say, 22) : [];
      const bubble = say.length * 38 + 48;
      const left = (first + index) % 2 === 0;
      const cx = left ? w * 0.33 : w * 0.67;
      const note = panel.caption ? wrap(panel.caption, 46) : [];
      const inner = w - 2 * gap;
      return `<svg x="${gap}" y="${y}" width="${inner}" height="${ph}" viewBox="0 0 ${inner} ${ph}">${draw(scene, inner, ph, first + index)}${
        note.length
          ? `<rect y="${ph - note.length * 36 - 30}" width="${inner}" height="${note.length * 36 + 30}" fill="#111" opacity=".82"/>${note.map((line, i) => `<text x="24" y="${ph - (note.length - i) * 36 + 10}" font-size="27" fill="#fff">${escape(line)}</text>`).join("")}`
          : ""
      }${
        say.length
          ? `<path d="M${cx - 16} ${20 + bubble}l${left ? -20 : 20} 44 l${left ? 48 : -14}-46z" fill="#fff" stroke="#111" stroke-width="4"/><rect x="${cx - 205}" y="24" width="410" height="${bubble}" rx="42" fill="#fff" stroke="#111" stroke-width="4"/>${say.map((line, i) => `<text x="${cx}" y="${70 + i * 38}" text-anchor="middle" font-size="29" font-weight="600" fill="#111">${escape(line)}</text>`).join("")}`
          : ""
      }</svg><rect x="${gap}" y="${y}" width="${inner}" height="${ph}" fill="none" stroke="#111" stroke-width="5"/>`;
    })
    .join("");
  return sharp(
    svg(w, h, `<rect width="100%" height="100%" fill="#fff"/>${body}`),
  )
    .png({ compressionLevel: 8 })
    .toBuffer();
}

export type ProductShape =
  | "poster"
  | "sticker"
  | "bag"
  | "book"
  | "keychain"
  | "bookmark"
  | "fishKeychain"
  | "catKeychain"
  | "catFigures"
  | "stationFigure"
  | "towerFigure";

export function productPhoto(
  shape: ProductShape,
  scene: Scene,
  label: string,
  hue: number,
): Promise<Buffer> {
  const art = (x: number, y: number, w: number, h: number, shot = 0) =>
    `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 800 ${(800 * h) / w}" preserveAspectRatio="xMidYMid slice">${draw(scene, 800, (800 * h) / w, shot)}</svg>`;
  const text = (x: number, y: number, size: number, fill = "#fff") =>
    `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" font-weight="800" fill="${fill}" stroke="#000" stroke-opacity=".35" stroke-width="5" paint-order="stroke">${escape(label)}</text>`;
  const ring = `<circle cx="600" cy="230" r="92" fill="none" stroke="#9aa3ad" stroke-width="22"/><rect x="586" y="316" width="28" height="110" fill="#9aa3ad"/>`;
  const stand = (width: number) =>
    `<ellipse cx="600" cy="1010" rx="${width}" ry="${width * 0.16}" fill="#2b2b33"/><ellipse cx="600" cy="988" rx="${width}" ry="${width * 0.16}" fill="#4a4a57"/>`;
  const shapes: Record<ProductShape, string> = {
    fishKeychain: `${ring}<rect x="586" y="420" width="28" height="110" fill="#9aa3ad"/><path d="M250 660q300-300 560 0q-260 300-560 0z" fill="#4cc9f0" stroke="#fff" stroke-width="18"/><path d="M790 660l170-150v300z" fill="#4895ef" stroke="#fff" stroke-width="18" stroke-linejoin="round"/><path d="M520 550q70 110 0 220M620 530q80 130 0 260" fill="none" stroke="#fff" stroke-width="12" opacity=".65"/><circle cx="390" cy="620" r="30" fill="#fff"/><circle cx="384" cy="620" r="15" fill="#0d0221"/>`,
    catKeychain: `${ring}<circle cx="600" cy="690" r="270" fill="#fff"/><circle cx="600" cy="690" r="244" fill="#ffb26b"/>${cat(590, 850, 3.6, "#22223b", "#ffd166")}`,
    catFigures: `${stand(400)}${cat(400, 985, 5.6, "#22223b", "#ffd166")}${cat(745, 990, 4.4, "#f2a65a", "#20301f")}`,
    stationFigure: `${stand(300)}<rect x="588" y="640" width="24" height="350" fill="#9aa3ad"/><g transform="translate(600 500) rotate(-16)"><ellipse rx="400" ry="118" fill="none" stroke="#b8c4d6" stroke-width="44"/><ellipse rx="400" ry="118" fill="none" stroke="#c96f3b" stroke-width="12" stroke-dasharray="58 84"/><rect x="-62" y="-190" width="124" height="380" rx="50" fill="#dfe7f2"/><rect x="-28" y="-110" width="56" height="38" rx="6" fill="#6fd3ff"/><rect x="-28" y="-40" width="56" height="38" rx="6" fill="#ffd166"/></g>`,
    towerFigure: `${stand(330)}<path d="M450 390h300l50 590H400z" fill="#8d8da0"/><path d="M600 390h150l50 590H600z" fill="#77778c"/><path d="M410 250h80v60h70v-60h80v60h70v-60h80v150H410z" fill="#a3a3b5"/>${[480, 570, 660, 750, 840].map((y, i) => `<path d="M${444 - i * 7} ${y}h${312 + i * 14}" stroke="#5d5d70" stroke-width="8"/>`).join("")}<path d="M535 985V850q0-65 65-65t65 65v135z" fill="#3b3bd6"/><rect x="580" y="530" width="40" height="80" rx="20" fill="#ffd166"/>`,
    poster: `<rect x="300" y="150" width="600" height="900" fill="#fff"/>${art(325, 175, 550, 850)}${text(600, 270, 50)}`,
    sticker: [0, 1, 2, 3, 4]
      .map((i) => {
        const x = [170, 480, 790, 320, 640][i]!;
        const y = [230, 170, 250, 620, 650][i]!;
        return `<g transform="rotate(${-9 + i * 5} ${x + 130} ${y + 150})"><rect x="${x - 14}" y="${y - 14}" width="268" height="328" rx="46" fill="#fff"/>${art(x, y, 240, 300, i)}</g>`;
      })
      .join(""),
    bag: `<path d="M430 340q0-190 170-190t170 190" fill="none" stroke="#c9b79c" stroke-width="30"/><path d="M290 330h620l40 720H250z" fill="#efe6d5"/>${art(430, 480, 340, 340)}${text(600, 920, 54, "#4a3f35")}`,
    book: `<path d="M330 190h500l46 26v800l-46-20H330z" fill="#d9cfbd"/>${art(310, 180, 510, 810)}<rect x="310" y="180" width="34" height="810" fill="#000" opacity=".28"/>${text(580, 300, 50)}`,
    keychain: `<circle cx="600" cy="250" r="92" fill="none" stroke="#9aa3ad" stroke-width="22"/><rect x="586" y="336" width="28" height="100" fill="#9aa3ad"/><circle cx="600" cy="670" r="250" fill="#d9a441"/><circle cx="600" cy="670" r="212" fill="#fff8e6"/><path d="M600 480l46 190-46 190-46-190z" fill="#23395b"/><path d="M600 480l46 190h-92z" fill="#d1495b"/>`,
    bookmark: [0, 1, 2]
      .map(
        (i) =>
          `<rect x="${268 + i * 235}" y="160" width="196" height="880" rx="16" fill="#fff"/>${art(280 + i * 235, 172, 172, 856, i)}`,
      )
      .join(""),
  };
  return sharp(
    svg(
      1200,
      1200,
      `<rect width="1200" height="1200" fill="hsl(${hue} 32% 88%)"/><ellipse cx="600" cy="1085" rx="400" ry="34" fill="#000" opacity=".13"/>${shapes[shape]}`,
    ),
  )
    .webp({ quality: 86 })
    .toBuffer();
}
