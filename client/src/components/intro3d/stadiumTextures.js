import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function createSurface(width, height) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  return { canvas, context };
}

function finishTexture(canvas, options = {}) {
  if (!canvas) return null;
  const {
    repeatX = 1,
    repeatY = 1,
    wrapX = THREE.ClampToEdgeWrapping,
    wrapY = THREE.ClampToEdgeWrapping,
  } = options;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = wrapX;
  texture.wrapT = wrapY;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function createGrassTexture() {
  const surface = createSurface(512, 512);
  if (!surface) return null;
  const { canvas, context: ctx } = surface;
  const random = seededRandom(901);

  ctx.fillStyle = '#17603a';
  ctx.fillRect(0, 0, 512, 512);

  const stripeCount = 14;
  const stripeWidth = 512 / stripeCount;
  for (let index = 0; index < stripeCount; index += 1) {
    ctx.fillStyle = index % 2 === 0 ? '#1d6e42' : '#18613a';
    ctx.fillRect(Math.floor(index * stripeWidth), 0, Math.ceil(stripeWidth) + 1, 512);
  }

  const lengthShade = ctx.createLinearGradient(0, 0, 0, 512);
  lengthShade.addColorStop(0, 'rgba(205, 255, 214, 0.08)');
  lengthShade.addColorStop(0.48, 'rgba(255, 255, 255, 0)');
  lengthShade.addColorStop(1, 'rgba(1, 14, 8, 0.24)');
  ctx.fillStyle = lengthShade;
  ctx.fillRect(0, 0, 512, 512);

  const centerGlow = ctx.createRadialGradient(256, 256, 28, 256, 256, 278);
  centerGlow.addColorStop(0, 'rgba(171, 255, 196, 0.13)');
  centerGlow.addColorStop(0.52, 'rgba(60, 170, 100, 0.04)');
  centerGlow.addColorStop(1, 'rgba(0, 8, 4, 0.38)');
  ctx.fillStyle = centerGlow;
  ctx.fillRect(0, 0, 512, 512);

  for (let index = 0; index < 5200; index += 1) {
    const x = random() * 512;
    const y = random() * 512;
    const size = 0.8 + random() * 2.1;
    const light = random() > 0.52;
    ctx.fillStyle = light
      ? `rgba(144, 222, 160, ${0.018 + random() * 0.055})`
      : `rgba(2, 30, 17, ${0.025 + random() * 0.07})`;
    ctx.fillRect(x, y, size, size);
  }

  return finishTexture(canvas);
}

function createPitchTexture() {
  const surface = createSurface(256, 512);
  if (!surface) return null;
  const { canvas, context: ctx } = surface;
  const random = seededRandom(411);

  const base = ctx.createLinearGradient(0, 0, 256, 0);
  base.addColorStop(0, '#8f6a43');
  base.addColorStop(0.14, '#b18454');
  base.addColorStop(0.5, '#c79a64');
  base.addColorStop(0.86, '#b18454');
  base.addColorStop(1, '#8a6540');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 512);

  const wear = ctx.createLinearGradient(0, 0, 0, 512);
  wear.addColorStop(0, 'rgba(66, 42, 23, 0.34)');
  wear.addColorStop(0.16, 'rgba(96, 64, 35, 0.08)');
  wear.addColorStop(0.47, 'rgba(255, 231, 190, 0.13)');
  wear.addColorStop(0.72, 'rgba(255, 231, 190, 0.16)');
  wear.addColorStop(0.88, 'rgba(96, 64, 35, 0.08)');
  wear.addColorStop(1, 'rgba(66, 42, 23, 0.34)');
  ctx.fillStyle = wear;
  ctx.fillRect(0, 0, 256, 512);

  for (let index = 0; index < 1300; index += 1) {
    const x = random() * 256;
    const y = random() * 512;
    const width = 1 + random() * 4;
    const height = 0.7 + random() * 2.2;
    const light = random() > 0.5;
    ctx.fillStyle = light
      ? `rgba(255, 236, 204, ${0.025 + random() * 0.07})`
      : `rgba(72, 46, 25, ${0.022 + random() * 0.065})`;
    ctx.fillRect(x, y, width, height);
  }

  for (let index = 0; index < 14; index += 1) {
    const x = 24 + random() * 208;
    const y = 70 + random() * 370;
    ctx.strokeStyle = `rgba(88, 57, 31, ${0.08 + random() * 0.08})`;
    ctx.lineWidth = 0.8 + random() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (random() - 0.5) * 34, y + 10 + random() * 36);
    ctx.stroke();
  }

  return finishTexture(canvas);
}

function createSkyTexture() {
  const surface = createSurface(512, 512);
  if (!surface) return null;
  const { canvas, context: ctx } = surface;

  const sky = ctx.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, '#01030a');
  sky.addColorStop(0.26, '#020b19');
  sky.addColorStop(0.48, '#061831');
  sky.addColorStop(0.68, '#0b284b');
  sky.addColorStop(0.82, '#123459');
  sky.addColorStop(1, '#06142a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 512);

  const cityGlow = ctx.createRadialGradient(256, 356, 4, 256, 356, 280);
  cityGlow.addColorStop(0, 'rgba(58, 132, 224, 0.25)');
  cityGlow.addColorStop(0.48, 'rgba(34, 93, 165, 0.1)');
  cityGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = cityGlow;
  ctx.fillRect(0, 0, 512, 512);

  const warmHaze = ctx.createRadialGradient(404, 366, 0, 404, 366, 150);
  warmHaze.addColorStop(0, 'rgba(255, 161, 79, 0.07)');
  warmHaze.addColorStop(1, 'rgba(255, 161, 79, 0)');
  ctx.fillStyle = warmHaze;
  ctx.fillRect(0, 0, 512, 512);

  return finishTexture(canvas);
}

function createGlowTexture() {
  const surface = createSurface(256, 256);
  if (!surface) return null;
  const { canvas, context: ctx } = surface;

  ctx.clearRect(0, 0, 256, 256);
  const glow = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  glow.addColorStop(0, 'rgba(255, 255, 255, 1)');
  glow.addColorStop(0.12, 'rgba(233, 247, 255, 0.96)');
  glow.addColorStop(0.3, 'rgba(150, 209, 255, 0.5)');
  glow.addColorStop(0.58, 'rgba(62, 134, 246, 0.15)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 256);

  return finishTexture(canvas);
}

function createLedTexture() {
  const surface = createSurface(1024, 128);
  if (!surface) return null;
  const { canvas, context: ctx } = surface;
  const panelColors = [
    '#0b4aa2',
    '#e8f4ff',
    '#ff9933',
    '#0c3b80',
    '#e8f4ff',
    '#138808',
    '#0b4aa2',
    '#ffb24d',
  ];

  ctx.fillStyle = '#061224';
  ctx.fillRect(0, 0, 1024, 128);

  panelColors.forEach((color, index) => {
    const x = index * 128;
    const panel = ctx.createLinearGradient(x, 0, x, 128);
    panel.addColorStop(0, color);
    panel.addColorStop(0.5, color);
    panel.addColorStop(1, '#071426');
    ctx.globalAlpha = index % 2 === 0 ? 0.9 : 0.82;
    ctx.fillStyle = panel;
    ctx.fillRect(x + 3, 10, 122, 108);
    ctx.globalAlpha = 1;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(x + 12, 20, 74, 5);
    ctx.fillRect(x + 12, 34, 42, 4);

    ctx.fillStyle = 'rgba(3, 12, 28, 0.34)';
    ctx.beginPath();
    ctx.arc(x + 98, 54, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 98, 54, 11, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.fillRect(x + 12, 82, 104, 4);
  });

  ctx.strokeStyle = 'rgba(3, 10, 24, 0.9)';
  ctx.lineWidth = 4;
  for (let x = 0; x <= 1024; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 128);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(2, 8, 20, 0.88)';
  ctx.fillRect(0, 0, 1024, 8);
  ctx.fillRect(0, 120, 1024, 8);

  return finishTexture(canvas, {
    repeatX: 6,
    wrapX: THREE.RepeatWrapping,
  });
}

export function useStadiumTextures() {
  const textures = useMemo(
    () => ({
      grass: createGrassTexture(),
      pitch: createPitchTexture(),
      sky: createSkyTexture(),
      glow: createGlowTexture(),
      led: createLedTexture(),
    }),
    [],
  );

  useEffect(
    () => () => {
      Object.values(textures).forEach((texture) => texture?.dispose());
    },
    [textures],
  );

  return textures;
}
