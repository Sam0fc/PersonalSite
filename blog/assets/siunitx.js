// generated from the Obsidian siunitx plugin by _tools/build_blog.py
(function () {
// Translate siunitx commands into plain TeX that MathJax understands.
// Obsidian's MathJax has no siunitx, so this rewrites \qty, \num, \unit, \SI, \si,
// \ang, ranges, lists and products before rendering. Options in [...] are ignored.

const PREFIXES = {
  quecto: 'q', ronto: 'r', yocto: 'y', zepto: 'z', atto: 'a', femto: 'f', pico: 'p',
  nano: 'n', micro: 'µ', milli: 'm', centi: 'c', deci: 'd', deca: 'da', deka: 'da',
  hecto: 'h', kilo: 'k', mega: 'M', giga: 'G', tera: 'T', peta: 'P', exa: 'E',
  zetta: 'Z', yotta: 'Y', ronna: 'R', quetta: 'Q', kibi: 'Ki', mebi: 'Mi', gibi: 'Gi',
};

// Keys are lower case: lookups ignore case, so \Kelvin works as well as \kelvin.
const UNITS = {
  metre: 'm', meter: 'm', gram: 'g', second: 's', ampere: 'A', kelvin: 'K', mole: 'mol',
  candela: 'cd', kilogram: 'kg', becquerel: 'Bq', degreecelsius: '°C', celsius: '°C',
  coulomb: 'C', farad: 'F', gray: 'Gy', hertz: 'Hz', henry: 'H', joule: 'J', lumen: 'lm',
  katal: 'kat', lux: 'lx', newton: 'N', ohm: 'Ω', pascal: 'Pa', radian: 'rad',
  siemens: 'S', sievert: 'Sv', steradian: 'sr', tesla: 'T', volt: 'V', watt: 'W',
  weber: 'Wb', astronomicalunit: 'au', bel: 'B', dalton: 'Da', day: 'd', decibel: 'dB',
  degree: '°', electronvolt: 'eV', hectare: 'ha', hour: 'h', litre: 'L', liter: 'L',
  arcminute: '′', arcsecond: '″', minute: 'min', neper: 'Np', tonne: 't', percent: '\\%',
  angstrom: 'Å', bar: 'bar', barn: 'b', knot: 'kn', mmhg: 'mmHg', nauticalmile: 'M',
  atomicmassunit: 'u', bohr: 'a_0', hartree: 'E_h', clight: 'c_0', elementarycharge: 'e',
  electronmass: 'm_e', planckbar: '\\hbar', byte: 'B', bit: 'bit', year: 'yr', psu: 'psu',
  sverdrup: 'Sv', gauss: 'G', calorie: 'cal', atmosphere: 'atm', torr: 'Torr',
};

// Read a balanced {...} group starting at s[i] === '{'. Returns [content, nextIndex] or null.
function readGroup(s, i, open = '{', close = '}') {
  if (s[i] !== open) return null;
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '\\') { j++; continue; }
    if (s[j] === open) depth++;
    else if (s[j] === close && --depth === 0) return [s.slice(i + 1, j), j + 1];
  }
  return null;
}

function skipSpace(s, i) {
  while (i < s.length && /\s/.test(s[i])) i++;
  return i;
}

// Group digits in threes with thin spaces once a run has 5 or more digits (siunitx default).
function groupDigits(digits, fromLeft) {
  if (digits.length < 5) return digits;
  const out = [];
  if (fromLeft) {
    for (let i = 0; i < digits.length; i += 3) out.push(digits.slice(i, i + 3));
  } else {
    for (let i = digits.length; i > 0; i -= 3) out.unshift(digits.slice(Math.max(0, i - 3), i));
  }
  return out.join('\\,');
}

function formatSingle(n) {
  const m = n.match(/^([+-]?)(\d*)(?:[.,](\d*))?(?:[eEdD]([+-]?\d+))?$/);
  if (!m || (!m[2] && !m[3] && !m[4])) return n;
  const [, sign, int, frac, exp] = m;
  let mant = '';
  if (int || frac !== undefined) {
    mant = groupDigits(int || '0', false);
    if (frac) mant += '.' + groupDigits(frac, true);
  }
  let out = (sign === '-' ? '-' : sign) + mant;
  if (exp !== undefined) {
    const e = exp.replace(/^\+/, '');
    out += (mant ? '\\times ' : '') + `10^{${e}}`;
  }
  return out;
}

function formatNumber(raw) {
  const s = raw.replace(/\s+/g, '');
  // uncertainty: 1.2+-0.3 or 1.2\pm0.3 (keep any exponent on the last part)
  const parts = s.split(/\+-|\\pm/);
  if (parts.length === 2) {
    const exp = parts[1].match(/[eE][+-]?\d+$/);
    if (exp) {
      const e = exp[0].slice(1).replace(/^\+/, '');
      return `(${formatSingle(parts[0])}\\pm ${formatSingle(parts[1].slice(0, -exp[0].length))})\\times 10^{${e}}`;
    }
    return `${formatSingle(parts[0])}\\pm ${formatSingle(parts[1])}`;
  }
  // product: 1x2x3
  if (/^[^x]+(x[^x]+)+$/.test(s) && !/\\/.test(s)) return s.split('x').map(formatSingle).join('\\times ');
  return formatSingle(s);
}

function formatPower(p) {
  return p === '1' ? '' : `^{${p}}`;
}

function negate(p) {
  return p.startsWith('-') ? p.slice(1) : '-' + p;
}

function formatUnit(raw) {
  const s = raw.trim();
  if (!s) return '';
  // literal units: m.s^{-1}, kg/m^3
  if (!s.includes('\\')) return `\\mathrm{${s.replace(/[.~]/g, '\\,')}}`;

  const items = []; // {text, power, sep}
  let prefix = '';
  let per = false;
  let raise = null;
  let literal = '';
  const flushLiteral = () => {
    if (literal) items.push({ text: `\\mathrm{${literal}}`, power: '1', sep: literal !== '/' });
    literal = '';
  };

  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '\\') {
      const name = (s.slice(i + 1).match(/^[A-Za-z]+/) || [''])[0];
      if (!name) { literal += s.slice(i, i + 2); i += 2; continue; }
      flushLiteral();
      i += 1 + name.length;
      const key = name.toLowerCase();
      const arg = () => {
        const j = skipSpace(s, i);
        const g = readGroup(s, j);
        if (!g) return '1';
        i = g[1];
        return g[0].trim();
      };
      const last = items[items.length - 1];
      if (key === 'per') per = true;
      else if (key === 'square') raise = '2';
      else if (key === 'cubic') raise = '3';
      else if (key === 'raiseto') raise = arg();
      else if (key === 'squared' || key === 'cubed' || key === 'tothe') {
        const p = key === 'squared' ? '2' : key === 'cubed' ? '3' : arg();
        if (last) last.power = last.power.startsWith('-') ? negate(p) : p;
      } else if (key === 'of') {
        const sub = arg();
        if (last) last.text += `_{\\mathrm{${sub}}}`;
      } else if (key in PREFIXES && !(key in UNITS)) prefix += PREFIXES[key];
      else if (key in UNITS) {
        let p = raise || '1';
        if (per) p = negate(p);
        items.push({ text: `\\mathrm{${prefix}${UNITS[key]}}`, power: p, sep: true });
        prefix = ''; per = false; raise = null;
      } else {
        // unknown macro: pass through untouched
        items.push({ text: '\\' + name, power: '1', sep: true });
      }
      continue;
    }
    if (c === '.' || c === '~' || /\s/.test(c)) { flushLiteral(); i++; continue; }
    if (c === '/') { flushLiteral(); literal = '/'; flushLiteral(); i++; continue; }
    if (c === '^' || c === '_') {
      const j = i + 1;
      const g = readGroup(s, j);
      const sup = g ? g[0] : s[j] || '';
      i = g ? g[1] : j + 1;
      flushLiteral();
      const last = items[items.length - 1];
      if (last && c === '^') last.power = sup;
      else if (last) last.text += `_{${sup}}`;
      continue;
    }
    literal += c;
    i++;
  }
  flushLiteral();

  let out = '';
  items.forEach((it, k) => {
    if (k > 0 && it.sep && items[k - 1].sep) out += '\\,';
    out += it.text + formatPower(it.power);
  });
  return out;
}

function quantity(n, u) {
  const unit = formatUnit(u);
  if (!unit) return formatNumber(n);
  // no space before degree-style units, as in siunitx
  const tight = /^\\mathrm\{(°|′|″)\}/.test(unit);
  return `${formatNumber(n)}${tight ? '' : '\\,'}${unit}`;
}

function angle(a) {
  const marks = ['°', '′', '″'];
  return a.split(';').map((p, k) => (p.trim() ? `${formatNumber(p)}\\mathrm{${marks[k]}}` : '')).filter(Boolean).join('\\,');
}

function joinList(xs) {
  if (xs.length < 2) return xs.join('');
  if (xs.length === 2) return `${xs[0]}\\text{ and }${xs[1]}`;
  return xs.slice(0, -1).join(',\\ ') + `\\text{ and }${xs[xs.length - 1]}`;
}

// command name -> [number of mandatory args, formatter]
const COMMANDS = {
  num: [1, (n) => formatNumber(n)],
  unit: [1, (u) => formatUnit(u)],
  si: [1, (u) => formatUnit(u)],
  qty: [2, quantity],
  SI: [2, quantity],
  ang: [1, angle],
  numlist: [1, (l) => joinList(l.split(';').map(formatNumber))],
  numrange: [2, (a, b) => `${formatNumber(a)}\\text{ to }${formatNumber(b)}`],
  numproduct: [1, (n) => formatNumber(n)],
  qtylist: [2, (l, u) => joinList(l.split(';').map((n) => quantity(n, u)))],
  SIlist: [2, (l, u) => joinList(l.split(';').map((n) => quantity(n, u)))],
  qtyrange: [3, (a, b, u) => `${quantity(a, u)}\\text{ to }${quantity(b, u)}`],
  SIrange: [3, (a, b, u) => `${quantity(a, u)}\\text{ to }${quantity(b, u)}`],
  qtyproduct: [2, (n, u) => n.replace(/\s+/g, '').split('x').map((x) => quantity(x, u)).join('\\times ')],
};

function translate(src) {
  if (!src.includes('\\')) return src;
  let out = '';
  let i = 0;
  while (i < src.length) {
    if (src[i] !== '\\') { out += src[i++]; continue; }
    const name = (src.slice(i + 1).match(/^[A-Za-z]+/) || [''])[0];
    if (!name) { out += src.slice(i, i + 2); i += 2; continue; }
    const cmd = COMMANDS[name];
    let j = i + 1 + name.length;
    if (!cmd) { out += src.slice(i, j); i = j; continue; }
    const args = [];
    let ok = true;
    // optional [..] args may appear before any mandatory arg (\SI also allows a pre-unit one)
    for (let k = 0; k < cmd[0]; k++) {
      j = skipSpace(src, j);
      while (src[j] === '[') {
        const opt = readGroup(src, j, '[', ']');
        if (!opt) { ok = false; break; }
        j = skipSpace(src, opt[1]);
      }
      const g = ok && readGroup(src, j);
      if (!g) { ok = false; break; }
      args.push(translate(g[0]));
      j = g[1];
    }
    if (!ok) { out += src.slice(i, i + 1 + name.length); i += 1 + name.length; continue; }
    out += `{${cmd[1](...args)}}`;
    i = j;
  }
  return out;
}


window.siunitxTranslate = translate;
})();
