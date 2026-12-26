/* =========================================================
   Cuestionario de adopción — page web du questionnaire PDF.
   Les questions viennent de data/cuestionario.json : le refuge
   peut les modifier sans toucher à ce fichier.
   ========================================================= */
(() => {
'use strict';

const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const params = new URLSearchParams(location.search);
const guardado = localStorage.getItem('idioma');
let IDIOMA = ['es', 'en'].includes(params.get('lang')) ? params.get('lang')
           : (['es', 'en'].includes(guardado) ? guardado : 'es');

const ESPECIE = ['perro', 'gato', 'hogar'].includes(params.get('especie')) ? params.get('especie') : 'perro';
const ES_HOGAR = ESPECIE === 'hogar';
const T0 = Date.now();                          // para el tiempo mínimo de relleno que pide el servidor (anti-robots)          // familia de acogida : sin «¿para qué peludo?», otros textos

let CONFIG = null, CUESTIONARIO = null;

function t(clave, vars = {}) {
  const dic = window.TEXTOS[IDIOMA] || window.TEXTOS.es;
  let s = dic[clave] ?? window.TEXTOS.es[clave] ?? clave;
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll('{' + k + '}', v);
  return s;
}

const enlaceWA = msg =>
  `https://wa.me/${(CONFIG?.contacto?.whatsapp || '').replace(/\D/g, '')}?text=${encodeURIComponent(msg)}`;

/* ---------------- Rendu des questions ---------------- */
function campo(p) {
  const id = `q${String(p.n).padStart(2, '0')}`;
  const etiqueta = esc(p[IDIOMA] || p.es);

  if (p.tipo === 'sino') {
    /* Sí / No y nada más. Solo una pregunta (hogar, nº 25) pide además una fecha : lleva «ph» y conserva su campo de texto.
       «opcional» : se puede dejar en blanco (p. ej. «si ya tienes mascota(s)…» cuando no se tiene ninguna). */
    const req = p.opcional ? '' : ' required';
    const comentario = p.ph
      ? `<input class="cue-comentario" name="${id}_c" placeholder="${esc(p.ph[IDIOMA] || p.ph.es)}">` : '';
    return `<div class="cue-p" data-q="${id}"${p.opcional ? ' data-opcional' : ''}>
      <p class="cue-p__label"><span class="cue-p__n">${p.n}</span>${etiqueta}</p>
      <div class="cue-sino">
        <label class="cue-sino__op"><input type="radio" name="${id}" value="si"${req}><span>${esc(t('cue.si'))}</span></label>
        <label class="cue-sino__op"><input type="radio" name="${id}" value="no"${req}><span>${esc(t('cue.no'))}</span></label>
      </div>${comentario}
    </div>`;
  }

  if (p.tipo === 'multi') {
    /* casillas sin «name» : no se envían tal cual, textoCuestionario() las recoge en el texto del correo */
    const ops = (p.opciones || []).map((o, k) =>
      `<label class="casilla"><input type="checkbox" data-op="${k}"><span>${esc(o[IDIOMA] || o.es)}</span></label>`).join('');
    return `<div class="cue-p cue-p--multi" data-q="${id}" data-multi${p.opcional ? ' data-opcional' : ''} role="group" aria-labelledby="${id}-l">
      <p class="cue-p__label" id="${id}-l"><span class="cue-p__n">${p.n}</span>${etiqueta}</p>
      <div class="casillas cue-multi">${ops}</div>
    </div>`;
  }

  const control = p.tipo === 'largo'
    ? `<textarea id="${id}" name="${id}" required rows="3"></textarea>`
    : `<input id="${id}" name="${id}" required>`;

  return `<div class="cue-p" data-q="${id}">
    <label class="cue-p__label" for="${id}"><span class="cue-p__n">${p.n}</span>${etiqueta}</label>
    ${control}
  </div>`;
}

function pintar() {
  const bloque = CUESTIONARIO[ESPECIE];
  const secciones = bloque?.secciones || [];

  if (!secciones.length) {                 // questionnaire chat pas encore prêt
    $('#cue-no-disponible').hidden = false;
    $('#cue-wa-sin').href = enlaceWA(t('wa.general'));
    return;
  }

  $('#cue-form').hidden = false;
  $('#cue-progreso').hidden = false;
  if (ES_HOGAR) $('#cue-campo-animal').hidden = true;          // no es para un animal en concreto
  $('#cue-intro').textContent = bloque.intro?.[IDIOMA] || bloque.intro?.es || '';

  $('#cue-secciones').innerHTML = secciones.map((s, i) => `
    <fieldset class="bloque cue-seccion">
      <legend><span class="cue-seccion__n">${i + 1}</span>${esc(s[IDIOMA] || s.es)}</legend>
      ${s.preguntas.map(campo).join('')}
    </fieldset>`).join('');

  const pdf = (CONFIG.solicitud?.formularios || {})[ESPECIE]?.[IDIOMA] || '';
  const enlacePdf = $('#cue-pdf');
  if (pdf) { enlacePdf.href = pdf; enlacePdf.parentElement.hidden = false; }
  else enlacePdf.parentElement.hidden = true;

  actualizarProgreso();
}

/* ---------------- Progression ---------------- */
function obligatorios() {
  return $$('#cue-secciones .cue-p').filter(p => !p.hasAttribute('data-opcional')).map(p => {
    if (p.hasAttribute('data-multi')) return { el: p, lleno: $$('input[type="checkbox"]', p).some(x => x.checked) };
    const radios = $$('input[type="radio"]', p);
    if (radios.length) return { el: p, lleno: radios.some(r => r.checked) };
    const c = $('input,textarea', p);
    return { el: p, lleno: !!c.value.trim() };
  });
}

function actualizarProgreso() {
  const lista = obligatorios();
  const hechas = lista.filter(x => x.lleno).length;
  const total = lista.length;
  $('#cue-barra').style.width = total ? `${Math.round(hechas / total * 100)}%` : '0%';
  $('#cue-progreso-txt').textContent = t('cue.progreso', { hechas, total });
}

/* ---------------- Mise en forme pour l'e-mail ---------------- */
function textoCuestionario() {
  const lineas = [];
  for (const s of CUESTIONARIO[ESPECIE].secciones) {
    lineas.push('', `== ${(s[IDIOMA] || s.es).toUpperCase()} ==`);
    for (const p of s.preguntas) {
      const id = `q${String(p.n).padStart(2, '0')}`;
      const etiqueta = p[IDIOMA] || p.es;
      if (p.tipo === 'multi') {
        const marcadas = $$(`[data-q="${id}"] input:checked`).map(x => x.closest('label').textContent.trim());
        lineas.push(`${p.n}. ${etiqueta}`, ...(marcadas.length ? marcadas.map(m => `   > [x] ${m}`) : ['   > —']));
      } else if (p.tipo === 'sino') {
        const sel = $(`input[name="${id}"]:checked`);
        const com = $(`input[name="${id}_c"]`)?.value.trim() || '';
        lineas.push(`${p.n}. ${etiqueta}`,
                    `   > ${sel ? t(sel.value === 'si' ? 'cue.si' : 'cue.no') : '—'}${com ? ` · ${com}` : ''}`);
      } else {
        lineas.push(`${p.n}. ${etiqueta}`, `   > ${$(`#${id}`).value.trim() || '—'}`);
      }
    }
  }
  return lineas.join('\n').trim();
}

/* ---------------- Envoi ---------------- */
/* Primero el servidor del propio sitio (api/enviar) : responde enseguida y manda los correos.
   Si falla por cualquier motivo (servidor, límite, red), se sigue con FormSubmit, como antes. */
async function enviarPorServidor(datos) {
  const ctl = new AbortController();
  const plazo = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch('api/enviar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos), signal: ctl.signal });
    const res = await r.json().catch(() => ({}));
    return r.ok && res.ok === true;
  } catch { return false; }
  finally { clearTimeout(plazo); }
}

function conectarEnvio() {
  const form = $('#cue-form');
  const estado = $('#cue-estado');
  const boton = $('#cue-enviar');
  form.action = CONFIG.solicitud?.endpoint || '';

  const avisar = (titulo, texto) => {
    estado.dataset.tipo = 'err';
    estado.innerHTML = `<h3>${esc(titulo)}</h3><p>${esc(texto)}</p>`;
    estado.classList.remove('oculto');
  };

  form.addEventListener('submit', e => {
    $$('.cue-p--error').forEach(el => el.classList.remove('cue-p--error'));
    $$('.campo--error').forEach(el => el.classList.remove('campo--error'));

    const faltan = obligatorios().filter(x => !x.lleno);
    if (faltan.length) {
      e.preventDefault();
      faltan.forEach(x => x.el.classList.add('cue-p--error'));
      avisar(t('cue.revisa'), faltan.length === 1 ? t('cue.faltan_1') : t('cue.faltan', { n: faltan.length }));
      faltan[0].el.scrollIntoView({ block: 'center' });
      return;
    }

    const email = $('#cue-email');
    if (!email.checkValidity()) {
      e.preventDefault();
      email.closest('.campo').classList.add('campo--error');
      avisar(t('cue.revisa'), t('sol.faltan_campos'));
      email.focus();
      return;
    }

    if (!$('#cue-acepto').checked) {
      e.preventDefault();
      avisar(t('cue.revisa'), t('cue.falta_acepto'));
      $('#cue-acepto').focus();
      return;
    }

    /* Tout part dans un seul champ texte : des dizaines de réponses en champs séparés
       donneraient un e-mail illisible, et des noms de champs accentués
       nous ont déjà coûté une auto-réponse perdue. */
    const nombre = $('#q01').value.trim();
    const animal = $('#cue-animal').value.trim();
    const cabecera = [
      ...(ES_HOGAR ? [] : [`${t('cue.animal')} ${animal || '—'}`]),
      `${t('cue.fecha')}: ${$('#cue-fecha').value || '—'}`,
      `${t('cue.email')}: ${email.value.trim()}`,
      `${t('cue.lugar')}: ${$('#cue-lugar').value.trim() || '—'}`,
      `${t('cue.declaracion')} → ${t('cue.acepto')}`,
    ].join('\n');

    form._subject.value = `${t(ES_HOGAR ? 'cue.asunto_hogar' : 'cue.asunto')} — ${nombre}${animal && !ES_HOGAR ? ' · ' + animal : ''}`;
    form.name.value = nombre;
    form.Animal.value = animal || '—';
    form.Cuestionario.value = `${cabecera}\n\n${textoCuestionario()}`;
    form._autoresponse.value = t(ES_HOGAR ? 'cue.auto_hogar' : 'cue.auto', {
      nombre,
      refugio: CONFIG.refugio?.nombre || '',
      wa_enlace: enlaceWA(t('wa.general'))
    });

    const wa = ES_HOGAR ? t('cue.wa_msg_hogar', { nombre }) : t('cue.wa_msg', {
      nombre,
      animal: animal ? t('cue.wa_msg_animal', { animal }) : ''
    });
    form._next.value = new URL(
      `gracias.html?lang=${IDIOMA}&de=cuestionario&wa=${encodeURIComponent(wa)}`,
      location.href).href;

    // le champ email doit porter ce nom exact : FormSubmit y lit le destinataire
    form.querySelectorAll('input[type="hidden"][name="email"]').forEach(n => n.remove());   // pas de doublon après un retour arrière
    const oculto = document.createElement('input');
    oculto.type = 'hidden'; oculto.name = 'email'; oculto.value = email.value.trim();
    form.append(oculto);

    /* Seul le texte complet (champ « Cuestionario ») part dans le correo. Les réponses une à une
       (q01…, cases Sí/No, commentaires) et le nom de l'animal sont déjà dedans : on les désactive
       pour que FormSubmit n'ajoute pas, en dessous, une seconde liste qui répète tout.
       Un champ désactivé n'est pas envoyé. */
    $$('#cue-secciones input, #cue-secciones textarea, input[name="Animal"]', form).forEach(el => { el.disabled = true; });

    estado.classList.add('oculto');
    boton.setAttribute('aria-busy', 'true');
    boton.querySelector('span').textContent = t('cue.enviando');

    e.preventDefault();
    enviarPorServidor({
      tipo: ES_HOGAR ? 'hogar' : 'adopcion', idioma: IDIOMA, especie: ES_HOGAR ? '' : ESPECIE,
      nombre, email: email.value.trim(), animal: ES_HOGAR ? '' : animal, texto: form.Cuestionario.value,
      t: T0, hp: form._honey.value
    }).then(ok => { if (ok) location.href = form._next.value; else form.submit(); });       // FormSubmit : respaldo
  });

  /* Retour arrière depuis « gracias » : le navigateur peut rendre la page telle quelle (champs désactivés,
     bouton « Enviando… »). On remet tout en état. */
  window.addEventListener('pageshow', ev => {
    if (!ev.persisted) return;
    $$('#cue-secciones input, #cue-secciones textarea', form).forEach(el => { el.disabled = false; });
    boton.removeAttribute('aria-busy');
    boton.querySelector('span').textContent = t('cue.enviar');
  });

  form.addEventListener('input', e => {
    e.target.closest('.cue-p')?.classList.remove('cue-p--error');
    e.target.closest('.campo')?.classList.remove('campo--error');
    actualizarProgreso();
  });
  form.addEventListener('change', actualizarProgreso);
}

/* ---------------- Traduction de la page ---------------- */
function aplicarTraduccion() {
  document.documentElement.lang = t('html.lang');
  document.title = `${t(ES_HOGAR ? 'cue.titulo_hogar' : 'cue.titulo')} | ${CONFIG?.refugio?.nombre || ''}`;
  $$('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  if (ES_HOGAR) {
    $('.cue-titulo').textContent = t('cue.titulo_hogar');
    $('.epigrafe').textContent = t('cue.epigrafe_hogar');
  }
  $$('[data-i18n-attr]').forEach(el => {
    el.dataset.i18nAttr.split('|').forEach(par => {
      const [attr, clave] = par.split(':');
      el.setAttribute(attr, t(clave));
    });
  });
  $$('[data-refugio="nombre"]').forEach(el => el.textContent = CONFIG?.refugio?.nombre || '');
  $$('.idioma button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.idioma === IDIOMA)));
}

/* ---------------- Arranque ---------------- */
async function iniciar() {
  try {
    [CONFIG, CUESTIONARIO] = await Promise.all([
      fetch('data/config.json?v=47').then(r => r.json()),
      fetch('data/cuestionario.json?v=47').then(r => r.json())
    ]);
  } catch (err) {
    console.error('[cuestionario]', err);
    return;
  }

  aplicarTraduccion();
  pintar();
  if (!$('#cue-form').hidden) conectarEnvio();

  const animal = params.get('animal');
  if (animal && !ES_HOGAR) $('#cue-animal').value = animal;
  $('#cue-fecha').value = new Date().toISOString().slice(0, 10);

  $$('.idioma button').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.idioma === IDIOMA) return;
    IDIOMA = b.dataset.idioma;
    localStorage.setItem('idioma', IDIOMA);
    const u = new URL(location.href);
    u.searchParams.set('lang', IDIOMA);
    location.replace(u.href);     // rechargement : toutes les questions sont à retraduire
  }));
}

document.addEventListener('DOMContentLoaded', iniciar);
})();
