// A red dot over the browser tab's icon, drawn on the site's own icon, so there
// is no second image to keep in step. Browsers that ignore icon changes
// (Safari) simply keep the plain one.
let plain = null; // the page's original icon, saved the first time
let dotted = null; // the drawn version, reused after the first time
let wanted = false;

function draw(href) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const size = 64;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const g = canvas.getContext("2d");
      g.drawImage(image, 0, 0, size, size);
      // A see-through ring around the dot keeps it apart from the icon on any tab color.
      const [x, y, r] = [size - 16, 16, 14];
      g.globalCompositeOperation = "destination-out";
      g.beginPath(); g.arc(x, y, r + 5, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = "source-over";
      g.fillStyle = "#e5484d";
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      resolve(canvas.toDataURL("image/png"));
    };
    image.onerror = reject;
    image.src = href;
  });
}

export async function setFaviconDot(on) {
  wanted = on;
  const link = document.querySelector("link[rel~='icon']");
  if (!link) return;
  plain ??= { href: link.href, type: link.type };
  if (!on) { link.type = plain.type; link.href = plain.href; return; }
  try {
    dotted ??= await draw(plain.href);
    // The user may have come back while it was being drawn.
    if (!wanted) return;
    link.type = "image/png";
    link.href = dotted;
  } catch { /* Keep the plain icon. */ }
}
