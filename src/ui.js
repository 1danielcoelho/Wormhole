// The panel with the readout and the options.

const $ = (id) => document.getElementById(id);
export const EFFECTS = ['curved', 'gravity'];
export const SHOWN = ['throatGrid', 'mouthGrid', 'edgeGrid', 'skyGrid', 'groundGrid', 'walker', 'body', 'houses'];

export class UI {
  /** `onChange(settings)` is called after every change. */
  constructor(onChange) {
    this.settings = { effects: {}, show: {}, shape: {} };
    this.onChange = onChange;
    // The field of view is that of the longer side
    $('fov').value = innerWidth > innerHeight ? 95 : 85;
    $('panel').addEventListener('input', () => this.read());
    // On a phone the open options cover the joystick, so touching the view closes them
    const phone = matchMedia('(max-width: 600px), (max-height: 600px)');
    $('options').open = !phone.matches;
    $('view').addEventListener('pointerdown', () => {
      // Not at once: this touch must not land on a joystick that wasn't visible
      if (phone.matches) setTimeout(() => ($('options').open = false));
    });
    explain($('tip'));
    this.read();
  }

  read() {
    const { settings } = this;
    for (const name of EFFECTS) settings.effects[name] = $(name).checked;
    for (const name of SHOWN) settings.show[name] = $(name).checked;
    settings.shape = { radius: $('radius').valueAsNumber, length: $('length').valueAsNumber, width: $('width').valueAsNumber };
    // Doorways have no throat, and nothing curved around them
    for (const name of ['length', 'width', 'gravity', 'edgeGrid']) $(name).disabled = !settings.effects.curved;
    settings.fly = $('fly').checked;
    settings.fov = $('fov').valueAsNumber;
    settings.sensitivity = $('sensitivity').valueAsNumber;
    $('length-value').textContent = `${settings.shape.length.toFixed(1)} m`;
    $('radius-value').textContent = `${settings.shape.radius.toFixed(2)} m`;
    $('width-value').textContent = `${settings.shape.width.toFixed(1)} m`;
    $('fov-value').textContent = `${settings.fov}°`;
    $('sensitivity-value').textContent = settings.sensitivity.toFixed(1);
    $('crosshair').hidden = !$('crosshair-toggle').checked;
    $('jump').textContent = settings.fly ? 'Up' : 'Jump';
    this.onChange(settings);
  }

  /** Move the slider for the length of the throat. */
  nudgeLength(amount) {
    if ($('length').disabled) return;
    $('length').value = $('length').valueAsNumber + amount;
    this.read();
  }

  toggleFlying() {
    $('fly').checked = !$('fly').checked;
    this.read();
  }

  updateHud(distance) {
    $('distance').textContent = `${distance.toFixed(1)} m`;
  }
}

/** Explanations behind the question marks: shown while the mouse is on one, or after a tap. */
function explain(box) {
  let open = null;
  const show = (mark) => {
    open = mark;
    box.hidden = !mark;
    if (!mark) return;
    box.textContent = mark.dataset.tip;
    const at = mark.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = box;
    const below = at.bottom + 8;
    box.style.left = `${Math.max(8, Math.min(at.left - 20, innerWidth - width - 8))}px`;
    box.style.top = `${below + height < innerHeight ? below : Math.max(8, at.top - height - 8)}px`;
  };
  for (const mark of document.querySelectorAll('[data-tip]')) {
    mark.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && show(mark));
    mark.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && show(null));
    mark.addEventListener('click', () => show(open === mark && !mark.matches(':hover') ? null : mark));
    mark.addEventListener('blur', () => show(null));
  }
  document.addEventListener('pointerdown', (e) => {
    if (open && !open.contains(e.target)) show(null);
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && show(null));
  $('panel').addEventListener('scroll', () => show(null));
}
