// A different print for each issue without a publisher-supplied lead image.
export function printCover(canvas, date) {
  const c = canvas.getContext('2d');
  const n = Number(date.replaceAll('-', ''));
  const { sin, cos, PI } = Math;
  const hue = [223, 9, 171, 255, 203][n % 5];
  const phase = n * 2.4;
  canvas.width = 1320;
  canvas.height = 880;
  c.translate(660,440);
  const bg = c.createLinearGradient(-600,-440,540,440);
  bg.addColorStop(0,`hsl(${hue+10} 55% 87%)`);
  bg.addColorStop(1,`hsl(${hue-28} 70% 96%)`);
  c.fillStyle = bg;
  c.fillRect(-660,-440,1320,880);

  const slices = [];
  for (let i = 0; i < 840; i++) {
    const t = i * PI / 420;
    const a = 2*t + phase;
    const r = 357 + 168*cos(3*t);
    const x = r*cos(a), y = r*sin(a), z = 180*sin(3*t);
    const dx = -504*sin(3*t)*cos(a) - 2*y;
    const dy = -504*sin(3*t)*sin(a) + 2*x;
    const angle = Math.atan2(dy,dx);
    slices.push({ x, y, z, angle, t });
  }
  slices.sort((a,b) => a.z-b.z);
  for (const {x,y,z,angle,t} of slices) {
    c.save();
    c.translate(x*1.12,y*.84);
    c.rotate(angle);
    const radius = 126 + 42*sin(5*t + phase);
    const light = 38 + z*.08 + 12*cos(angle);
    const tint = hue + 17*sin(t*3) - 15;
    const ink = c.createLinearGradient(0,-radius,0,radius);
    ink.addColorStop(0,`hsl(${tint-20} 95% ${light+27}%)`);
    ink.addColorStop(.28,`hsl(${tint} 97% ${light+9}%)`);
    ink.addColorStop(.8,`hsl(${hue+12} 88% ${Math.max(9,light-23)}%)`);
    ink.addColorStop(1,`hsl(${hue+28} 86% ${light}%)`);
    c.beginPath();
    c.ellipse(0,0,14+48*Math.abs(cos(3*t)),radius,.6*sin(4*t),0,2*PI);
    c.fillStyle = ink;
    c.fill();
    c.strokeStyle = '#ffffff70';
    c.lineWidth = 1.2;
    c.stroke();
    c.restore();
  }
}
