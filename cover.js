(() => {
  'use strict';

  const canvas = document.querySelector('#cover');
  const ctx = canvas.getContext('2d');
  const measurer = document.createElement('canvas').getContext('2d');
  const stage = document.querySelector('#stage');
  const selection = document.querySelector('#selection');
  const gridOverlay = document.querySelector('#grid-overlay');
  const gridToggle = document.querySelector('#grid-snap');
  const gridInput = document.querySelector('#grid-size');
  const dimensions = document.querySelector('#dimensions');
  const exportButton = document.querySelector('#export');
  const imageInput = document.querySelector('#image-input');
  const colorHex = document.querySelector('#color-hex');
  const colorPicker = document.querySelector('#color-picker');
  const colorError = document.querySelector('#color-error');
  const status = document.querySelector('#status');
  const ratioButtons = [...document.querySelectorAll('[data-ratio]')];
  const layerButtons = [...document.querySelectorAll('[data-layer]')];
  const textInputs = [...document.querySelectorAll('[data-text]')];

  const PAPER = '#ede5d7';
  const BLACK = '#000000';
  const FONT = '"Arial Black", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans CJK JP", sans-serif';
  const TEXT_IDS = ['title', 'season', 'month', 'subtitle'];
  const LAYER_ORDER = ['trapezoid', 'portrait', ...TEXT_IDS];

  function textLayer(x, y, size, maxWidth, stroke) {
    return { x, y, scale: 1, size, maxWidth, stroke };
  }

  const scenes = {
    wide: {
      width: 1920,
      height: 1080,
      suffix: '16x9',
      layers: {
        trapezoid: { x: 899, y: 257, scale: 1, width: 1021, height: 712, slant: 208 },
        portrait: { x: 842, y: 133, scale: 1, width: 1058, height: 875 },
        title: textLayer(126, 200, 166, 882, 3.2),
        season: textLayer(130, 391, 83, 799, 2),
        month: textLayer(123, 540, 244, 760, 4.2),
        subtitle: textLayer(126, 800, 90, 774, 2.7)
      }
    },
    classic: {
      width: 1600,
      height: 1200,
      suffix: '4x3',
      layers: {
        trapezoid: { x: 676, y: 274, scale: 1, width: 924, height: 813, slant: 219 },
        portrait: { x: 652, y: 318, scale: 1, width: 932, height: 800 },
        title: textLayer(80, 183, 151, 778, 3.2),
        season: textLayer(84, 388, 93, 724, 2),
        month: textLayer(77, 545, 238, 651, 4.2),
        subtitle: textLayer(80, 866, 83, 604, 2.7)
      }
    }
  };

  const texts = Object.fromEntries(textInputs.map(input => [input.dataset.text, input.value]));
  const textLayouts = new Map();
  let scene = scenes.wide;
  let theme = colorHex.value;
  let portrait = null;
  let portraitMask = null;
  let selectedId = null;
  let gesture = null;
  let gridSize = gridInput.valueAsNumber;
  let pendingUpload = 0;
  let uploadSequence = 0;

  function textMetrics(id, layer) {
    const text = texts[id];
    const cached = textLayouts.get(layer);
    if (cached?.text === text) return cached;

    let font = `900 ${layer.size}px ${FONT}`;
    measurer.font = font;
    let metrics = measurer.measureText(text);
    const fit = Math.min(1, (layer.maxWidth - layer.stroke) / Math.max(1, metrics.width));
    if (fit < 1) {
      font = `900 ${layer.size * fit}px ${FONT}`;
      measurer.font = font;
      metrics = measurer.measureText(text);
    }

    const stroke = layer.stroke * fit;
    const halfStroke = stroke / 2;
    const layout = {
      text,
      font,
      stroke,
      drawX: metrics.actualBoundingBoxLeft + halfStroke,
      baseline: metrics.actualBoundingBoxAscent + halfStroke,
      width: Math.max(28, metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight + stroke),
      height: Math.max(28, metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent + stroke)
    };

    textLayouts.set(layer, layout);
    return layout;
  }

  function baseSize(id, layer = scene.layers[id]) {
    if (TEXT_IDS.includes(id)) return textMetrics(id, layer);
    if (id === 'portrait' && portrait) {
      const width = portrait.naturalWidth;
      const height = portrait.naturalHeight;
      const fit = Math.min(layer.width / width, layer.height / height);
      return { width: width * fit, height: height * fit };
    }
    return layer;
  }

  function bounds(id) {
    const layer = scene.layers[id];
    const size = baseSize(id, layer);
    return { x: layer.x, y: layer.y, width: size.width * layer.scale, height: size.height * layer.scale };
  }

  function lightenHex(hex, whiteAmount) {
    const channels = [1, 3, 5].map(offset => {
      const channel = Number.parseInt(hex.slice(offset, offset + 2), 16);
      return Math.round(channel + (255 - channel) * whiteAmount).toString(16).padStart(2, '0');
    });
    return '#' + channels.join('');
  }

  function drawTrapezoid(layer) {
    const gradient = ctx.createLinearGradient(0, 0, 0, layer.height);
    gradient.addColorStop(0, lightenHex(theme, 0.67));
    gradient.addColorStop(1, theme);
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(layer.slant, 0);
    ctx.lineTo(layer.width, 0);
    ctx.lineTo(layer.width, layer.height);
    ctx.lineTo(0, layer.height);
    ctx.closePath();
    ctx.fill();
  }

  function drawText(id, layer) {
    const layout = textMetrics(id, layer);
    ctx.font = layout.font;
    ctx.lineJoin = 'round';
    ctx.lineWidth = layout.stroke;
    ctx.fillStyle = ctx.strokeStyle = id === 'subtitle' ? theme : BLACK;
    ctx.strokeText(layout.text, layout.drawX, layout.baseline);
    ctx.fillText(layout.text, layout.drawX, layout.baseline);
  }

  function render() {
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, scene.width, scene.height);

    for (const id of LAYER_ORDER) {
      const layer = scene.layers[id];
      ctx.save();
      ctx.translate(layer.x, layer.y);
      ctx.scale(layer.scale, layer.scale);
      if (id === 'trapezoid') {
        drawTrapezoid(layer);
      } else if (id === 'portrait') {
        if (portrait) {
          const { width, height } = baseSize(id, layer);
          ctx.drawImage(portrait, 0, 0, width, height);
        }
      } else {
        drawText(id, layer);
      }
      ctx.restore();
    }

    selection.hidden = !selectedId;
    if (selectedId) {
      const box = bounds(selectedId);
      selection.style.left = `${box.x / scene.width * 100}%`;
      selection.style.top = `${box.y / scene.height * 100}%`;
      selection.style.width = `${box.width / scene.width * 100}%`;
      selection.style.height = `${box.height / scene.height * 100}%`;
    }
  }

  function choose(id) {
    selectedId = id;
    for (const button of layerButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.layer === id));
    }
    render();
  }

  function setScene(key) {
    if (gesture) endGesture(gesture.pointerId);
    scene = scenes[key];
    canvas.width = scene.width;
    canvas.height = scene.height;
    stage.style.setProperty('--stage-max-width', `${scene.width / scene.height * 65}vh`);
    dimensions.textContent = `${scene.width} × ${scene.height} px`;
    for (const button of ratioButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.ratio === key));
    }
    updateGrid();
    render();
  }

  function updateGrid() {
    gridInput.disabled = !gridToggle.checked;
    gridOverlay.hidden = !gridToggle.checked || !gesture;
    gridOverlay.style.setProperty('--grid-width', `${gridSize / scene.width * 100}%`);
    gridOverlay.style.setProperty('--grid-height', `${gridSize / scene.height * 100}%`);
  }

  function eventPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * scene.width / rect.width,
      y: (event.clientY - rect.top) * scene.height / rect.height
    };
  }

  function hitLayer(point) {
    for (const id of [...LAYER_ORDER].reverse()) {
      if ((id === 'portrait' && !portrait) || (TEXT_IDS.includes(id) && !texts[id].trim())) continue;
      const box = bounds(id);
      const x = (point.x - box.x) / box.width;
      const y = (point.y - box.y) / box.height;
      if (x < 0 || x > 1 || y < 0 || y > 1) continue;
      if (id === 'trapezoid') {
        const layer = scene.layers[id];
        if (x < layer.slant / layer.width * (1 - y)) continue;
      }
      if (id === 'portrait' && portraitMask && !portraitMask(x, y)) continue;
      return id;
    }

    return null;
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function constrainPosition(value, min, max, step) {
    if (!step) return clamp(value, min, max);
    // Clamp to grid intersections inside the allowed range, including at the canvas edges.
    return clamp(Math.round(value / step), Math.ceil(min / step), Math.floor(max / step)) * step;
  }

  function snapResizeScale(scale, minScale, maxScale, axes) {
    // The dragged corner travels along a diagonal. A grid line on either axis
    // can snap the corner without moving the opposite corner or changing the aspect ratio.
    let closest = null;
    for (const [anchor, length] of axes) {
      const first = anchor + length * minScale;
      const last = anchor + length * maxScale;
      const min = Math.min(first, last);
      const max = Math.max(first, last);
      if (Math.ceil(min / gridSize) > Math.floor(max / gridSize)) continue;

      const position = constrainPosition(anchor + length * scale, min, max, gridSize);
      const candidate = clamp((position - anchor) / length, minScale, maxScale);
      if (closest === null || Math.abs(candidate - scale) < Math.abs(closest - scale)) {
        closest = candidate;
      }
    }
    return closest ?? scale;
  }

  function moveLayer(id, x, y, snap = false) {
    const layer = scene.layers[id];
    const box = bounds(id);
    const visibleX = Math.min(44, box.width);
    const visibleY = Math.min(44, box.height);
    const step = snap && gridToggle.checked ? gridSize : 0;
    layer.x = constrainPosition(x, visibleX - box.width, scene.width - visibleX, step);
    layer.y = constrainPosition(y, visibleY - box.height, scene.height - visibleY, step);
  }

  function startGesture(event) {
    if (event.button !== 0 || gesture) return;
    const point = eventPoint(event);
    const handle = event.target.closest('.handle');
    const id = handle ? selectedId : hitLayer(point);
    choose(id);
    if (!id) return;

    const box = bounds(id);
    const layer = scene.layers[id];
    gesture = { id, pointerId: event.pointerId, point, box, scale: layer.scale };

    if (handle) {
      const cornerX = Number(handle.dataset.x);
      const cornerY = Number(handle.dataset.y);
      gesture.resize = {
        cornerX,
        cornerY,
        anchorX: box.x + (1 - cornerX) * box.width,
        anchorY: box.y + (1 - cornerY) * box.height,
        vectorX: (2 * cornerX - 1) * box.width,
        vectorY: (2 * cornerY - 1) * box.height
      };
    }

    updateGrid();
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    stage.setPointerCapture(event.pointerId);
  }

  function updateGesture(event) {
    const point = eventPoint(event);
    if (!gesture) {
      if (event.pointerType === 'mouse') canvas.classList.toggle('can-move', Boolean(hitLayer(point)));
      return;
    }
    if (event.pointerId !== gesture.pointerId) return;

    const dx = point.x - gesture.point.x;
    const dy = point.y - gesture.point.y;
    if (!gesture.moved && dx === 0 && dy === 0) return;
    gesture.moved = true;
    const { id, box, scale, resize } = gesture;
    if (!resize) {
      moveLayer(id, box.x + dx, box.y + dy, true);
    } else {
      // Project the pointer displacement onto the starting diagonal to scale both axes equally.
      const { cornerX, cornerY, anchorX, anchorY, vectorX, vectorY } = resize;
      const projection = (dx * vectorX + dy * vectorY) / (vectorX ** 2 + vectorY ** 2);
      const size = baseSize(id);
      const minScale = Math.min(1, 22 / Math.min(size.width, size.height));
      const maxScale = 6000 / Math.max(size.width, size.height);
      const layer = scene.layers[id];
      const targetScale = clamp(scale * (1 + projection), minScale, maxScale);
      const axes = [[anchorX, vectorX / scale], [anchorY, vectorY / scale]];
      layer.scale = gridToggle.checked ? snapResizeScale(targetScale, minScale, maxScale, axes) : targetScale;
      layer.x = anchorX - (1 - cornerX) * size.width * layer.scale;
      layer.y = anchorY - (1 - cornerY) * size.height * layer.scale;
    }
    render();
  }

  function endGesture(pointerId) {
    if (gesture?.pointerId !== pointerId) return;
    gesture = null;
    updateGrid();
    if (stage.hasPointerCapture(pointerId)) stage.releasePointerCapture(pointerId);
  }

  function setStatus(message, error = false) {
    status.textContent = message;
    status.toggleAttribute('data-error', error);
  }

  function updateExportButton() {
    exportButton.disabled = !portrait || Boolean(pendingUpload);
  }

  function imageMask(image) {
    const mask = document.createElement('canvas');
    const scale = 256 / Math.max(image.naturalWidth, image.naturalHeight);
    mask.width = Math.max(1, Math.round(image.naturalWidth * scale));
    mask.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const maskCtx = mask.getContext('2d', { willReadFrequently: true });
    maskCtx.drawImage(image, 0, 0, mask.width, mask.height);
    const pixels = maskCtx.getImageData(0, 0, mask.width, mask.height).data;
    return (x, y) => {
      const column = Math.min(mask.width - 1, Math.floor(x * mask.width));
      const row = Math.min(mask.height - 1, Math.floor(y * mask.height));
      return pixels[(row * mask.width + column) * 4 + 3] > 24;
    };
  }

  function placePortrait(image) {
    portraitMask = imageMask(image);
    portrait = image;
    render();
  }

  async function loadImage(src) {
    const image = new Image();
    image.src = src;
    await image.decode();
    return image;
  }

  async function loadDefaultPortrait() {
    try {
      const image = await loadImage('./assets/november-team.png');
      if (!portrait) placePortrait(image);
    } catch {
      if (!portrait && !pendingUpload) setStatus('请选择一张图片。', true);
    }
    updateExportButton();
  }

  async function replacePortrait(file) {
    const ticket = ++uploadSequence;
    pendingUpload = ticket;
    updateExportButton();
    setStatus('正在读取图片…');
    const url = URL.createObjectURL(file);
    try {
      const image = await loadImage(url);
      if (ticket !== uploadSequence) return;
      if (gesture) endGesture(gesture.pointerId);
      placePortrait(image);
      choose('portrait');
      setStatus(file.name);
    } catch {
      if (ticket === uploadSequence) setStatus('无法读取这张图片，请尝试 PNG、JPEG 或 WebP。', true);
    } finally {
      URL.revokeObjectURL(url);
      if (ticket === pendingUpload) {
        pendingUpload = 0;
        updateExportButton();
      }
    }
  }

  function setTheme(value) {
    const valid = /^#[0-9a-f]{6}$/i.test(value);
    colorHex.setAttribute('aria-invalid', String(!valid));
    colorError.hidden = valid;
    if (valid) {
      theme = value.toLowerCase();
      colorPicker.value = theme;
      render();
    }
  }

  function exportPng() {
    const filename = `CoverMaker-${scene.suffix}.png`;
    try {
      canvas.toBlob(blob => {
        if (!blob) {
          setStatus('无法生成 PNG，请重试。', true);
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, 'image/png');
    } catch {
      setStatus('无法生成 PNG，请更换图片后重试。', true);
    }
  }

  for (const button of ratioButtons) {
    button.addEventListener('click', () => setScene(button.dataset.ratio));
  }
  for (const button of layerButtons) {
    button.addEventListener('click', () => {
      choose(button.dataset.layer);
      canvas.focus({ preventScroll: true });
    });
  }
  for (const input of textInputs) {
    input.addEventListener('focus', () => choose(input.dataset.text));
    input.addEventListener('input', () => {
      texts[input.dataset.text] = input.value;
      render();
    });
  }

  colorHex.addEventListener('input', () => setTheme(colorHex.value.trim()));
  colorPicker.addEventListener('input', () => {
    colorHex.value = colorPicker.value;
    setTheme(colorHex.value);
  });

  gridToggle.addEventListener('change', updateGrid);
  gridInput.addEventListener('input', () => {
    if (!gridInput.validity.valid || !Number.isInteger(gridInput.valueAsNumber)) return;
    gridSize = gridInput.valueAsNumber;
    updateGrid();
  });
  gridInput.addEventListener('blur', () => {
    gridInput.value = String(gridSize);
  });

  const arrows = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  canvas.addEventListener('keydown', event => {
    if (event.key === 'Escape') choose(null);
    if (!selectedId || !arrows[event.key]) return;
    event.preventDefault();
    const [x, y] = arrows[event.key];
    const step = event.shiftKey ? 10 : 1;
    const layer = scene.layers[selectedId];
    moveLayer(selectedId, layer.x + x * step, layer.y + y * step);
    render();
  });

  stage.addEventListener('pointerdown', startGesture);
  stage.addEventListener('pointermove', updateGesture);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stage.addEventListener(type, event => endGesture(event.pointerId));
  }
  document.querySelector('#upload').addEventListener('click', () => imageInput.click());
  imageInput.addEventListener('change', () => {
    const [file] = imageInput.files;
    imageInput.value = '';
    if (file) void replacePortrait(file);
  });
  exportButton.addEventListener('click', exportPng);

  setScene('wide');
  void loadDefaultPortrait();
})();

