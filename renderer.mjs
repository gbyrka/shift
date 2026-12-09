const ACTIVE = '#b5f878';
const ECHOES = ['#54dfef', '#c799ff'];
const AMBER = '#ffb973';
const TAU = Math.PI * 2;
const FONT = 'ui-monospace, "Cascadia Code", Consolas, monospace';
const DISTRICT_NAMES = [
  ['WEST BLOCK', 'SERVICE YARD', 'RELAY DISTRICT'],
  ['INTAKE', 'LINE CONTROL', 'TRANSFER YARD', 'SUBSTATION'],
  ['LOAD BALANCER', 'SWITCH ROOM', 'FEEDER', 'BUSWAY', 'CORE RELAY'],
];
const DISTRICT_COLORS = [
  [ECHOES[0], ECHOES[1], ACTIVE],
  ['#ffd393', '#73e5d3', '#f7a775', '#b0ddfe'],
  ['#c5a6ff', '#81bef2', '#ef92b2', '#7cddea', '#a8ebcb'],
];

function ring(context, x, y, radius) {
  context.beginPath();
  context.arc(x, y, radius, 0, TAU);
}

function polyline(context, points) {
  context.beginPath();
  context.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) context.lineTo(x, y);
}

function light(context, x, y, radius, color) {
  const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, '#00000000');
  context.fillStyle = gradient;
  context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function noise(seed) {
  let value = seed;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) | 0;
    return (value >>> 0) / 4294967296;
  };
}

function orientFrame(context, rectangle) {
  context.translate(rectangle.x, rectangle.y);
  if (rectangle.width <= rectangle.height) return rectangle;
  context.translate(rectangle.width, 0);
  context.rotate(Math.PI / 2);
  return {width: rectangle.height, height: rectangle.width};
}

function precincts(level) {
  const gates = level.gates.filter(gate => gate.width <= gate.height).sort((a, b) => a.x - b.x);
  const style = Math.max(0, Math.min(DISTRICT_NAMES.length - 1, gates.length - 2));
  const names = DISTRICT_NAMES[style];
  const colors = DISTRICT_COLORS[style];
  return [...gates, {x: level.width}].map((gate, index) => ({
    start: index ? gates[index - 1].x + gates[index - 1].width : 0,
    end: gate.x,
    name: names[index] ?? '',
    color: colors[index % colors.length],
  })).filter(district => district.end - district.start > 20);
}

function utilityLines(context, level, online) {
  for (const {start, end, color} of precincts(level)) {
    const inset = Math.min(35, (end - start) / 5);
    const left = start + inset;
    const right = end - inset - 2;
    const original = [
      [[left, 22], [left, 218], [left + 17, 235], [right, 235]],
      [[right, 42], [right, 189], [right - 36, 225], [right - 36, 286], [right, 322], [right, 550]],
      [[left, 560], [left, 368], [left + 26, 342], [right, 342]],
      [[left + 20, 539], [left + 37, 556], [right - 26, 556], [right, 582]],
    ];
    const newLayout = [
      [[left, 20], [left, 70], [right - 10, 70], [right, 80], [right, 500], [right - 10, 510], [left, 510]],
      [[right, 580], [right, 550], [left + 10, 550], [left, 540], [left, 330]],
      [[left, 117], [left, 208], [left + 10, 218], [right, 218]],
    ];
    const layout = level.gates.length === 2 ? original : newLayout;
    for (const route of layout) {
      context.lineWidth = online ? 7 : 4;
      context.strokeStyle = online ? `${color}26` : '#101e29';
      polyline(context, route);
      context.stroke();
      context.lineWidth = 1;
      context.strokeStyle = online ? `${color}88` : '#8aaab823';
      context.stroke();
      for (const [x, y] of route.slice(1, -1)) {
        context.fillStyle = online ? `${color}80` : '#35444e';
        context.fillRect(x - 2, y - 2, 4, 4);
        if (online) light(context, x, y, 20, `${color}46`);
      }
    }
  }
}

function paintStreets(context, level, online) {
  const { width, height } = level;
  const random = noise(870);
  context.fillStyle = ['#0a131a', '#151712', '#11131f'][Math.max(0, Math.min(2, level.gates.length - 2))];
  context.fillRect(0, 0, width, height);

  for (const district of precincts(level)) {
    const { start, end, color } = district;
    const wash = context.createLinearGradient(start, 0, end, height);
    wash.addColorStop(0, `${color}${online ? '41' : '0c'}`);
    wash.addColorStop(0.65, '#131c250d');
    wash.addColorStop(1, `${color}${online ? '35' : '0a'}`);
    context.fillStyle = wash;
    context.fillRect(start, 0, end - start, height);

    context.strokeStyle = '#243b455b';
    context.strokeRect(start + 7.5, 14.5, end - start - 15, height - 29);
    context.fillStyle = online ? `${color}92` : '#759198';
    context.font = `600 10px ${FONT}`;
    context.textAlign = 'center';
    context.fillText(district.name, (start + end) / 2, height - 26);
    if (level.gates.length > 2) {
      const mid = (start + end) / 2;
      context.fillStyle = `${color}69`;
      context.fillText(district.name, mid, 34);
      context.fillStyle = `${color}22`;
      context.fillRect(start + 14, 43, end - start - 28, 1);
    }
    context.textAlign = 'left';
  }

  context.strokeStyle = '#5374861c';
  context.beginPath();
  for (let x = 14; x < width; x += 22) {
    context.moveTo(x + 0.5, 15);
    context.lineTo(x + 0.5, height - 15);
  }
  for (let y = 16; y < height; y += 22) {
    context.moveTo(8, y + 0.5);
    context.lineTo(width - 8, y + 0.5);
  }
  context.stroke();

  for (let i = 0; i < 2150; i++) {
    const x = random() * width;
    const y = random() * height;
    const opacity = 0.025 + random() * 0.12;
    context.fillStyle = random() > 0.44 ? `rgba(147,201,218,${opacity})` : '#02070839';
    context.fillRect(x, y, 1 + random() * 2, 1);
  }

  // Pavement includes recessed seams and striped junctions at each gate.
  for (const gate of level.gates) {
    context.save();
    const {width: gateWidth, height: gateHeight} = orientFrame(context, gate);
    const y = gateHeight / 2;
    context.fillStyle = '#25303956';
    context.fillRect(-41, y - 28, gateWidth + 82, 56);
    context.strokeStyle = '#91adb331';
    for (const d of [-27, 27]) {
      polyline(context, [[-41, y + d], [gateWidth + 41, y + d]]);
      context.stroke();
    }
    for (let offset = -21; offset < 22; offset += 9) {
      context.fillStyle = '#76949e34';
      context.fillRect(-39, y + offset, 21, 4);
      context.fillRect(gateWidth + 18, y + offset, 21, 4);
    }
    context.restore();
  }

  const vignette = context.createRadialGradient(width / 2, height / 2, 125, width / 2, height / 2, width * 0.65);
  vignette.addColorStop(0, '#070c1000');
  vignette.addColorStop(1, '#03080c90');
  context.fillStyle = vignette;
  context.fillRect(0, 0, width, height);
  utilityLines(context, level, online);
}

function fillBuilding(context, wall, index, online) {
  const { x, y, width, height } = wall;
  const random = noise(2097 + index * 6);
  const depth = Math.min(20, width * 0.16, height * 0.24);
  const roof = { x: x + 5, y: y + 4, w: width - depth - 7, h: height - depth - 6 };
  const colors = [ECHOES[0], '#81e8bb', AMBER, ECHOES[1]];
  const color = colors[index % colors.length];

  context.fillStyle = '#00000065';
  context.fillRect(x + 6, y + 7, width + 5, height + 5);
  context.fillStyle = '#050c11';
  context.fillRect(x, y, width, height);
  context.strokeStyle = online ? '#7aaca652' : '#688c9c4a';
  context.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);

  context.fillStyle = online ? '#1d3a3b' : '#13242c';
  polyline(context, [
    [roof.x, roof.y + roof.h], [roof.x + roof.w, roof.y + roof.h],
    [x + width - 3, y + height - 2], [x + 3 + depth, y + height - 2],
  ]);
  context.closePath();
  context.fill();
  context.fillStyle = online ? '#122629' : '#101a24';
  polyline(context, [
    [roof.x + roof.w, roof.y], [x + width - 3, y + depth + 2],
    [x + width - 3, y + height - 2], [roof.x + roof.w, roof.y + roof.h],
  ]);
  context.closePath();
  context.fill();

  const cap = context.createLinearGradient(roof.x, roof.y, roof.x + roof.w, roof.y + roof.h);
  cap.addColorStop(0, online ? '#345354' : '#283a46');
  cap.addColorStop(1, online ? '#1b3341' : '#162330');
  context.fillStyle = cap;
  context.fillRect(roof.x, roof.y, roof.w, roof.h);
  context.strokeStyle = online ? '#497476' : '#3c505f';
  context.strokeRect(roof.x + 0.5, roof.y + 0.5, roof.w - 1, roof.h - 1);
  context.strokeStyle = '#89acbc33';
  context.strokeRect(roof.x + 5.5, roof.y + 5.5, roof.w - 11, roof.h - 11);

  if (roof.w >= 31 && roof.h >= 32) {
    const blocks = Math.max(1, Math.floor(roof.w / 36));
    for (let j = 0; j < blocks; j++) {
      const rx = roof.x + 10 + j * 24;
      const ry = roof.y + 10 + random() * Math.min(15, roof.h - 26);
      context.fillStyle = '#0000004d';
      context.fillRect(rx + 3, ry + 2, 15, 13);
      context.fillStyle = '#2c414b';
      context.fillRect(rx, ry, 13, 11);
      context.fillStyle = '#98b1b94c';
      for (let k = 1; k < 10; k += 3) context.fillRect(rx + 2, ry + k, 8, 1);
    }
  }

  if (roof.w > 64 && roof.h > 60) {
    const rx = roof.x + roof.w / 2;
    const ry = roof.y + roof.h * 0.66;
    context.strokeStyle = online ? `${color}83` : '#87a8b740';
    context.lineWidth = 1;
    if (index % 2 === 0) {
      context.strokeRect(rx - 17.5, ry - 14.5, 35, 29);
      context.strokeRect(rx - 14.5, ry - 11.5, 29, 23);
      context.fillStyle = online ? `${color}90` : '#65838e56';
      for (let vent = -9; vent < 11; vent += 4) context.fillRect(rx - 10, ry + vent, 20, 1);
    } else {
      ring(context, rx, ry, 18);
      context.stroke();
      ring(context, rx, ry, 13);
      context.stroke();
      polyline(context, [[rx - 6, ry - 7], [rx - 6, ry + 7], [rx - 6, ry], [rx + 6, ry], [rx + 6, ry - 7], [rx + 6, ry + 7]]);
      context.stroke();
    }
  }

  for (let offset = 11; offset < width - 12; offset += 8) {
    const chance = random();
    if (online && chance >= 0.13) {
      context.fillStyle = `${color}${chance > 0.5 ? 'e6' : '69'}`;
    } else {
      context.fillStyle = chance > 0.96 ? '#dda86860' : '#080f17';
    }
    context.fillRect(x + offset, y + height - 6, 4, 2);
  }

  for (let offset = 15; offset < height - 11; offset += 10) {
    const chance = random();
    context.fillStyle = online && chance > 0.2 ? `${color}92` : '#080f17';
    context.fillRect(x + width - 9, y + offset, 3, 5);
  }

  if (online) {
    for (let offset = 13; offset < width; offset += 26) {
      light(context, x + offset, y + height - 2, 21, `${color}3b`);
    }
    light(context, x + width - 2, y + height / 2, 34, `${color}43`);
  }
  context.fillStyle = `${online ? color : AMBER}ab`;
  context.fillRect(roof.x + roof.w - 8, roof.y + 4, 3, 2);
}

function paintBarrier(context, wall, online) {
  context.save();
  const {width, height} = orientFrame(context, wall);
  context.fillStyle = '#00000051';
  context.fillRect(6, 3, width, height);
  context.fillStyle = '#101b23';
  context.fillRect(0, 0, width, height);
  context.strokeStyle = '#63727e65';
  context.strokeRect(0.5, 0.5, width - 1, height - 1);
  context.fillStyle = '#32434d';
  context.fillRect(4, 3, width - 8, height - 6);
  context.fillStyle = '#111c27';
  context.fillRect(7, 7, width - 14, height - 14);
  context.fillStyle = online ? '#54dfef92' : '#ffb97353';
  for (let offset = 14; offset < height - 9; offset += 24) {
    context.fillRect(8, offset, width - 16, 1);
  }
  context.restore();
}

function paintCity(context, level, online) {
  paintStreets(context, level, online);
  level.walls.forEach((wall, index) => {
    if (wall.kind === 'barrier') paintBarrier(context, wall, online);
    else fillBuilding(context, wall, index, online);
  });

  for (const { start, end, color } of precincts(level)) {
    for (let x = start + 35; x < end - 24; x += 48) {
      if (online) {
        light(context, x, 20, 45, `${color}47`);
        light(context, x, level.height - 17, 40, `${color}3d`);
      }
      context.fillStyle = online ? `${color}be` : '#435c66';
      context.fillRect(x - 1, 19, 3, 2);
      context.fillRect(x - 1, level.height - 17, 3, 2);
    }
  }
}

function circuit(context, from, gate, active, color, seconds) {
  const gateX = gate.x + gate.width / 2;
  const gateY = gate.y + gate.height / 2;
  let points;
  if (gate.width <= gate.height) {
    const side = from.x > gateX ? 1 : -1;
    const edge = gateX + side * gate.width / 2;
    const bend = edge + side * Math.min(38, Math.abs(edge - from.x) / 2);
    points = [[from.x, from.y], [bend, from.y], [bend, gateY], [edge, gateY]];
  } else {
    const side = from.y > gateY ? 1 : -1;
    const edge = gateY + side * gate.height / 2;
    const bend = edge + side * Math.min(38, Math.abs(edge - from.y) / 2);
    points = [[from.x, from.y], [from.x, bend], [gateX, bend], [gateX, edge]];
  }
  context.save();
  context.lineJoin = 'round';
  context.strokeStyle = '#060b11b9';
  context.lineWidth = 6;
  polyline(context, points);
  context.stroke();
  context.strokeStyle = active ? `${color}ad` : '#7b8d9f55';
  context.lineWidth = 2;
  polyline(context, points);
  context.stroke();
  if (active) {
    context.strokeStyle = '#ffffffab';
    context.lineWidth = 1.5;
    context.setLineDash([6, 19]);
    context.lineDashOffset = -seconds * 36;
    context.stroke();
  }
  context.restore();
}

function gateDrawing(context, gate, open, color, feed, compact) {
  context.save();
  const {width, height} = orientFrame(context, gate);
  context.fillStyle = open ? `${color}15` : '#24252a';
  context.fillRect(2, 2, width - 4, height - 4);
  context.strokeStyle = open ? `${color}65` : '#ffac624f';
  context.strokeRect(2.5, 2.5, width - 5, height - 5);
  if (!open) {
    context.save();
    context.beginPath();
    context.rect(3, 6, width - 6, height - 12);
    context.clip();
    context.strokeStyle = '#f0a94c59';
    context.lineWidth = 2;
    for (let stripe = -width; stripe < height; stripe += 9) {
      polyline(context, [[0, stripe], [width, stripe + width]]);
      context.stroke();
    }
    context.restore();
  }

  if (open) light(context, width / 2, height / 2, 44, `${color}25`);
  for (const offset of [2, height - 7]) {
    context.fillStyle = '#18232b';
    context.fillRect(-1, offset - 1, width + 2, 6);
    context.fillStyle = open ? color : AMBER;
    context.fillRect(4, offset + 1, width - 8, 2);
  }
  context.restore();
  const x = gate.x + gate.width / 2;
  const y = gate.y + gate.height / 2;
  const label = gate.label;
  const hasFeedLabel = feed !== label;
  context.font = `700 ${compact ? 21 : 18}px ${FONT}`;
  const labelWidth = Math.max(24, Math.ceil(context.measureText(label).width) + 9);
  const labelHeight = hasFeedLabel && compact ? 41 : hasFeedLabel ? 34 : 24;
  context.fillStyle = '#0a151d';
  context.fillRect(x - labelWidth / 2, y - labelHeight / 2, labelWidth, labelHeight);
  context.fillStyle = color;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, x, hasFeedLabel ? y - 5 : y + 1);
  if (hasFeedLabel) {
    context.font = `650 ${compact ? 16 : 13}px ${FONT}`;
    context.fillStyle = '#c7dce4';
    context.fillText(feed, x, y + (compact ? 11 : 9));
  }
}

function tag(context, x, y, text, color, highlight) {
  context.font = `700 12px ${FONT}`;
  const width = Math.ceil(context.measureText(text).width) + 18;
  context.fillStyle = highlight ? '#132422ef' : '#0a131ae6';
  context.fillRect(x - width / 2, y - 10, width, 20);
  context.strokeStyle = `${color}${highlight ? 'ad' : '65'}`;
  context.lineWidth = 1;
  context.strokeRect(x - width / 2 + 0.5, y - 9.5, width - 1, 19);
  context.fillStyle = color;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, x, y + 0.5);
}

function device(context, target, {active, current, color, seconds, compact, relay = false, progress = 0}) {
  const { x, y, radius } = target;
  const visibleColor = active || current ? color : '#8ea7b8';
  if (active || current) {
    light(context, x, y, radius * (active ? 1.9 : 1.6), `${color}${active ? '45' : '29'}`);
  }
  const pulse = (Math.sin(seconds * 3.2) + 1) / 2;
  if (current && progress > 0) {
    context.beginPath();
    context.arc(x, y, radius + 6, -Math.PI / 2, -Math.PI / 2 + TAU * progress);
    context.strokeStyle = color;
    context.lineWidth = 3;
    context.stroke();
  }
  if (current && !active) {
    ring(context, x, y, radius + 5 + pulse * 8);
    context.strokeStyle = `${color}50`;
    context.lineWidth = 1;
    context.stroke();
  }
  ring(context, x, y, radius + 3);
  context.fillStyle = '#070e16';
  context.fill();
  context.strokeStyle = `${visibleColor}60`;
  context.stroke();
  ring(context, x, y, radius - 4);
  context.fillStyle = active ? `${color}39` : '#1c2b36';
  context.fill();
  context.strokeStyle = `${visibleColor}${active || current ? 'ee' : '8a'}`;
  context.lineWidth = 2;
  context.stroke();

  context.fillStyle = visibleColor;
  for (let i = 0; i < 8; i++) {
    context.save();
    context.translate(x, y);
    context.rotate(i * TAU / 8);
    context.fillRect(-1, -radius + 7, 2, 4);
    context.restore();
  }

  context.beginPath();
  if (relay) {
    polyline(context, [[x + 3, y - 13], [x - 8, y + 1], [x - 1, y + 1], [x - 4, y + 13], [x + 9, y - 3], [x + 2, y - 3]]);
    context.closePath();
    context.fill();
  } else {
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = `700 ${compact ? 22 : 18}px ${FONT}`;
    context.fillText(target.label, x, y + 1);
  }
  if (!compact) tag(context, x, y - radius - 19, relay ? 'MAIN RELAY' : `SWITCH ${target.label}`, visibleColor, current);
}

function echoPath(context, trace, elapsed, duration, color, preview) {
  if (!trace || trace.length < 2) return;
  const through = preview ? trace.length - 1 : Math.min(trace.length - 1, Math.floor(elapsed / duration * (trace.length - 1)));
  const from = preview ? 0 : Math.max(0, through - 98);
  context.save();
  context.strokeStyle = `${color}${preview ? '54' : '75'}`;
  context.lineWidth = 2;
  context.lineCap = 'round';
  context.setLineDash([2, 8]);
  context.beginPath();
  context.moveTo(trace[from].x, trace[from].y);
  for (let i = from + 1; i <= through; i += 2) context.lineTo(trace[i].x, trace[i].y);
  context.stroke();
  context.restore();
}

function operator(context, position, color, current, index, compact) {
  const { x, y } = position;
  context.save();
  context.translate(x, y);
  light(context, 0, 0, current ? 31 : 27, `${color}${current ? '5a' : '4d'}`);

  ring(context, 0, 0, current ? 15 : 14);
  context.fillStyle = `${color}25`;
  context.fill();
  if (!current) context.setLineDash([3, 3]);
  context.strokeStyle = current ? '#ecffd8' : `${color}d9`;
  context.lineWidth = current ? 1.5 : 1;
  context.stroke();
  context.setLineDash([]);

  context.fillStyle = '#050e15';
  context.fillRect(-7, 3, 14, 8);
  context.fillStyle = color;
  context.fillRect(-7, -2, 14, 7);
  context.fillRect(-9, 0, 3, 5);
  context.fillRect(6, 0, 3, 5);
  context.fillRect(-5, 3, 3, 7);
  context.fillRect(2, 3, 3, 7);
  context.fillStyle = current ? '#eeffd5' : color;
  context.fillRect(-5, -9, 10, 9);
  context.fillStyle = '#1b3741';
  context.fillRect(-5, -4, 10, 3);
  context.fillStyle = '#ebfff4';
  context.fillRect(-2, -4, 4, 1);

  if (!compact) {
    context.fillStyle = current ? color : '#15212a';
    context.fillRect(-11, 18, 22, 14);
    if (!current) {
      context.strokeStyle = `${color}76`;
      context.strokeRect(-10.5, 18.5, 21, 13);
    }
    context.font = `700 9px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = current ? '#121d16' : color;
    context.fillText(current ? 'YOU' : ['A', 'B'][index], 0, 25.5);
  }
  context.restore();
}

function createBackdrop(canvas, level, online) {
  const image = canvas.ownerDocument.createElement('canvas');
  image.width = level.width;
  image.height = level.height;
  paintCity(image.getContext('2d'), level, online);
  return image;
}

export function createRenderer(canvas, level) {
  const context = canvas.getContext('2d', { alpha: false });
  const window = canvas.ownerDocument.defaultView;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let dark;
  let powered;
  let floorMask;
  let gateCircuits;
  let wonAt;
  let displayWidth = 0;
  let displayHeight = 0;
  let compact = false;

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    compact = canvas.clientWidth < 600;
    displayWidth = Math.max(1, Math.round(canvas.clientWidth * ratio));
    displayHeight = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== displayWidth) canvas.width = displayWidth;
    if (canvas.height !== displayHeight) canvas.height = displayHeight;
  }

  const observer = new window.ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  function prepareScene() {
    dark = createBackdrop(canvas, level, false);
    powered = createBackdrop(canvas, level, true);
    floorMask = new window.Path2D();
    floorMask.rect(0, 0, level.width, level.height);
    for (const wall of level.walls) floorMask.rect(wall.x, wall.y, wall.width, wall.height);
    gateCircuits = level.gates.map(gate => {
      const inputs = gate.requires.map(index => level.pads[index]);
      const pad = inputs.at(-1);
      return {gate, pad, color: ECHOES[pad.owner], feed: inputs.map(input => input.label).join('+')};
    });
  }

  function draw(state, nowMs = window.performance.now()) {
    if (!dark || state.level !== level) {
      level = state.level;
      wonAt = undefined;
      prepareScene();
    }
    const seconds = reducedMotion.matches ? 0 : nowMs / 1000;
    const won = state.status === 'won';
    if (won) wonAt ??= nowMs;
    else wonAt = undefined;
    const scale = Math.min(displayWidth / level.width, displayHeight / level.height);
    const left = (displayWidth - level.width * scale) / 2;
    const top = (displayHeight - level.height * scale) / 2;
    context.resetTransform();
    context.fillStyle = '#091012';
    context.fillRect(0, 0, displayWidth, displayHeight);
    context.setTransform(scale, 0, 0, scale, left, top);
    context.drawImage(dark, 0, 0);

    if (won) {
      const reach = reducedMotion.matches ? 2 : Math.max(0, (nowMs - wonAt) / 950);
      const radius = Math.max(1, Math.min(2, reach) * level.width);
      if (reach >= 1.2) {
        context.drawImage(powered, 0, 0);
      } else {
        context.save();
        ring(context, level.relay.x, level.relay.y, radius);
        context.clip();
        context.drawImage(powered, 0, 0);
        context.restore();
        context.strokeStyle = '#bbf78dab';
        context.lineWidth = 2;
        context.stroke();
        ring(context, level.relay.x, level.relay.y, Math.max(1, radius - 18));
        context.strokeStyle = '#c1f49739';
        context.lineWidth = 4;
        context.stroke();
      }
    }

    context.save();
    context.clip(floorMask, 'evenodd');
    gateCircuits.forEach(({gate, pad, color}, index) => circuit(context, pad, gate, won || state.openGates[index], color, seconds));
    context.restore();
    gateCircuits.forEach(({gate, color, feed}, index) => {
      gateDrawing(context, gate, won || state.openGates[index], color, feed, compact);
    });

    for (let i = 0; i < state.ghosts.length; i++) {
      echoPath(context, state.traces[i], state.elapsed, level.duration, ECHOES[i], state.status === 'ready');
    }

    level.pads.forEach((pad, index) => {
      const current = !won && state.targetPad === index;
      device(context, pad, {
        active: won || state.activePads[index],
        current,
        color: current ? ACTIVE : ECHOES[pad.owner],
        seconds,
        compact,
        progress: current ? state.targetProgress : 0,
      });
    });
    device(context, level.relay, {
      active: won,
      current: state.stage === 2 && !won,
      color: won ? ACTIVE : AMBER,
      seconds,
      compact,
      relay: true,
    });

    // Mark the common start so all three walks are easy to track.
    const { x, y } = level.spawn;
    context.fillStyle = '#5e7b8644';
    context.strokeStyle = '#95b3ba66';
    context.lineWidth = 1.5;
    context.fillRect(x - 20, y - 20, 40, 40);
    context.strokeRect(x - 19.5, y - 19.5, 39, 39);
    if (!compact) tag(context, x, y - 34, 'START', '#9ab9c5', false);

    for (let i = state.ghosts.length - 1; i >= 0; i--) {
      operator(context, state.ghosts[i], ECHOES[i], false, i, compact);
    }
    operator(context, state.player, ACTIVE, true, state.stage, compact);
  }

  return { draw, destroy: () => observer.disconnect() };
}
