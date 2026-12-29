// Guesses the Appendix A generic part type of a BOM line from its reference
// designator and its text. A guess is only a starting point and is shown as one;
// what cannot be told is left unclassified, with the reason.

export interface BomText {
  ref: string;
  description: string;
  value: string;
  mpn: string;
  package: string;
}

/** Why a line has no type; the page puts these into words. */
export type BomUnknown =
  | "no-match"
  | "memory-too-large"
  | "large-logic"
  | "no-model"
  | "not-a-part";

export type BomGuess = { type: string } | { type: ""; why: BomUnknown };

const unknown = (why: BomUnknown): BomGuess => ({ type: "", why });
const is = (type: string): BomGuess => ({ type });

/** Bits of a memory named in the text: "64Kbit", "8 Mb", "2KB". Null when none is named. */
function memoryBits(text: string): number | null {
  const m = /(\d+(?:\.\d+)?)\s*([kmg])(i)?(?:\s|-)?(bits?|bytes?|b)(?![a-z])/i.exec(text);
  if (!m) return null;
  const scale = { k: 1024, m: 1024 ** 2, g: 1024 ** 3 }[m[2]!.toLowerCase() as "k" | "m" | "g"];
  const byte = /^byte/i.test(m[4]!) || m[4] === "B";
  return Number(m[1]) * scale * (byte ? 8 : 1);
}

function memory(prefix: string, text: string): BomGuess {
  const bits = memoryBits(text);
  if (bits === null) return unknown("no-match");
  if (bits > 1024 ** 2) return unknown("memory-too-large");
  const size = bits <= 16 * 1024 ? "16k" : bits <= 64 * 1024 ? "64k" : bits <= 256 * 1024 ? "256k" : "1m";
  return is(`${prefix}-${size}`);
}

function capacitor(t: string): BomGuess {
  if (/tantal|\btant\b|탄탈|capae?_tantal/.test(t)) return is("cap-cwr");
  if (/electroly|alumin[iu]+m|\balu\b|전해|cp_elec|cp_radial|c_elec|\bpolarized/.test(t)) return is("cap-ce");
  if (/trimmer|variable/.test(t)) return is("cap-cv");
  if (/\bmica\b/.test(t)) return is("cap-cm");
  if (/polyester|polypropylene|\bmk[tp]\b|film|필름/.test(t)) return is("cap-ch");
  if (/disc|radial|axial|\btht\b/.test(t)) return is("cap-ck");
  return is("cap-cdr");
}

function resistor(t: string, prefix: string): BomGuess {
  if (/varistor|\bmov\b|바리스터/.test(t)) return is("diode-tvs");
  if (/thermistor|\bntc\b|\bptc\b|서미스터/.test(t)) return is("res-rth");
  if (/potentiometer|trimpot|trimmer|variable|가변/.test(t) || prefix === "VR" || prefix === "POT") return is("res-rj");
  if (/network|array|네트워크|어레이/.test(t) || prefix === "RN") return is("res-rz");
  if (/wire[- ]?wound|권선/.test(t)) return is("res-rw");
  if (/carbon comp|composition/.test(t)) return is("res-rc");
  if (/axial|\btht\b|r_axial|through[- ]hole/.test(t)) return is("res-rl");
  return is("res-rm");
}

function diode(t: string): BomGuess {
  if (/\bled\b|light[- ]emitting|발광/.test(t)) return is("opto-led");
  if (/\btvs\b|\besd\b|suppress|varistor|sm[abc]j\d|p[46]ke|pesd|usblc/.test(t)) return is("diode-tvs");
  if (/zener|제너|bzx|bzt|mmsz|mmbz|1n47\d\d|voltage ref/.test(t)) return is("diode-zener");
  if (/1n4148|1n914|bas16|bas21|bav(70|99)|switching|small signal|스위칭/.test(t)) return is("diode-switching");
  if (/fast[- ]recovery|ultra[- ]?fast|\buf400\d|\bes[12][a-m]\b|\bus1[a-m]\b|\brs1[a-m]\b/.test(t)) return is("diode-fast-recovery");
  if (/schottky|쇼트키|rectifier|정류|1n400\d|1n58\d\d|\bss[1-5]\d\b|mbr\d|\bm7\b|bridge/.test(t)) return is("diode-rectifier");
  if (/photodiode/.test(t)) return is("opto-detector");
  return is("diode-general");
}

function transistor(t: string): BomGuess {
  if (/\bigbt\b/.test(t)) return unknown("no-model");
  if (/\bscr\b|thyristor|triac|사이리스터/.test(t)) return is("thyristor");
  if (/photo/.test(t)) return is("opto-detector");
  if (/mosfet|\b[np]-?fet\b|\bfet\b|\b[np]mos\b|[np][- ]?ch(annel)?\b|2n7002|bss\d{2,3}|\birf|\bao[34]\d{3}|\bsi[2347]\d{3}|dmg\d|csd\d|fdn\d/.test(t)) return is("fet");
  if (/power|to-?2[24]0|to-?247|d2pak|\btip\d/.test(t)) return is("bjt-power");
  return is("bjt");
}

const MCU = /microcontroller|microprocessor|\bmcu\b|\bcpu\b|마이컴|마이크로컨트롤러|stm32|stm8|atmega|attiny|atxmega|\bpic(1[0268]|24|32)|dspic|esp32|esp8266|rp2040|rp2350|nrf5\d|msp430|\blpc\d|atsam|samd\d|gd32|ch32|tms320|c8051|efm(8|32)/;

function microcircuit(t: string, cased = t): BomGuess {
  if (/opto[- ]?(coupler|isolator)|photo[- ]?coupler|포토커플러|\bpc8[14]7|\btlp\d|\bfod\d|4n2[5-8]\b|6n13[5-9]\b/.test(t)) return is("opto-isolator");
  if (/\bfpga\b/.test(t)) return unknown("large-logic");
  if (/\bcpld\b|\bpld\b/.test(t)) return is("ic-mos-fpla-2000");
  if (MCU.test(t)) {
    if (/stm8|atmega|attiny|atxmega|\bpic1|c8051|efm8|\b8[- ]?bit/.test(t)) return is("ic-mos-cpu-8");
    if (/msp430|\bpic24|dspic|\b16[- ]?bit/.test(t)) return is("ic-mos-cpu-16");
    return is("ic-mos-cpu-32");
  }
  if (/eeprom|flash|eprom|\bfram\b|\b(24|25|93)(aa|lc|c|fc)\d|at2[45]|m24c|\bw25[qnx]|mx25/.test(t)) return memory("mem-mos-prom", cased);
  if (/\bsram\b/.test(t)) return memory("mem-mos-sram", cased);
  if (/dram|\bddr\d?\b/.test(t)) return memory("mem-dram", cased);
  if (/74ls|74als|74f\d|74s\d/.test(t)) return is("ic-bip-logic-100");
  if (/74[a-z]{1,4}\d{2,4}|cd4[05]\d\d|logic|\bgate\b|buffer|flip[- ]?flop|inverter\b|multiplexer|\bmux\b|shift register|level (shifter|translator)|decoder/.test(t)) return is("ic-mos-logic-100");
  if (/\badc\b|\bdac\b|a\/d|d\/a/.test(t)) return is("ic-mos-linear-1000");
  if (/op[- ]?amp|amplifier|comparator|regulator|\bldo\b|\bbuck\b|\bboost\b|converter|reference|transceiver|rs-?485|rs-?232|\bcan\b|driver|supervisor|charger|pmic|\bsensor\b|timer|레귤레이터|lm[1-9]\d{1,3}|tl0[6-8]\d|tl431|mcp6\d|opa\d|ams1117|lm78|max(232|3232|485|3485)|sn65|tja10|ne555|uln2\d/.test(t)) return is("ic-bip-linear-300");
  return unknown("no-match");
}

function connector(t: string): BomGuess {
  if (/ic socket|dip socket|socket.*\bdip\b|ic 소켓/.test(t)) return is("socket-ic");
  if (/\bsma\b|\bsmb\b|\bbnc\b|coax|u\.fl|\brf\b|동축/.test(t)) return is("conn-rf");
  if (/card[- ]edge/.test(t)) return is("conn-card-edge");
  if (/circular|\bm(8|12)\b|원형/.test(t)) return is("conn-circular");
  return is("conn-rect");
}

function relay(t: string): BomGuess {
  if (/solid[- ]state|\bssr\b|photomos/.test(t)) return is("relay-solid-state");
  if (/reed|리드/.test(t)) return is("relay-reed");
  if (/latch/.test(t)) return is("relay-latching");
  if (/contactor/.test(t)) return is("relay-contactor");
  return is("relay-general");
}

function switches(t: string): BomGuess {
  if (/\bdip\b/.test(t)) return is("switch-dip");
  if (/toggle|토글/.test(t)) return is("switch-toggle");
  if (/rotary|encoder|로터리/.test(t)) return is("switch-rotary");
  if (/rocker|로커/.test(t)) return is("switch-rocker");
  if (/reed/.test(t)) return is("switch-reed");
  if (/limit|리미트/.test(t)) return is("switch-limit");
  return is("switch-pushbutton");
}

function inductive(t: string): BomGuess {
  if (/bead|ferrite|비드/.test(t)) return is("filter-ceramic");
  if (/transformer|트랜스/.test(t)) return transformer(t);
  if (/variable|adjustable/.test(t)) return is("coil-variable");
  return is("coil-fixed");
}

function transformer(t: string): BomGuess {
  if (/flyback|플라이백/.test(t)) return is("xfmr-flyback");
  if (/audio/.test(t)) return is("xfmr-audio");
  if (/pulse|ethernet|\blan\b|switching|gate drive|signal/.test(t)) return is("xfmr-switching");
  if (/\brf\b|balun/.test(t)) return is("xfmr-rf");
  return is("xfmr-power");
}

function crystal(t: string): BomGuess {
  if (/oscillator|\btcxo\b|\bocxo\b|발진기/.test(t)) return unknown("no-model");
  return is("crystal");
}

/** Words that name the kind of part, for lines whose designator says nothing. */
function byWords(t: string): BomGuess {
  if (/resistor|저항|\bres\b/.test(t)) return resistor(t, "");
  if (/capacitor|콘덴서|커패시터|\bcap\b/.test(t)) return capacitor(t);
  if (/diode|다이오드|\bled\b/.test(t)) return diode(t);
  if (/transistor|mosfet|트랜지스터/.test(t)) return transistor(t);
  if (/inductor|choke|ferrite|인덕터|코일/.test(t)) return inductive(t);
  if (/transformer|트랜스/.test(t)) return transformer(t);
  if (/connector|header|receptacle|terminal|커넥터/.test(t)) return connector(t);
  if (/relay|릴레이/.test(t)) return relay(t);
  if (/switch\b|스위치/.test(t)) return switches(t);
  if (/crystal|resonator|크리스탈|수정/.test(t)) return crystal(t);
  if (/\bfuse\b|퓨즈/.test(t)) return is("fuse");
  return microcircuit(t);
}

export function guessPartType(line: BomText): BomGuess {
  const prefix = (/^\s*([A-Za-z]+)/.exec(line.ref)?.[1] ?? "").toUpperCase();
  /** As written: in memory sizes "Kb" is bits and "KB" is bytes. */
  const cased = `${line.description} ${line.value} ${line.mpn} ${line.package}`.replace(/_/g, " ");
  const t = cased.toLowerCase();
  // Footprint names use underscores; the package tests above that need them get the raw text too.
  const raw = `${t} ${line.package.toLowerCase()}`;

  if (/mounting ?hole|fiducial|test ?point|net ?tie|solder ?jumper|\blogo\b/.test(t) || ["TP", "MH", "H", "FID", "NT", "LOGO"].includes(prefix)) return unknown("not-a-part");
  switch (prefix) {
    case "R": case "RN": case "VR": case "POT": case "RT": case "RV": return resistor(raw, prefix);
    case "C": case "CP": return capacitor(raw);
    case "L": case "FB": return prefix === "FB" ? is("filter-ceramic") : inductive(t);
    case "T": case "TR": case "XFMR": return /transistor|mosfet|\bnpn\b|\bpnp\b/.test(t) ? transistor(t) : transformer(t);
    case "D": case "ZD": case "CR": return diode(t);
    case "LED": case "LD": return is("opto-led");
    case "DS": return /display|segment|lcd/.test(t) ? (/lcd|oled/.test(t) ? unknown("no-model") : is("opto-display")) : /\bled\b/.test(t) ? is("opto-led") : unknown("no-match");
    case "Q": return transistor(t);
    case "U": case "IC": case "OC": return microcircuit(t, cased);
    case "J": case "P": case "CN": case "CON": case "CONN": case "JP": return connector(t);
    case "K": case "RY": case "RLY": return relay(t);
    case "S": case "SW": return switches(t);
    case "Y": case "XTAL": return crystal(t);
    case "X":
      if (/crystal|xtal|resonator|oscillator|[0-9.]+ ?[mk]hz/.test(t)) return crystal(t);
      return /connector|header|terminal|커넥터/.test(t) ? connector(t) : unknown("no-match");
    case "F": case "FU": case "FL": return /filter|필터/.test(t) || prefix === "FL" ? is(/crystal/.test(t) ? "filter-lc-crystal" : /\blc\b/.test(t) ? "filter-lc" : "filter-ceramic") : is("fuse");
    case "M": return /motor|모터/.test(t) ? is("motor") : unknown("no-match");
    case "BT": case "BAT": case "LS": case "BZ": case "SP": case "MIC": case "ANT": case "AE": return unknown("no-model");
    case "PCB": return is("board-pth");
    default: return byWords(t);
  }
}

/** Capacitance in microfarads named by a value such as "100nF", "4u7" or "22 µF". */
export function capacitanceUf(value: string): number | null {
  const m = /(?:^|[^a-z0-9.])(\d+(?:\.\d+)?)\s*([pnuµμ])(\d*)\s*f?(?![a-z0-9])/i.exec(value);
  if (!m) return null;
  const number = Number(m[3] && !m[1]!.includes(".") ? `${m[1]}.${m[3]}` : m[1]);
  const uf = number * { p: 1e-6, n: 1e-3, u: 1, µ: 1, μ: 1 }[m[2]!.toLowerCase() as "p" | "n" | "u"];
  return uf > 0 ? Number(uf.toPrecision(12)) : null;
}
