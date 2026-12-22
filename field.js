(() =>
{
  const ACTIONS = [
    { name: "forward", v: 0.20, w: 0 },
    { name: "left", v: 0.12, w: 1.5 },
    { name: "right", v: 0.12, w: -1.5 },
    { name: "turning left", v: 0, w: 2.5 },
    { name: "turning right", v: 0, w: -2.5 }
  ];
  const TICK = 0.05;
  const SUBSTEPS = 5;
  const DT = TICK / SUBSTEPS;
  const RADIUS = 0.115;
  const SENSOR_FORWARD = 0.09;
  const SENSOR_ANGLE = 0.55;
  const BOX = 0.075;
  const MAX_BOXES = 8;
  const NAV = 56;

  const field = document.getElementById("field");
  const canvas = document.getElementById("mat");
  const ctx = canvas.getContext("2d");
  const intro = document.getElementById("intro");
  const panel = document.querySelector(".panel");
  const readout = document.getElementById("readout");
  const pauseButton = document.getElementById("pause");

  let scale = 250;
  let pixelWidth = 0;
  let pixelHeight = 0;
  let bounds = { x0: 0, x1: 1, y0: 0, y1: 1 };
  let textBlocks = [];
  let boxes = [];
  let trail = [];
  let robot = null;
  let history = null;
  let ranges = [4, 4, 4];
  let action = 0;
  let paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let visible = true;
  let last = 0;
  let pending = 0;
  let substep = 0;
  let stuck = 0;
  let ticks = 0;

  function obstacles()
  {
    return textBlocks.concat(boxes);
  }

  function clearance(x, y)
  {
    let best = Math.min(x - bounds.x0, bounds.x1 - x, y - bounds.y0, bounds.y1 - y);
    for (const o of obstacles())
    {
      const dx = Math.max(Math.abs(x - o.x) - o.w, 0);
      const dy = Math.max(Math.abs(y - o.y) - o.h, 0);
      best = Math.min(best, Math.hypot(dx, dy));
    }
    return best;
  }

  function cast(x, y, angle)
  {
    const dx = Math.cos(angle) || 1e-9;
    const dy = Math.sin(angle) || 1e-9;
    let best = Math.min(4,
      ((dx > 0 ? bounds.x1 : bounds.x0) - x) / dx,
      ((dy > 0 ? bounds.y1 : bounds.y0) - y) / dy);
    for (const o of obstacles())
    {
      const a = (o.x - o.w - x) / dx;
      const b = (o.x + o.w - x) / dx;
      const c = (o.y - o.h - y) / dy;
      const d = (o.y + o.h - y) / dy;
      const near = Math.max(Math.min(a, b), Math.min(c, d));
      const far = Math.min(Math.max(a, b), Math.max(c, d));
      if (far >= near && near >= 0 && near < best)
      {
        best = near;
      }
    }
    return Math.max(best, 0);
  }

  function sensorPose(i)
  {
    const side = (1 - i) * 0.03;
    const c = Math.cos(robot.th);
    const s = Math.sin(robot.th);
    return {
      x: robot.x + SENSOR_FORWARD * c - side * s,
      y: robot.y + SENSOR_FORWARD * s + side * c,
      a: robot.th + (1 - i) * SENSOR_ANGLE
    };
  }

  function sense()
  {
    return [0, 1, 2].map(i =>
    {
      const p = sensorPose(i);
      let best = 4;
      for (let k = -2; k <= 2; k++)
      {
        best = Math.min(best, cast(p.x, p.y, p.a + k * 0.1178));
      }
      return best > 1.2 ? 4 : Math.max(best, 0.05);
    });
  }

  function decide()
  {
    if (!history)
    {
      history = [ranges, ranges, ranges];
    }
    else
    {
      history = [ranges, history[0], history[1]];
    }
    let x = history.flat().map(r => Math.min(r / 1.5, 1));
    for (const layer of POLICY.layers)
    {
      x = layer.W.map((row, i) =>
      {
        const sum = row.reduce((total, weight, j) => total + weight * x[j], layer.b[i]);
        return layer.act === "tanh" ? Math.tanh(sum) : sum;
      });
    }
    return x.indexOf(Math.max(...x));
  }

  function control()
  {
    ranges = sense();
    action = decide();
    let v = ACTIONS[action].v;
    const w = ACTIONS[action].w;
    if (ranges[1] < 0.07 && v > 0)
    {
      v = 0;
    }
    const wheel = speed => Math.abs(speed) < 0.05 ? 0 : Math.sign(speed) * 0.24 * Math.max(1, Math.abs(speed) / 0.2);
    robot.targetLeft = wheel(v - w * 0.065);
    robot.targetRight = wheel(v + w * 0.065);
    trail.push({ x: robot.x, y: robot.y, n: ticks });
    ticks++;
    if (trail.length > 260)
    {
      trail.shift();
    }
  }

  function move()
  {
    robot.vl += (robot.targetLeft - robot.vl) * 0.1;
    robot.vr += (robot.targetRight - robot.vr) * 0.1;
    robot.th += (robot.vr - robot.vl) / 0.13 * DT;
    const v = (robot.vl + robot.vr) / 2;
    const x = robot.x + v * Math.cos(robot.th) * DT;
    const y = robot.y + v * Math.sin(robot.th) * DT;
    const now = clearance(robot.x, robot.y);
    const next = clearance(x, y);
    if (next > RADIUS || next >= now)
    {
      robot.x = x;
      robot.y = y;
      stuck = 0;
    }
    else
    {
      stuck += DT;
    }
    if (stuck > 4)
    {
      place();
    }
  }

  function place()
  {
    let best = null;
    for (let i = 0; i < 400; i++)
    {
      const x = bounds.x0 + Math.random() * (bounds.x1 - bounds.x0);
      const y = bounds.y0 + Math.random() * (bounds.y1 - bounds.y0);
      const room = clearance(x, y);
      if (!best || room > best.room)
      {
        best = { x, y, room };
      }
    }
    robot = { x: best.x, y: best.y, th: Math.random() * 6.283, vl: 0, vr: 0, targetLeft: 0, targetRight: 0 };
    history = null;
    trail = [];
    stuck = 0;
    ranges = sense();
  }

  function layout()
  {
    const box = field.getBoundingClientRect();
    if (box.width === pixelWidth && box.height === pixelHeight && robot)
    {
      return;
    }
    const narrow = box.width <= 760;
    const oldWidth = pixelWidth;
    pixelWidth = box.width;
    pixelHeight = box.height;
    scale = narrow ? 200 : 250;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(pixelWidth * ratio);
    canvas.height = Math.round(pixelHeight * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    const textBox = intro.getBoundingClientRect();
    const top = narrow ? textBox.bottom - box.top + 20 : NAV;
    bounds = {
      x0: 0,
      x1: pixelWidth / scale,
      y0: panel.offsetHeight / scale,
      y1: (pixelHeight - top) / scale
    };
    textBlocks = [];
    if (!narrow)
    {
      for (const element of intro.children)
      {
        const range = document.createRange();
        range.selectNodeContents(element);
        const r = range.getBoundingClientRect();
        textBlocks.push({
          x: (r.left + r.width / 2 - box.left) / scale,
          y: (pixelHeight - (r.top + r.height / 2 - box.top)) / scale,
          w: (r.width / 2 + 8) / scale,
          h: (r.height / 2 + 6) / scale
        });
      }
    }
    boxes = boxes.filter(b => b.x < bounds.x1 - BOX && b.y > bounds.y0 + BOX && b.y < bounds.y1 - BOX);
    if (!robot || oldWidth !== pixelWidth || clearance(robot.x, robot.y) < RADIUS)
    {
      if (!robot && !boxes.length)
      {
        seedBoxes(narrow);
      }
      place();
    }
    draw();
  }

  function seedBoxes(narrow)
  {
    const width = bounds.x1 - bounds.x0;
    const height = bounds.y1 - bounds.y0;
    const spots = narrow ? [[0.3, 0.45], [0.72, 0.6]] : [[0.68, 0.7], [0.83, 0.38], [0.62, 0.27]];
    for (const spot of spots)
    {
      const x = bounds.x0 + spot[0] * width;
      const y = bounds.y0 + spot[1] * height;
      if (clearance(x, y) > 0.2)
      {
        boxes.push({ x, y, w: BOX, h: BOX, tilt: boxes.length * 0.9 });
      }
    }
  }

  function px(x)
  {
    return x * scale;
  }

  function py(y)
  {
    return pixelHeight - y * scale;
  }

  function drawMat()
  {
    ctx.fillStyle = "#14544e";
    ctx.fillRect(0, 0, pixelWidth, pixelHeight);
    const step = scale / 10;
    ctx.lineWidth = 1;
    for (let i = 0; i * step <= pixelWidth; i++)
    {
      ctx.strokeStyle = i % 5 ? "rgba(127,196,180,.11)" : "rgba(127,196,180,.3)";
      ctx.beginPath();
      ctx.moveTo(Math.round(i * step) + 0.5, 0);
      ctx.lineTo(Math.round(i * step) + 0.5, pixelHeight);
      ctx.stroke();
    }
    for (let i = 0; i * step <= pixelHeight; i++)
    {
      ctx.strokeStyle = i % 5 ? "rgba(127,196,180,.11)" : "rgba(127,196,180,.3)";
      ctx.beginPath();
      ctx.moveTo(0, Math.round(pixelHeight - i * step) + 0.5);
      ctx.lineTo(pixelWidth, Math.round(pixelHeight - i * step) + 0.5);
      ctx.stroke();
    }
  }

  function drawTrail()
  {
    ctx.lineWidth = 4;
    ctx.setLineDash([]);
    for (let i = 1; i < trail.length; i++)
    {
      if (Math.floor(trail[i].n / 6) % 2)
      {
        continue;
      }
      ctx.strokeStyle = `rgba(255,198,41,${0.6 * i / trail.length})`;
      ctx.beginPath();
      ctx.moveTo(px(trail[i - 1].x), py(trail[i - 1].y));
      ctx.lineTo(px(trail[i].x), py(trail[i].y));
      ctx.stroke();
    }
  }

  function drawSensors()
  {
    for (let i = 0; i < 3; i++)
    {
      const p = sensorPose(i);
      const reach = Math.min(ranges[i], 1.2);
      const close = ranges[i] < 0.35;
      ctx.fillStyle = close ? "rgba(255,198,41,.42)" : "rgba(214,245,236,.13)";
      ctx.beginPath();
      ctx.moveTo(px(p.x), py(p.y));
      ctx.arc(px(p.x), py(p.y), reach * scale, -p.a - 0.2356, -p.a + 0.2356);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawBoxes()
  {
    for (const b of boxes)
    {
      const size = BOX * 2 * scale;
      const x = px(b.x) - size / 2;
      const y = py(b.y) - size / 2;
      ctx.fillStyle = "rgba(6,32,29,.4)";
      ctx.fillRect(x + 5, y + 6, size, size);
      ctx.fillStyle = "#c99a62";
      ctx.fillRect(x, y, size, size);
      ctx.fillStyle = "#e6c79a";
      ctx.fillRect(x, y + size * 0.41, size, size * 0.18);
      ctx.strokeStyle = "#946a39";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 0.75, y + 0.75, size - 1.5, size - 1.5);
    }
  }

  function drawRobot()
  {
    const u = scale;
    ctx.save();
    ctx.translate(px(robot.x), py(robot.y));
    ctx.rotate(-robot.th);
    ctx.fillStyle = "rgba(6,32,29,.4)";
    ctx.fillRect(-0.105 * u + 4, -0.06 * u + 6, 0.21 * u, 0.12 * u);
    ctx.fillStyle = "#0d1f1d";
    ctx.fillRect(-0.075 * u, -0.078 * u, 0.075 * u, 0.026 * u);
    ctx.fillRect(-0.075 * u, 0.052 * u, 0.075 * u, 0.026 * u);
    ctx.fillStyle = "#ffc629";
    ctx.beginPath();
    ctx.roundRect(-0.105 * u, -0.052 * u, 0.21 * u, 0.104 * u, 0.014 * u);
    ctx.fill();
    ctx.fillStyle = "#1f7a4d";
    ctx.fillRect(-0.085 * u, -0.032 * u, 0.095 * u, 0.064 * u);
    ctx.fillStyle = "#d9e4e0";
    ctx.fillRect(-0.052 * u, -0.014 * u, 0.028 * u, 0.028 * u);
    ctx.fillStyle = "#12302d";
    for (let i = 0; i < 3; i++)
    {
      ctx.save();
      ctx.translate(0.088 * u, (i - 1) * 0.033 * u);
      ctx.rotate((i - 1) * SENSOR_ANGLE);
      ctx.fillRect(-0.006 * u, -0.012 * u, 0.014 * u, 0.024 * u);
      ctx.restore();
    }
    ctx.restore();
  }

  function draw()
  {
    drawMat();
    drawTrail();
    drawSensors();
    drawBoxes();
    drawRobot();
  }

  function showReadout()
  {
    const text = r => r > 1.2 ? "clear" : Math.round(r * 100) + " cm";
    readout.textContent = `Left ${text(ranges[0])}, ahead ${text(ranges[1])}, right ${text(ranges[2])}: ${ACTIONS[action].name}`;
  }

  function step()
  {
    if (substep === 0)
    {
      control();
      if (ticks % 4 === 0)
      {
        showReadout();
      }
    }
    move();
    substep = (substep + 1) % SUBSTEPS;
  }

  function frame(time)
  {
    if (!paused && visible)
    {
      pending += Math.min((time - last) / 1000, 0.1);
      while (pending >= DT)
      {
        step();
        pending -= DT;
      }
      draw();
    }
    last = time;
    requestAnimationFrame(frame);
  }

  function addBox(x, y)
  {
    const cx = Math.min(Math.max(x, bounds.x0 + BOX), bounds.x1 - BOX);
    const cy = Math.min(Math.max(y, bounds.y0 + BOX), bounds.y1 - BOX);
    const onText = textBlocks.some(t => Math.abs(cx - t.x) < t.w + BOX && Math.abs(cy - t.y) < t.h + BOX);
    if (onText || Math.hypot(cx - robot.x, cy - robot.y) < RADIUS + BOX * 1.5)
    {
      return false;
    }
    boxes.push({ x: cx, y: cy, w: BOX, h: BOX });
    if (boxes.length > MAX_BOXES)
    {
      boxes.shift();
    }
    draw();
    return true;
  }

  function setPaused(value)
  {
    paused = value;
    pauseButton.textContent = paused ? "Drive" : "Pause";
  }

  canvas.addEventListener("click", event =>
  {
    const box = canvas.getBoundingClientRect();
    const x = (event.clientX - box.left) / scale;
    const y = (pixelHeight - (event.clientY - box.top)) / scale;
    if (y > bounds.y1)
    {
      return;
    }
    const hit = boxes.findIndex(b => Math.abs(b.x - x) < BOX && Math.abs(b.y - y) < BOX);
    if (hit >= 0)
    {
      boxes.splice(hit, 1);
      draw();
      return;
    }
    addBox(x, y);
  });

  document.getElementById("add").addEventListener("click", () =>
  {
    const ahead = 0.45;
    const preferred = addBox(robot.x + ahead * Math.cos(robot.th), robot.y + ahead * Math.sin(robot.th));
    for (let i = 0; !preferred && i < 60; i++)
    {
      const x = bounds.x0 + Math.random() * (bounds.x1 - bounds.x0);
      const y = bounds.y0 + Math.random() * (bounds.y1 - bounds.y0);
      if (addBox(x, y))
      {
        break;
      }
    }
  });

  document.getElementById("clear").addEventListener("click", () =>
  {
    boxes = [];
    draw();
  });

  pauseButton.addEventListener("click", () => setPaused(!paused));
  new IntersectionObserver(entries => { visible = entries[0].isIntersecting; }).observe(field);
  addEventListener("resize", layout);

  setPaused(paused);
  document.fonts.ready.then(() =>
  {
    layout();
    showReadout();
    requestAnimationFrame(time =>
    {
      last = time;
      requestAnimationFrame(frame);
    });
  });
})();
