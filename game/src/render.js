// The renderer: projects the segment road into a golden-hour canyon scene —
// gradient sky, mesas, a ribbon of asphalt with rumble strips and billboards —
// then draws the cars and the dashboard. Everything is canvas paths and a few
// pre-rendered sprite canvases; no images are loaded.
import { CAR_ROSTER, PALETTE, PLAYER, RACE, ROAD, VIEW } from './config.js';
import { findSegment, lapProgress, SPRITE_BILLBOARD, SPRITE_CACTUS, SPRITE_CHEVRON, SPRITE_CROWDS, SPRITE_GANTRY, SPRITE_ROCK } from './track.js';
import { lapOf } from './cars.js';
import { STATE_COUNTDOWN, STATE_FINISHED, STATE_RACING, STATE_TITLE } from './world.js';

const CAMERA_DEPTH = 1 / Math.tan(((ROAD.fieldOfView / 2) * Math.PI) / 180);
const FOG_COLOR = '226, 96, 63';

/** Project one road point into screen space (mutates point.screen/camera). */
function project(point, cameraX, cameraY, cameraZ, width, height) {
  point.camera.x = (point.world.x ?? 0) - cameraX;
  point.camera.y = point.world.y - cameraY;
  point.camera.z = point.world.z - cameraZ;
  point.screen.scale = CAMERA_DEPTH / Math.max(1, point.camera.z);
  point.screen.x = Math.round(width / 2 + (point.screen.scale * point.camera.x * width) / 2);
  point.screen.y = Math.round(height / 2 - (point.screen.scale * point.camera.y * height) / 2);
  point.screen.w = Math.round((point.screen.scale * ROAD.width * width) / 2);
}

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

function exponentialFog(distance, density) {
  const d = distance * distance * density;
  return Math.min(1, 1 / Math.exp(d * 0.00004));
}

/** The sun and the two mesa ridges, shifted by the road's sweep for parallax. */
function drawSky(ctx, width, height, horizonY, sway) {
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY * 1.6);
  sky.addColorStop(0, PALETTE.skyTop);
  sky.addColorStop(0.55, PALETTE.skyMid);
  sky.addColorStop(1, PALETTE.skyLow);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  const sunX = width * 0.68 + sway * 18;
  const sunY = horizonY * 0.52;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 260);
  glow.addColorStop(0, PALETTE.sunGlow);
  glow.addColorStop(1, 'rgba(255, 150, 70, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 270, sunY - 270, 540, 540);
  ctx.fillStyle = PALETTE.sunCore;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 46, 0, Math.PI * 2);
  ctx.fill();
  // A bright band where the sun meets the canyon rim: the golden hour itself.
  const band = ctx.createLinearGradient(0, horizonY - 26, 0, horizonY + 10);
  band.addColorStop(0, 'rgba(255, 170, 90, 0)');
  band.addColorStop(1, 'rgba(255, 170, 90, 0.34)');
  ctx.fillStyle = band;
  ctx.fillRect(0, horizonY - 26, width, 36);

  drawRidge(ctx, width, horizonY, sway * 30, 46, PALETTE.ridgeFar, 0.35);
  drawRidge(ctx, width, horizonY, sway * 65, 74, PALETTE.ridgeNear, 0.6);
}

/** One flat-topped mesa ridge: a repeating silhouette of plateaus and notches. */
function drawRidge(ctx, width, horizonY, offset, tall, color, base) {
  const profile = [0.3, 0.75, 0.75, 0.45, 0.95, 0.95, 0.5, 0.7, 0.35, 0.85, 0.85, 0.4];
  const cell = width / 6;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-cell, horizonY + 2);
  for (let i = -1; i < 8; i += 1) {
    const h = profile[((i % profile.length) + profile.length) % profile.length] * tall;
    const x = i * cell + (offset % cell);
    ctx.lineTo(x, horizonY - h * base - h * 0.4);
    ctx.lineTo(x + cell * 0.92, horizonY - h * base - h * 0.4);
  }
  ctx.lineTo(width + cell, horizonY + 2);
  ctx.closePath();
  ctx.fill();
}

/** The ground band, asphalt, rumble strips, lane dashes and the start line of one segment. */
function drawSegmentRoad(ctx, width, segment, fog) {
  const p1 = segment.p1.screen;
  const p2 = segment.p2.screen;
  const band = segment.band === 0;

  ctx.fillStyle = band ? PALETTE.groundA : PALETTE.groundB;
  ctx.fillRect(0, p2.y, width, p1.y - p2.y);

  const rumble1 = p1.w * 1.18;
  const rumble2 = p2.w * 1.18;
  polygon(ctx, p1.x - rumble1, p1.y, p1.x + rumble1, p1.y, p2.x + rumble2, p2.y, p2.x - rumble2, p2.y, band ? PALETTE.rumbleA : PALETTE.rumbleB);
  polygon(ctx, p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y, band ? PALETTE.roadA : PALETTE.roadB);

  if (band) {
    for (const laneOffset of [-1 / 3, 1 / 3]) {
      const w1 = p1.w * 0.035;
      const w2 = p2.w * 0.035;
      polygon(
        ctx,
        p1.x + p1.w * laneOffset - w1, p1.y,
        p1.x + p1.w * laneOffset + w1, p1.y,
        p2.x + p2.w * laneOffset + w2, p2.y,
        p2.x + p2.w * laneOffset - w2, p2.y,
        PALETTE.laneMarker,
      );
    }
  }

  if (segment.startLine) {
    const rows = 2;
    const cols = 8;
    for (let r = 0; r < rows; r += 1) {
      const yA = p1.y + ((p2.y - p1.y) * r) / rows;
      const yB = p1.y + ((p2.y - p1.y) * (r + 1)) / rows;
      const xA = p1.x + ((p2.x - p1.x) * r) / rows;
      const xB = p1.x + ((p2.x - p1.x) * (r + 1)) / rows;
      const wA = p1.w + ((p2.w - p1.w) * r) / rows;
      const wB = p1.w + ((p2.w - p1.w) * (r + 1)) / rows;
      for (let c = 0; c < cols; c += 1) {
        if ((r + c) % 2 !== 0) continue;
        const fA = -1 + (2 * c) / cols;
        const fB = -1 + (2 * (c + 1)) / cols;
        polygon(ctx, xA + wA * fA, yA, xA + wA * fB, yA, xB + wB * fB, yB, xB + wB * fA, yB, PALETTE.startLine);
      }
    }
  }

  if (fog < 0.92) {
    ctx.fillStyle = `rgba(${FOG_COLOR}, ${(1 - fog) * 0.55})`;
    ctx.fillRect(0, p2.y, width, p1.y - p2.y);
  }
}

// ---- Pre-rendered roadside sprites (drawn once, stamped many times) ----

const spriteCache = new Map();

function makeCanvas(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  return canvas;
}

function cactusSprite(variant) {
  return makeCanvas(120, 220, (g) => {
    g.strokeStyle = '#2e7d46';
    g.fillStyle = '#359754';
    g.lineCap = 'round';
    g.lineWidth = 17;
    g.beginPath();
    g.moveTo(60, 218);
    g.lineTo(60, 40);
    g.stroke();
    g.lineWidth = 13;
    g.beginPath();
    g.moveTo(60, 110);
    g.lineTo(28, 110);
    g.lineTo(28, 66 + variant * 8);
    g.stroke();
    g.beginPath();
    g.moveTo(60, 130);
    g.lineTo(94, 130);
    g.lineTo(94, 84 + variant * 6);
    g.stroke();
    g.fillStyle = '#e2603f';
    g.beginPath();
    g.arc(60, 30, 8, 0, Math.PI * 2);
    g.fill();
  });
}

function rockSprite(variant) {
  return makeCanvas(220, 120, (g) => {
    g.fillStyle = variant % 2 ? '#9c6b4a' : '#8a5a3d';
    g.beginPath();
    g.moveTo(8, 118);
    g.lineTo(50, 38 + variant * 9);
    g.lineTo(120, 12);
    g.lineTo(196, 52);
    g.lineTo(212, 118);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255, 220, 170, 0.25)';
    g.beginPath();
    g.moveTo(120, 12);
    g.lineTo(196, 52);
    g.lineTo(140, 60);
    g.closePath();
    g.fill();
  });
}

const BILLBOARD_LINES = [
  ['DUSTLINE', 'GP'],
  ['EMBER', 'CANYON'],
  ['APEX', 'OILS'],
];

function billboardSprite(variant) {
  const lines = BILLBOARD_LINES[variant % BILLBOARD_LINES.length];
  return makeCanvas(420, 250, (g) => {
    g.fillStyle = '#5a4632';
    g.fillRect(56, 150, 18, 100);
    g.fillRect(346, 150, 18, 100);
    g.fillStyle = '#1d2436';
    g.fillRect(4, 4, 412, 152);
    g.strokeStyle = '#f5c542';
    g.lineWidth = 6;
    g.strokeRect(10, 10, 400, 140);
    g.fillStyle = '#ffd98a';
    g.textAlign = 'center';
    g.font = '900 62px system-ui, sans-serif';
    g.fillText(lines[0], 210, 74);
    g.font = '900 52px system-ui, sans-serif';
    g.fillStyle = '#e8e3d8';
    g.fillText(lines[1], 210, 132);
  });
}

function crowdsSprite(variant) {
  return makeCanvas(460, 170, (g) => {
    const base = variant ? '#6b4a8f' : '#8f3f5a';
    // A roof over the stand: a dark canopy on a gold trim line, so the bank
    // reads as a grandstand and not a slab.
    g.fillStyle = '#241a2e';
    g.fillRect(0, 8, 460, 30);
    g.fillStyle = '#f5c542';
    g.fillRect(0, 38, 460, 4);
    // The fascia under the roof carries a string of pennants.
    g.fillStyle = base;
    g.fillRect(0, 42, 460, 26);
    const pennants = ['#ffd98a', '#e23b3b', '#7ec8e3', '#a8e063', '#f28bb4'];
    for (let i = 0; i < 12; i += 1) {
      g.fillStyle = pennants[(i + variant) % pennants.length];
      const px = 10 + i * 38;
      g.beginPath();
      g.moveTo(px, 44);
      g.lineTo(px + 24, 44);
      g.lineTo(px + 12, 60);
      g.closePath();
      g.fill();
    }
    // Tiered seating: four rows of crowd, each standing on a darker step
    // line, split by two stair aisles so the tiers read at a glance.
    g.fillStyle = base;
    g.fillRect(0, 68, 460, 102);
    const dots = ['#ffd98a', '#e8e3d8', '#7ec8e3', '#f28bb4', '#a8e063', '#f5c542'];
    for (let row = 0; row < 4; row += 1) {
      const yTop = 68 + row * 25;
      for (let col = 0; col < 30; col += 1) {
        if (col === 9 || col === 20) continue; // the stair aisles
        g.fillStyle = dots[(row * 7 + col * 3 + variant) % dots.length];
        g.beginPath();
        g.arc(12 + col * 15, yTop + 11, 4.6, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = 'rgba(0, 0, 0, 0.18)';
      g.fillRect(0, yTop + 19, 460, 6);
    }
    g.fillStyle = 'rgba(20, 12, 24, 0.55)';
    g.fillRect(139, 68, 8, 102);
    g.fillRect(304, 68, 8, 102);
  });
}

/** A corner-warning board: three bold chevrons pointing the way the road bends. */
function chevronSprite(variant) {
  return makeCanvas(300, 190, (g) => {
    g.fillStyle = '#5a4632';
    g.fillRect(60, 130, 14, 60);
    g.fillRect(226, 130, 14, 60);
    g.fillStyle = '#15151a';
    g.fillRect(2, 2, 296, 132);
    g.strokeStyle = '#e8e3d8';
    g.lineWidth = 5;
    g.strokeRect(6, 6, 288, 124);
    g.strokeStyle = '#e23b3b';
    g.lineWidth = 17;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const dir = variant === 0 ? -1 : 1; // 0 points left, 1 points right
    for (let i = 0; i < 3; i += 1) {
      const cx = 150 + (i - 1) * 72;
      g.beginPath();
      g.moveTo(cx - 26 * dir, 34);
      g.lineTo(cx + 26 * dir, 68);
      g.lineTo(cx - 26 * dir, 102);
      g.stroke();
    }
  });
}

function spriteFor(kind, variant) {
  const key = `${kind}:${variant}`;
  if (!spriteCache.has(key)) {
    if (kind === SPRITE_CACTUS) spriteCache.set(key, cactusSprite(variant));
    else if (kind === SPRITE_ROCK) spriteCache.set(key, rockSprite(variant));
    else if (kind === SPRITE_BILLBOARD) spriteCache.set(key, billboardSprite(variant));
    else if (kind === SPRITE_CROWDS) spriteCache.set(key, crowdsSprite(variant));
    else if (kind === SPRITE_CHEVRON) spriteCache.set(key, chevronSprite(variant));
  }
  return spriteCache.get(key);
}

const SPRITE_WORLD_WIDTH = {
  [SPRITE_CACTUS]: 700,
  [SPRITE_ROCK]: 1500,
  [SPRITE_BILLBOARD]: 3400,
  [SPRITE_CROWDS]: 4600,
  [SPRITE_CHEVRON]: 2600,
};

/** Stamp one roadside sprite, standing on the segment's near edge. */
function drawSprite(ctx, segment, sprite, clipY) {
  const p = segment.p1.screen;
  const image = spriteFor(sprite.kind, sprite.variant);
  const destW = (p.scale * SPRITE_WORLD_WIDTH[sprite.kind] * VIEW.width) / 2;
  const destH = destW * (image.height / image.width);
  const destX = p.x + (p.scale * sprite.offset * ROAD.width * VIEW.width) / 2 - destW / 2;
  const destY = p.y - destH;
  if (destY > clipY || destX + destW < 0 || destX > VIEW.width) return;
  // Too close is a wall, not a landmark: a sprite whose segment is nearly the
  // camera's own would fill the frame with a clipped slab. Flat rectangular
  // dressing (billboards, crowd banks) goes sooner — half a sign reads as a
  // glitch, where half a rock still reads as a rock.
  const tooClose = sprite.kind === SPRITE_BILLBOARD || sprite.kind === SPRITE_CROWDS ? VIEW.width * 0.5 : VIEW.width * 0.55;
  if (destW > tooClose) return;
  // A flat sign mostly off-frame reads as a glitch, not a landmark: drop
  // billboards and crowd banks once a third of them has left the screen.
  if (sprite.kind === SPRITE_BILLBOARD || sprite.kind === SPRITE_CROWDS) {
    if (-destX > destW * 0.3 || destX + destW - VIEW.width > destW * 0.3) return;
  }
  // A billboard sliding behind the running-order tower (top left in a race)
  // reads as clutter, not as a landmark: drop boards that would cross it.
  if (sprite.kind === SPRITE_BILLBOARD && destX < 240 && destX + destW > 10 && destY < 350 && p.y > 145) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, VIEW.width, clipY);
  ctx.clip();
  ctx.drawImage(image, destX, destY, destW, destH);
  ctx.restore();
}

/** The start gantry: two posts, a truss and the chequered banner over the line. */
function drawGantry(ctx, segment, clipY) {
  const p = segment.p1.screen;
  const postH = (p.scale * 2100 * VIEW.height) / 2;
  const leftX = p.x - p.w * 1.22;
  const rightX = p.x + p.w * 1.22;
  const topY = p.y - postH;
  if (p.y < 0 || topY > clipY) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, VIEW.width, clipY);
  ctx.clip();
  ctx.fillStyle = '#2b2b33';
  ctx.fillRect(leftX - 5, topY, 10, postH);
  ctx.fillRect(rightX - 5, topY, 10, postH);
  ctx.fillStyle = '#1d2436';
  ctx.fillRect(leftX, topY, rightX - leftX, postH * 0.3);
  const cell = (rightX - leftX) / 14;
  for (let i = 0; i < 14; i += 1) {
    ctx.fillStyle = i % 2 ? '#f2f0eb' : '#15151a';
    ctx.fillRect(leftX + i * cell, topY, cell, postH * 0.09);
    ctx.fillStyle = i % 2 ? '#15151a' : '#f2f0eb';
    ctx.fillRect(leftX + i * cell, topY + postH * 0.21, cell, postH * 0.09);
  }
  ctx.fillStyle = '#ffd98a';
  ctx.textAlign = 'center';
  ctx.font = `900 ${Math.max(8, postH * 0.17)}px system-ui, sans-serif`;
  ctx.fillText('DUSTLINE GP', (leftX + rightX) / 2, topY + postH * 0.19);
  ctx.restore();
}

// ---- Cars ----

/** One car's body, drawn once per livery onto an offscreen canvas (rear view). */
function carSprite(roster) {
  const key = `car:${roster.name}`;
  if (spriteCache.has(key)) return spriteCache.get(key);
  const canvas = makeCanvas(260, 150, (g) => {
    // Wheels
    g.fillStyle = '#121216';
    g.fillRect(8, 92, 40, 52);
    g.fillRect(212, 92, 40, 52);
    // Spoiler
    g.fillStyle = roster.trim;
    g.fillRect(18, 8, 224, 16);
    g.fillRect(38, 22, 12, 22);
    g.fillRect(210, 22, 12, 22);
    // Body
    g.fillStyle = roster.body;
    g.beginPath();
    g.roundRect(22, 44, 216, 96, 20);
    g.fill();
    // Cabin
    g.fillStyle = roster.cabin;
    g.beginPath();
    g.roundRect(72, 30, 116, 52, 14);
    g.fill();
    // Stripe and lights
    g.fillStyle = roster.trim;
    g.fillRect(118, 44, 24, 96);
    g.fillStyle = '#ffdf6b';
    g.fillRect(34, 118, 34, 12);
    g.fillRect(192, 118, 34, 12);
    g.fillStyle = 'rgba(255, 70, 50, 0.9)';
    g.fillRect(34, 100, 34, 8);
    g.fillRect(192, 100, 34, 8);
    // Number roundel
    g.fillStyle = '#f2f0eb';
    g.beginPath();
    g.arc(130, 84, 17, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#1d2436';
    g.font = '900 22px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(roster.name.slice(0, 1), 130, 92);
  });
  spriteCache.set(key, canvas);
  return canvas;
}

/** Draw a rival car standing on its segment. */
function drawRivalCar(ctx, segment, car, clipY) {
  const p = segment.p1.screen;
  const image = carSprite(car.roster);
  const destW = (p.scale * 1750 * VIEW.width) / 2;
  const destH = destW * (image.height / image.width);
  const destX = p.x + (p.scale * car.offset * ROAD.width * VIEW.width) / 2 - destW / 2;
  const destY = p.y - destH;
  if (destY > clipY || destW < 4) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, VIEW.width, clipY);
  ctx.clip();
  ctx.fillStyle = 'rgba(20, 10, 5, 0.35)';
  ctx.beginPath();
  ctx.ellipse(destX + destW / 2, p.y - 2, destW * 0.46, destH * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.drawImage(image, destX, destY, destW, destH);
  // A name tag over any rival big enough to matter: who you are chasing.
  if (destW > 110) {
    const fontPx = Math.min(26, Math.max(13, destW * 0.11));
    ctx.font = `800 ${fontPx}px system-ui, sans-serif`;
    const label = car.roster.name;
    const tagW = ctx.measureText(label).width + fontPx * 0.9;
    const tagX = destX + destW / 2 - tagW / 2;
    const tagY = destY - fontPx * 0.55;
    ctx.fillStyle = 'rgba(13, 12, 24, 0.78)';
    ctx.beginPath();
    ctx.roundRect(tagX, tagY - fontPx, tagW, fontPx * 1.35, 5);
    ctx.fill();
    ctx.fillStyle = car.roster.body;
    ctx.fillRect(tagX, tagY - fontPx, 4, fontPx * 1.35);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(label, destX + destW / 2, tagY);
  }
  ctx.restore();
}

/** The player's car, big at the bottom of the frame, leaning with the steering. */
function drawPlayerCar(ctx, world, view) {
  const image = carSprite(world.grid.player.roster);
  const speedPercent = world.speedPercent();
  const w = 356 + speedPercent * 26;
  const h = w * (image.height / image.width);
  const x = VIEW.width / 2 + world.grid.player.offset * VIEW.width * 0.16 - w / 2;
  const bob = Math.sin(world.stateTime * 31) * speedPercent * 2.2;
  const y = VIEW.height - h - 26 + bob;
  ctx.fillStyle = 'rgba(20, 10, 5, 0.4)';
  ctx.beginPath();
  ctx.ellipse(x + w / 2, VIEW.height - 24, w * 0.47, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(view.steer * 0.028 + (world.playerEvents.drift ? view.steer * 0.05 : 0));
  ctx.drawImage(image, -w / 2, -h / 2, w, h);
  ctx.restore();
  // Screen-space smoke and skid streaks at the rear wheels while the tail is
  // out: the world particles trail segments behind at racing speed, but a
  // slide should boil right where it happens, in stills as much as in play.
  if (world.playerEvents.drift && world.state === STATE_RACING) {
    for (const side of [-0.32, 0.32]) {
      const wx = x + w / 2 + side * w;
      const wy = y + h - 6;
      // Two dark streaks trailing down-screen from each rear wheel.
      ctx.strokeStyle = 'rgba(20, 16, 14, 0.45)';
      ctx.lineWidth = 8;
      for (const lane of [-7, 7]) {
        ctx.beginPath();
        ctx.moveTo(wx + lane, wy);
        ctx.lineTo(wx + lane - view.steer * 30, wy + 52);
        ctx.stroke();
      }
      // A soft, irregular cloud: many overlapping puffs of falling alpha,
      // trailing outward and down-screen, never two the same size twice.
      for (let i = 0; i < 6; i += 1) {
        const t = world.stateTime * 2.3 + i * 1.93 + (side > 0 ? 0.8 : 0);
        const r = 14 + i * 6.5 + Math.sin(t * 3.1) * 4;
        ctx.fillStyle = `rgba(210, 210, 217, ${0.23 - i * 0.026})`;
        ctx.beginPath();
        ctx.arc(wx - side * i * 9 + Math.sin(t * 2.1) * 7, wy + 2 - i * 8 + Math.cos(t * 1.7) * 4, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Exhaust flame at full throttle.
  if (view.throttle && speedPercent < 0.98 && world.state === STATE_RACING) {
    ctx.fillStyle = 'rgba(255, 160, 60, 0.75)';
    const flick = 8 + Math.sin(world.stateTime * 47) * 4;
    for (const fx of [-0.24, 0.24]) {
      ctx.beginPath();
      ctx.ellipse(x + w / 2 + fx * w, y + h - 8, 7, flick, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Dust, smoke, sparks and skid marks, projected like the roadside sprites. */
function drawParticles(ctx, world, baseIndex) {
  for (const p of world.particles) {
    const segment = findSegment(world.circuit, p.position);
    const s = segment.p1.screen;
    if (!s || typeof s.scale !== 'number') continue;
    // Only what the camera actually projected this frame: nothing past the
    // draw distance, and at most a few segments behind the base (last frame's
    // projection still holds for those, so fresh smoke doesn't pop out).
    let rel = segment.index - baseIndex;
    if (rel < 0) rel += world.circuit.segments.length;
    if (rel > ROAD.drawDistance && rel < world.circuit.segments.length - 3) continue;
    const fade = 1 - p.age / p.life;
    const x = s.x + (s.scale * p.offset * ROAD.width * VIEW.width) / 2;
    if (p.kind === 'skid') {
      // A dark streak burned into the asphalt: flat, wide, and it stays put.
      const w = (s.scale * 340 * VIEW.width) / 2;
      ctx.fillStyle = `rgba(18, 14, 12, ${fade * 0.5})`;
      ctx.beginPath();
      ctx.ellipse(x, s.y - 1, Math.max(1.5, w * 0.16), Math.max(0.8, w * 0.035), 0, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    const size = (s.scale * p.size * 90 * VIEW.width) / 2 / 100 + p.age * 30;
    const y = s.y - p.age * 34;
    if (p.kind === 'confetti') {
      ctx.fillStyle = `hsla(${p.hue ?? 45}, 90%, 62%, ${fade})`;
      ctx.save();
      ctx.translate(x, y - p.age * 60);
      ctx.rotate(p.age * 7 + (p.hue ?? 0));
      ctx.fillRect(-size * 0.14, -size * 0.07, size * 0.28, size * 0.14);
      ctx.restore();
      continue;
    }
    ctx.fillStyle = p.kind === 'spark' ? `rgba(255, 190, 80, ${fade})` : p.kind === 'smoke' ? `rgba(205, 205, 212, ${fade * 0.62})` : `rgba(214, 164, 110, ${fade * 0.6})`;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, size * (p.kind === 'spark' ? 0.13 : 0.24)), 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---- Dashboard and screens ----

export function formatTime(seconds) {
  if (!seconds || seconds <= 0) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const t = Math.floor((seconds * 10) % 10);
  return `${m}:${String(s).padStart(2, '0')}.${t}`;
}

function ordinal(n) {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(13, 12, 24, 0.82)';
  ctx.strokeStyle = 'rgba(255, 217, 138, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(245, 197, 66, 0.85)';
  ctx.fillRect(x + 12, y, w - 24, 3);
}

/** The running-order tower: every car, its gap to the car ahead, you ringed in gold. */
function drawOrderTower(ctx, world) {
  const rows = world.results();
  const x = 18;
  const y = 148;
  const w = 218;
  const rowH = 30;
  panel(ctx, x, y, w, rows.length * rowH + 16);
  ctx.font = '800 19px system-ui, sans-serif';
  rows.forEach((car, i) => {
    const ry = y + 14 + i * rowH;
    if (car.isPlayer) {
      ctx.fillStyle = 'rgba(18, 181, 165, 0.3)';
      ctx.beginPath();
      ctx.roundRect(x + 6, ry - 20, w - 12, rowH - 2, 6);
      ctx.fill();
    }
    ctx.fillStyle = car.roster.body;
    ctx.beginPath();
    ctx.arc(x + 24, ry - 6, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = car.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.35)';
    ctx.lineWidth = car.isPlayer ? 2.5 : 1;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = car.isPlayer ? '#ffffff' : '#e8e3d8';
    ctx.fillText(`${i + 1} ${car.roster.name}`, x + 40, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(232, 227, 216, 0.85)';
    if (car.finished) ctx.fillText(formatTime(car.finishTime), x + w - 12, ry);
    else if (i === 0) ctx.fillText(`LAP ${lapOf(car.position, world.circuit.length, RACE.laps)}`, x + w - 12, ry);
    else {
      // Gap to the car ahead in metres: at 287 km/h flat out, one road unit
      // is two-thirds of a centimetre, so a few hundred units read as metres.
      const ahead = rows[i - 1];
      const metres = (ahead.position - car.position) * 0.00664;
      ctx.fillText(`+${Math.max(1, Math.round(metres))}m`, x + w - 12, ry);
    }
  });
}

function drawDashboard(ctx, world) {
  const lap = world.playerLap();
  const place = world.playerPlace();
  ctx.textAlign = 'left';
  panel(ctx, 18, 16, 232, 118);
  ctx.fillStyle = '#ffd98a';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillText(`LAP ${lap}/${RACE.laps}`, 34, 66);
  ctx.font = '700 21px system-ui, sans-serif';
  ctx.fillStyle = '#e8e3d8';
  ctx.fillText(`TIME  ${formatTime(world.raceTime)}`, 34, 98);
  ctx.fillText(`BEST  ${formatTime(world.bestLap)}`, 34, 124);

  panel(ctx, VIEW.width - 216, 16, 198, 118);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd98a';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillText(`POS ${place}/6`, VIEW.width - 34, 66);
  ctx.font = '700 21px system-ui, sans-serif';
  ctx.fillStyle = '#e8e3d8';
  ctx.fillText(ordinal(place) + ' on the road', VIEW.width - 34, 98);
  ctx.fillText(lap === RACE.laps ? 'FINAL LAP' : `${RACE.circuitName.split(' ')[0]} ${lap}`, VIEW.width - 34, 124);

  if (world.state === STATE_RACING || world.state === STATE_FINISHED) drawOrderTower(ctx, world);

  // Lap progress ribbon: every car a dot on the lap, the player's ringed in white.
  const ribbonX = 470;
  const ribbonW = 340;
  const ribbonY = 34;
  ctx.strokeStyle = 'rgba(232, 227, 216, 0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(ribbonX, ribbonY);
  ctx.lineTo(ribbonX + ribbonW, ribbonY);
  ctx.stroke();
  ctx.fillStyle = '#e8e3d8';
  ctx.fillRect(ribbonX + ribbonW - 4, ribbonY - 9, 8, 18);
  for (const car of world.grid.all) {
    const x = ribbonX + lapProgress(world.circuit, car.position) * ribbonW;
    ctx.fillStyle = car.roster.body;
    ctx.beginPath();
    ctx.arc(x, ribbonY, car.isPlayer ? 8 : 6, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }

  // Speed, bottom right, off the road: one big number, the unit under it.
  panel(ctx, VIEW.width - 238, VIEW.height - 138, 220, 122);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 74px system-ui, sans-serif';
  ctx.fillText(String(world.speedKmh()), VIEW.width - 34, VIEW.height - 66);
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillStyle = '#ffd98a';
  ctx.fillText('KM/H', VIEW.width - 34, VIEW.height - 42);
  const barW = 184;
  ctx.fillStyle = 'rgba(232, 227, 216, 0.25)';
  ctx.fillRect(VIEW.width - 220, VIEW.height - 32, barW, 10);
  ctx.fillStyle = world.speedPercent() > 0.9 ? '#e23b3b' : '#12b5a5';
  ctx.fillRect(VIEW.width - 220, VIEW.height - 32, barW * world.speedPercent(), 10);

  if (world.playerEvents.offroad && world.state === STATE_RACING) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5c542';
    ctx.font = '900 26px system-ui, sans-serif';
    ctx.fillText('— OFF TRACK —', VIEW.width / 2, VIEW.height - 150);
  }
}

/** Streaks at the frame's edge once the speed is high: speed you can see. */
function drawSpeedStreaks(ctx, world) {
  const sp = world.speedPercent();
  if (sp < 0.68 || world.state !== STATE_RACING) return;
  ctx.strokeStyle = `rgba(255, 240, 210, ${(sp - 0.68) * 0.9})`;
  ctx.lineWidth = 3;
  for (let i = 0; i < 9; i += 1) {
    const side = i % 2 ? 1 : -1;
    const y = ((world.stateTime * 700 + i * 173) % (VIEW.height * 0.7)) + VIEW.height * 0.18;
    const x = VIEW.width / 2 + side * (VIEW.width * 0.36 + (i % 3) * 46);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + side * 12, y + 44 + sp * 30);
    ctx.stroke();
  }
}

function drawTitle(ctx, world) {
  const shade = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  shade.addColorStop(0, 'rgba(20, 8, 30, 0.5)');
  shade.addColorStop(0.55, 'rgba(20, 8, 30, 0.12)');
  shade.addColorStop(1, 'rgba(20, 8, 30, 0.55)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a';
  ctx.font = '900 96px system-ui, sans-serif';
  ctx.fillText('DUSTLINE GP', VIEW.width / 2, 168);
  ctx.fillStyle = '#e8e3d8';
  ctx.font = '700 27px system-ui, sans-serif';
  ctx.fillText(`${RACE.circuitName} — ${RACE.laps} laps · 6 cars · one sunset`, VIEW.width / 2, 208);
  ctx.font = '600 21px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(232, 227, 216, 0.92)';
  ctx.fillText('Brake early for the bends — the canyon throws you wide, and the dirt is slow.', VIEW.width / 2, 640);
  ctx.fillText('↑ accelerate · ↓ brake · ← → steer · Space drift handbrake · M sound', VIEW.width / 2, 672);
  if (Math.floor(world.stateTime * 1.6) % 2 === 0) {
    ctx.fillStyle = '#12b5a5';
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.fillText('PRESS ENTER TO RACE', VIEW.width / 2, 724);
  }
}

function drawCountdown(ctx, world) {
  const mark = Math.max(1, Math.ceil(world.countdownLeft));
  ctx.textAlign = 'center';
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = i < 3 - mark + 1 || world.countdownLeft <= 0 ? '#e23b3b' : 'rgba(30, 20, 30, 0.8)';
    ctx.strokeStyle = 'rgba(255, 217, 138, 0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(VIEW.width / 2 + (i - 1) * 64, 150, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 120px system-ui, sans-serif';
  ctx.fillText(String(mark), VIEW.width / 2, 330);
}

function drawGoFlash(ctx, world) {
  if (world.state !== STATE_RACING || world.stateTime > 0.7) return;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7ec850';
  ctx.font = '900 110px system-ui, sans-serif';
  ctx.fillText('GO!', VIEW.width / 2, 300);
}

function drawResults(ctx, world) {
  ctx.fillStyle = 'rgba(16, 8, 24, 0.3)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // A warm halo behind the panel: the finish should feel lit, not dimmed.
  const glow = ctx.createRadialGradient(VIEW.width / 2, 330, 60, VIEW.width / 2, 330, 540);
  glow.addColorStop(0, 'rgba(255, 170, 90, 0.2)');
  glow.addColorStop(1, 'rgba(255, 170, 90, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const rows = world.results();
  const place = rows.indexOf(world.grid.player) + 1;
  panel(ctx, VIEW.width / 2 - 300, 120, 600, 470);
  // A chequered strip across the panel's crown: the flag you just took.
  const cellW = 600 / 20;
  for (let i = 0; i < 20; i += 1) {
    ctx.fillStyle = i % 2 ? '#f2f0eb' : '#15151a';
    ctx.fillRect(VIEW.width / 2 - 300 + i * cellW, 120, cellW, 13);
    ctx.fillStyle = i % 2 ? '#15151a' : '#f2f0eb';
    ctx.fillRect(VIEW.width / 2 - 300 + i * cellW, 133, cellW, 13);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a';
  ctx.font = '900 56px system-ui, sans-serif';
  ctx.fillText(`FINISH — ${ordinal(place)}`, VIEW.width / 2, 196);
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillStyle = '#e8e3d8';
  ctx.fillText(`${RACE.circuitName} · your time ${formatTime(world.raceTime)} · best lap ${formatTime(world.bestLap)}`, VIEW.width / 2, 224);
  ctx.font = '700 24px system-ui, sans-serif';
  rows.forEach((car, i) => {
    const y = 276 + i * 42;
    ctx.textAlign = 'left';
    ctx.fillStyle = car.isPlayer ? '#12b5a5' : '#e8e3d8';
    ctx.fillText(`${i + 1}.  ${car.roster.name}`, VIEW.width / 2 - 250, y);
    ctx.textAlign = 'right';
    const detail = car.finished ? formatTime(car.finishTime) : `on lap ${lapOf(car.position, world.circuit.length, RACE.laps)}`;
    ctx.fillText(detail, VIEW.width / 2 + 250, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText('ENTER — race again', VIEW.width / 2, 566);
}

// ---- The frame ----

/**
 * Draw the whole game. `view` carries the live steering for the player car's
 * lean and an optional centre banner ("LAP 2") with its fade.
 */
export function render(ctx, world, view) {
  const { width, height } = VIEW;
  const circuit = world.circuit;
  const player = world.grid.player;
  // The camera works in wrapped lap space, however many laps the car has run.
  // On the grid (title and countdown) it sits nine segments back, broadcast
  // style, so the whole field ahead is in frame instead of one rival's bumper.
  const onGrid = world.state === STATE_TITLE || world.state === STATE_COUNTDOWN;
  const pullBack = onGrid ? ROAD.segmentLength * 9 : 0;
  const camPos = ((player.position - pullBack) % circuit.length + circuit.length) % circuit.length;
  const base = findSegment(circuit, camPos);
  const basePercent = (camPos % ROAD.segmentLength) / ROAD.segmentLength;
  const playerY = base.p1.world.y + (base.p2.world.y - base.p1.world.y) * basePercent;
  const cameraY = ROAD.cameraHeight + playerY;
  const cameraZ = camPos;
  const horizonY = height * 0.44;

  drawSky(ctx, width, height, horizonY, base.curve * 0.35 + player.offset * 0.15);

  // Project the road ahead.
  let x = 0;
  let dx = -(base.curve * basePercent);
  const visible = [];
  const carsBySegment = new Map();
  for (const rival of world.grid.rivals) {
    const seg = findSegment(circuit, rival.position);
    if (!carsBySegment.has(seg.index)) carsBySegment.set(seg.index, []);
    carsBySegment.get(seg.index).push(rival);
  }
  for (let n = 0; n < ROAD.drawDistance; n += 1) {
    const segment = circuit.segments[(base.index + n) % circuit.segments.length];
    const looped = segment.index < base.index;
    const camZ = cameraZ - (looped ? circuit.length : 0);
    project(segment.p1, player.offset * ROAD.width - x, cameraY, camZ, width, height);
    project(segment.p2, player.offset * ROAD.width - x - dx, cameraY, camZ, width, height);
    segment.fog = exponentialFog(n / ROAD.drawDistance, ROAD.fogDensity);
    x += dx;
    dx += segment.curve;
    visible.push(segment);
  }

  // Paint the road near to far: nearer bands overpaint, and a segment hidden
  // behind a hill crest (its far edge at or below the highest edge drawn so
  // far) is skipped. Each drawn segment remembers that crest line; the
  // dressing is then stamped far to near, clipped by it.
  let maxY = height;
  const painted = [];
  for (const segment of visible) {
    if (segment.p1.camera.z <= CAMERA_DEPTH || segment.p2.screen.y >= segment.p1.screen.y || segment.p2.screen.y >= maxY) {
      continue;
    }
    drawSegmentRoad(ctx, width, segment, segment.fog);
    segment.clip = maxY;
    painted.push(segment);
    maxY = segment.p1.screen.y;
  }
  for (let n = painted.length - 1; n >= 0; n -= 1) {
    const segment = painted[n];
    for (const sprite of segment.sprites) {
      if (sprite.kind === SPRITE_GANTRY) drawGantry(ctx, segment, segment.clip);
      else drawSprite(ctx, segment, sprite, segment.clip);
    }
    const cars = carsBySegment.get(segment.index) ?? [];
    for (const car of cars) drawRivalCar(ctx, segment, car, segment.clip);
  }

  drawParticles(ctx, world, base.index);
  drawSpeedStreaks(ctx, world);
  drawPlayerCar(ctx, world, view);
  drawDashboard(ctx, world);

  if (view.banner) {
    ctx.textAlign = 'center';
    ctx.fillStyle = `rgba(255, 217, 138, ${view.bannerAlpha ?? 1})`;
    ctx.font = '900 64px system-ui, sans-serif';
    ctx.fillText(view.banner, width / 2, 240);
  }
  if (world.state === STATE_TITLE) drawTitle(ctx, world);
  else if (world.state === STATE_COUNTDOWN) drawCountdown(ctx, world);
  else if (world.state === STATE_FINISHED) drawResults(ctx, world);
  else drawGoFlash(ctx, world);
}
