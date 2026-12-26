/** Mapa orientado según la marcha: calles, sentidos, nombre y señal del límite vigente. */
import type { CityDrive } from './drive.ts';
import { speedLimit } from './limits.ts';

export function drawMinimap(g: CanvasRenderingContext2D, d: CityDrive): void {
  const { x, y, psi } = d.car.chassis, size = g.canvas.width, k = size / 260;
  g.fillStyle = '#e9e5dc'; g.fillRect(0, 0, size, size);
  g.save();
  g.translate(size / 2, size * 0.65);
  g.rotate(psi - Math.PI / 2);
  g.scale(k, -k);
  g.translate(-x, -y);
  g.lineCap = 'round';
  for (const s of d.near(x, y, 4)) {
    g.strokeStyle = '#8b9099'; g.lineWidth = 7;
    g.beginPath(); g.moveTo(s.ax, s.ay); g.lineTo(s.ax + s.dx, s.ay + s.dy); g.stroke();
    const len = Math.hypot(s.dx, s.dy);
    if (len < 20 || (s.road.oneway !== 'yes' && s.road.oneway !== '-1')) continue;
    const dir = s.road.oneway === '-1' ? -1 : 1, ux = (s.dx / len) * dir, uy = (s.dy / len) * dir, mx = s.ax + s.dx / 2, my = s.ay + s.dy / 2;
    g.strokeStyle = '#fff'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(mx - ux * 4 - uy * 2.5, my - uy * 4 + ux * 2.5); g.lineTo(mx, my); g.lineTo(mx - ux * 4 + uy * 2.5, my - uy * 4 - ux * 2.5); g.stroke();
  }
  g.restore();
  g.fillStyle = '#1565c0';
  g.beginPath(); g.moveTo(size / 2, size * 0.65 - 10); g.lineTo(size / 2 + 6, size * 0.65 + 8); g.lineTo(size / 2 - 6, size * 0.65 + 8); g.fill();
  const n = d.nearest(x, y);
  if (!n) return;
  const limit = speedLimit(n.road);
  g.textAlign = 'center';
  g.fillStyle = '#111c'; g.fillRect(0, size - 24, size, 24);
  g.fillStyle = '#fff'; g.font = '13px sans-serif'; g.fillText(n.road.name ?? 'Vía sin nombre', size / 2, size - 8);
  if (!limit.kmh) return;
  g.beginPath(); g.arc(28, 28, 21, 0, 7); g.fillStyle = '#fff'; g.fill();
  g.lineWidth = 5; g.strokeStyle = '#c4161c'; g.setLineDash(limit.inferred ? [6, 3] : []); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#111'; g.font = 'bold 18px sans-serif'; g.fillText(String(limit.kmh), 28, 35);
}
