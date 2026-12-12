// Draw once at print resolution. The CSS crop keeps the sun in view on narrow screens.
export function printCover(canvas, date) {
  const c = canvas.getContext('2d');
  let seed = Number(date.replaceAll('-', '')) || 42;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const w = 1050, h = 250;
  canvas.width = w * 2;
  canvas.height = h * 2;
  c.scale(2, 2);
  c.fillStyle = '#efe9db';
  c.fillRect(0, 0, w, h);
  const sun = 769;
  c.fillStyle = '#ea5029';
  c.beginPath();
  c.arc(sun, 116, 77, 0, 2 * Math.PI);
  c.fill();

  function ridge(points, color, rough, pines = false) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(points[0][0], h);
    let noise = 0;
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1], [x1, y1] = points[i];
      for (let x = x0; x < x1; x += .55) {
        noise = noise * .93 + (rand() - .5) * rough;
        const y = y0 + (y1 - y0) * (x - x0) / (x1 - x0) + noise;
        c.lineTo(x, y);
        if (pines && rand() > .7) {
          const size = rand() ** 2 * 16 + 2;
          c.lineTo(x + 1, y - size);
          c.lineTo(x + 2, y);
        }
      }
    }
    c.lineTo(points.at(-1)[0], h);
    c.fill();
  }
  ridge([[300,245],[490,173],[525,180],[600,135],[625,142],[651,125],[706,155],[759,157],[872,94],[924,125],[1010,70],[1050,65]], '#d6caba', 1.8);
  ridge([[306,250],[500,199],[571,154],[651,190],[692,181],[764,197],[849,141],[900,143],[982,84],[1050,112]], '#96a6a0', 2);
  ridge([[360,250],[490,203],[529,194],[650,189],[712,207],[860,174],[898,146],[928,150],[978,124],[1050,78]], '#526f6d', 2.4);
  c.fillStyle = '#dbd7c4';
  c.fillRect(420, 202, 630, 48);
  for (let i = 0; i < 930; i++) {
    const x = 440 + rand() * 610;
    c.fillStyle = Math.abs(sun - x) < rand() * 53 ? '#ee744a' : rand() < .4 ? '#fcf3da' : '#879a8f';
    c.fillRect(x, 202 + rand() * 48, rand() * 24, .3 + rand() * .85);
  }
  ridge([[430,250],[465,219],[566,203],[607,215],[675,229],[732,250]], '#345553', 1.5, true);
  ridge([[787,250],[850,222],[883,223],[948,183],[990,181],[1050,130]], '#173738', 2.1, true);
  ridge([[360,250],[460,215],[535,237],[612,250]], '#173738', 2, true);
  c.fillStyle = '#172724';
  for (const [x,y,s] of [[580,86,1],[610,70,.69],[646,72,.47],[557,105,.46],[628,94,.53]]) {
    c.save();
    c.translate(x,y);
    c.scale(s,s);
    c.rotate(rand() * .6 - .3);
    c.beginPath();
    c.moveTo(-11,-5);
    c.quadraticCurveTo(-2,-4,0,0);
    c.quadraticCurveTo(2,-4,12,-4);
    c.quadraticCurveTo(4,-3,0,3);
    c.fill();
    c.restore();
  }
  const fade = c.createLinearGradient(300, 0, 560, 0);
  fade.addColorStop(0,'#efe9db');
  fade.addColorStop(1,'#efe9db00');
  c.fillStyle = fade;
  c.fillRect(0,0,w,h);
  const pixels = c.getImageData(0,0,canvas.width,canvas.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const grain = (rand() - .5) * 26;
    for (let j = 0; j < 3; j++) pixels.data[i+j] += grain;
  }
  c.putImageData(pixels,0,0);
}
