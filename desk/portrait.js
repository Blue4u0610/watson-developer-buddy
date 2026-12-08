/* One visible surface for the character. Switch drawings at the bottom of a
   short nod; blending two silhouettes would leave the old hairline visible. */
const Portrait = (() => {
  const bust = document.getElementById("listener");
  const fallback = bust.querySelector("img");
  const canvas = bust.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const facing = new Image(), thought = new Image();
  facing.src = fallback.src;
  thought.src = "assets/thinking.webp";
  let drawing = facing, pose = "idle", dip = 0, voice = 0;
  let frame = 0, previous = 0, spokenAt = 0, until = 0;

  function available(img) { return img.complete && img.naturalWidth > 0 }
  function target() { return pose === "thinking" && available(thought) ? thought : facing }

  // Only stretch the opaque ink below the moustache. The hair and surrounding
  // transparent space are sampled directly from the active illustration.
  function drawMouth(open) {
    const x = 278, w = 67, top = 187, lip = 195, chin = 219;
    const offset = 3.4 * open;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(311, 202, 32, 15, 0, 0, 2 * Math.PI);
    ctx.clip();
    ctx.drawImage(facing, x, top, w, lip-top, x, top, w, lip-top+offset);
    ctx.drawImage(facing, x, lip, w, chin-lip, x, lip+offset, w, chin-lip-offset);
    ctx.restore();
  }

  function paint(now) {
    if (!available(drawing)) return;
    if (!ctx) { fallback.src = drawing.src; return }
    const w = canvas.width, h = canvas.height;
    const t = (now - spokenAt) / 1000;
    const nod = 0.5 + 0.5 * Math.sin(t * 3.7);
    ctx.resetTransform();
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w/2, h);
    ctx.rotate(-.008*dip + .003*voice*Math.sin(t*2.4));
    ctx.scale(1, 1 - .012*dip - .004*voice*nod);
    ctx.translate(-w/2, -h);
    ctx.drawImage(drawing, 0, 0, w, h);
    if (drawing === facing && voice > .005) {
      const syllable = .5 + .5*Math.sin(t*19.5 + .95*Math.sin(t*6.2));
      const phrase = Math.min(1, Math.max(0, Math.sin(t*3.25 + .8) + .65));
      drawMouth(voice * syllable * phrase);
    }
    ctx.restore();
    fallback.hidden = true;
    canvas.hidden = false;
  }

  function tick(now) {
    frame = 0;
    if (pose === "speaking" && now >= until) {
      pose = "idle";
      bust.dataset.pose = pose;
    }
    const dt = previous ? Math.min(64, now - previous) : 16;
    previous = now;
    const next = target();
    const swapping = next !== drawing;
    if (reduced.matches || !ctx) {
      drawing = next; dip = 0; voice = 0;
    } else {
      dip += ((swapping ? 1 : 0) - dip) * (1 - Math.exp(-dt / (swapping ? 36 : 62)));
      if (swapping && dip >= .88) drawing = next;
      voice += ((pose === "speaking" && drawing === facing ? 1 : 0) - voice) * (1 - Math.exp(-dt/95));
      if (dip < .002) dip = 0;
      if (voice < .002) voice = 0;
    }
    paint(now);
    if (drawing !== target() || dip || voice || pose === "speaking") wake();
    else previous = 0;
  }

  function wake() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function set(next) {
    pose = next; bust.dataset.pose = next; wake();
  }
  function speak(text) {
    spokenAt = performance.now();
    until = spokenAt + Math.min(4700, Math.max(1650, 1100 + text.length*20));
    if (document.hidden || reduced.matches) { reset(); return }
    set("speaking");
  }
  function reset() {
    cancelAnimationFrame(frame);
    frame = 0; previous = 0; dip = 0; voice = 0; until = 0;
    pose = "idle"; bust.dataset.pose = pose; drawing = facing;
    paint(performance.now());
  }
  for (const img of [facing, thought]) img.decode().then(wake).catch(() => {});
  document.addEventListener("visibilitychange", () => {
    cancelAnimationFrame(frame);frame = 0;previous = 0;wake();
  });
  reduced.addEventListener("change", wake);
  return {set, speak, reset};
})();
