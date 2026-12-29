// Catalog source of truth for the hub grid and (later) tool pages.
// Scope is fixed by PRD §3 — do not add tools outside this list.

export type Locale = "en" | "ko" | "both";
export type ToolStatus = "live" | "soon";

export interface ToolMeta {
  slug: string;
  name: string;
  description: string;
  /** Korean page title/description — present for locale "both" (ko-only tools use name/description directly). */
  koName?: string;
  koDescription?: string;
  /** German page title/description. Present only for a tool that has a page under /de/tools/. */
  deName?: string;
  deDescription?: string;
  /** The same for a page under /ja/tools/. */
  jaName?: string;
  jaDescription?: string;
  category: CategoryId;
  p0: boolean;
  locale: Locale;
  status: ToolStatus;
  tags: string[];
  /** Secondary URL of another tool (e.g. ascii-to-hex): has a page but no hub card. */
  hubHidden?: boolean;
}

export type CategoryId =
  | "checksum-crc"
  | "protocol-decoders"
  | "data-converters"
  | "plc-industrial"
  | "sensor-signal"
  | "embedded-mcu"
  | "reliability"
  | "avionics-databus"
  | "file-tools";

export interface CategoryMeta {
  id: CategoryId;
  name: string;
  koName: string;
}

// Order = PRD §3 order, with the avionics bus tools raised to sit next to the
// other protocol work rather than trailing the list.
export const CATEGORIES: CategoryMeta[] = [
  // Ordered by measured search demand (GSC, 2026-08), not taxonomy: NMEA
  // queries dominate, ARINC/1553 have the site's best CTR, q-format is the
  // second-best click earner. Checksums draw impressions but no clicks.
  { id: "protocol-decoders", name: "Protocol Decoders", koName: "프로토콜 디코더" },
  { id: "avionics-databus", name: "Avionics & Data Bus", koName: "항공전자 & 데이터 버스" },
  { id: "data-converters", name: "Data Converters", koName: "데이터 변환" },
  { id: "checksum-crc", name: "Checksum & CRC", koName: "체크섬 & CRC" },
  { id: "plc-industrial", name: "PLC & Industrial", koName: "PLC & 산업" },
  { id: "sensor-signal", name: "Sensor & Signal", koName: "센서 & 신호" },
  { id: "embedded-mcu", name: "Embedded & MCU", koName: "임베디드 & MCU" },
  { id: "reliability", name: "Reliability (RAM)", koName: "신뢰성 (RAM)" },
  { id: "file-tools", name: "File Tools", koName: "파일 툴" },
];

export const TOOLS: ToolMeta[] = [
  // 1) Checksum & CRC
  { slug: "crc-16-modbus", name: "CRC-16 Modbus Calculator", description: "Compute CRC-16/MODBUS over hex or ASCII input, with LE/BE byte order.", category: "checksum-crc", p0: true, locale: "en", status: "live", tags: ["crc", "modbus", "checksum", "rtu"] },
  { slug: "crc-32", name: "CRC-32 Calculator", description: "Standard CRC-32 (ISO-HDLC) checksum for hex bytes or text.", category: "checksum-crc", p0: true, locale: "en", status: "live", tags: ["crc", "crc32", "checksum"] },
  { slug: "crc-16-ccitt", name: "CRC-16 CCITT Calculator", description: "CRC-16/CCITT-FALSE and related variants, selectable parameters.", category: "checksum-crc", p0: true, locale: "en", status: "live", tags: ["crc", "ccitt", "xmodem", "checksum"] },
  { slug: "crc-8", name: "CRC-8 Calculator", description: "CRC-8 with selectable polynomial and init variants.", category: "checksum-crc", p0: false, locale: "en", status: "live", tags: ["crc", "crc8", "checksum"] },
  { slug: "custom-crc", name: "Custom CRC Calculator", jaName: "CRC 計算ツール", jaDescription: "CRC-16 Modbus・CCITT、CRC-8、CRC-32 など 51 種類のモデル、または任意の多項式で CRC を計算。", koName: "CRC 계산기", koDescription: "CRC-16 Modbus·CCITT, CRC-8, CRC-32 등 51가지 모델과 직접 정한 다항식으로 CRC 계산.", deName: "CRC-Rechner", deDescription: "Prüfsummen mit 51 CRC-Modellen berechnen, darunter CRC-16 Modbus und CCITT, CRC-8 und CRC-32, oder mit eigenem Polynom.", description: "Fully parameterized CRC: width, poly, init, reflect, xorout.", category: "checksum-crc", p0: true, locale: "both", status: "live", tags: ["crc", "custom", "polynomial"] },
  { slug: "crc-identifier", name: "CRC Identifier", description: "Reverse-search which CRC algorithm produced your checksum.", category: "checksum-crc", p0: true, locale: "en", status: "live", tags: ["crc", "identify", "reverse", "unknown"] },
  { slug: "autosar-e2e", name: "AUTOSAR E2E CRC Calculator", description: "Protect or check a message with AUTOSAR E2E profiles 1, 2, 4, 5, 6, 7, 8, 11, 22 and 44: CRC, counter, data ID and length.", category: "checksum-crc", p0: false, locale: "en", status: "live", tags: ["autosar", "e2e", "crc", "end-to-end", "profile 5", "profile 1", "data id", "counter", "iso 26262", "can"] },
  { slug: "nmea-checksum", name: "NMEA Checksum Calculator", description: "XOR checksum for NMEA 0183 sentences, validate or generate.", category: "checksum-crc", p0: false, locale: "en", status: "live", tags: ["nmea", "gps", "checksum", "xor"] },

  // 2) Protocol Decoders
  { slug: "modbus-frame-decoder", name: "Modbus Frame Decoder", description: "Decode Modbus RTU/TCP frames: unit, function, registers, CRC check.", category: "protocol-decoders", p0: true, locale: "en", status: "live", tags: ["modbus", "rtu", "tcp", "decoder", "frame"] },
  { slug: "nmea-0183-decoder", name: "NMEA 0183 Decoder", description: "Parse NMEA 0183 sentences into labeled fields with checksum check.", category: "protocol-decoders", p0: false, locale: "en", status: "live", tags: ["nmea", "gps", "decoder"] },
  { slug: "nmea-0183-generator", name: "NMEA 0183 Sentence Generator", description: "Build valid GGA/RMC/custom sentences with checksum, from decimal coordinates.", category: "protocol-decoders", p0: true, locale: "en", status: "live", tags: ["nmea", "nmea 0183", "gps", "sentence", "generator", "checksum"] },
  { slug: "gs1-barcode-decoder", name: "GS1 Barcode Decoder", description: "Read and build GS1-128 and GS1 DataMatrix data: every application identifier explained, check digits and dates checked.", category: "protocol-decoders", p0: false, locale: "en", status: "live", tags: ["gs1", "gs1-128", "datamatrix", "barcode", "application identifier", "fnc1", "gtin", "sscc", "check digit", "udi"] },
  { slug: "frame-workbench", name: "Binary Frame Workbench", description: "Declare a custom frame layout once; decode fields and check the CRC of every pasted frame.", category: "protocol-decoders", p0: true, locale: "en", status: "live", tags: ["binary", "frame", "protocol", "decoder", "parser", "crc", "endianness", "frameterm", "ftproj"] },
  { slug: "can-frame-decoder", name: "CAN Frame Decoder", description: "Break down CAN 2.0 frames: ID, DLC, data bytes, flags.", category: "protocol-decoders", p0: false, locale: "en", status: "live", tags: ["can", "canbus", "decoder", "frame"] },
  { slug: "dbc-viewer", name: "DBC File Viewer & Decoder", koName: "DBC 파일 뷰어", koDescription: "CAN DBC 파일을 브라우저에서 열기: 메시지와 신호 보기, 프레임 해석, Excel로 저장. 업로드 없음.", description: "Open a CAN database in your browser: read messages and signals, decode a frame, save everything as Excel or CSV. No upload.", category: "protocol-decoders", p0: false, locale: "both", status: "live", tags: ["dbc", "can", "canbus", "signal", "database", "decoder", "j1939", "excel", "viewer"] },
  { slug: "mc-protocol-decoder", name: "Mitsubishi MC Protocol Decoder", description: "Decode MC Protocol 3E frames — ASCII or binary, command, device, end code.", category: "protocol-decoders", p0: false, locale: "en", status: "live", tags: ["mitsubishi", "mc", "melsec", "slmp", "plc", "decoder", "3e"] },

  // 3) Data Converters
  { slug: "ieee-754-float", name: "IEEE 754 Float Converter", description: "Float ↔ hex/registers in all four Modbus word orders, with the float32 bit layout and the Inf/NaN/subnormal patterns.", category: "data-converters", p0: true, locale: "en", status: "live", tags: ["float", "ieee754", "modbus", "register", "word order", "bit layout", "exponent", "nan", "hex"] },
  { slug: "hex-to-ascii", name: "Hex to ASCII Converter", description: "Convert hex byte strings to readable ASCII text.", category: "data-converters", p0: true, locale: "en", status: "live", tags: ["hex", "ascii", "text", "bytes"] },
  { slug: "ascii-to-hex", name: "ASCII to Hex Converter", description: "Convert ASCII text to hex byte strings.", category: "data-converters", p0: true, locale: "en", status: "live", tags: ["ascii", "hex", "text", "bytes"], hubHidden: true },
  { slug: "number-base-converter", name: "Number Base Converter", description: "Convert between binary, octal, decimal and hexadecimal.", category: "data-converters", p0: true, locale: "en", status: "live", tags: ["binary", "hex", "decimal", "base"] },
  { slug: "twos-complement", name: "Two's Complement Converter", description: "Signed integer ↔ raw hex at 8/16/32-bit widths.", category: "data-converters", p0: false, locale: "en", status: "live", tags: ["twos complement", "signed", "hex"] },
  { slug: "endianness-converter", name: "Endianness Converter", koName: "엔디안 변환기", koDescription: "리틀엔디안·빅엔디안 바이트 순서를 바꾸고 정수와 부동소수점으로 읽은 값까지 한 번에 표시.", jaName: "エンディアン変換ツール", jaDescription: "リトルエンディアンとビッグエンディアンの相互変換。整数・浮動小数点で読んだ値も同時に表示。", description: "Swap byte order of hex values: 16/32/64-bit, word swap.", category: "data-converters", p0: false, locale: "both", status: "live", tags: ["endian", "byte order", "swap", "hex"] },
  { slug: "q-format", name: "Fixed-Point Q-Format Converter", description: "Convert real numbers ↔ fixed-point Qm.n representation.", category: "data-converters", p0: false, locale: "en", status: "live", tags: ["fixed point", "q format", "dsp"] },

  // 4) PLC & Industrial
  { slug: "plc-analog-scaling", name: "PLC Analog Scaling Calculator", koName: "PLC 아날로그 스케일링 계산기", koDescription: "Raw 카운트 ↔ 공학 단위 변환. 검증된 벤더 프리셋(S7) 지원.", description: "Raw counts ↔ engineering units with verified vendor presets.", category: "plc-industrial", p0: true, locale: "both", status: "live", tags: ["plc", "analog", "scaling", "raw", "s7"] },
  { slug: "4-20ma-scaling", name: "4-20mA Scaling Calculator", koName: "4-20mA 스케일링 계산기", koDescription: "전류 루프 ↔ 공정값 변환. 단선(open loop)·범위 이탈 판정 포함.", description: "Current loop ↔ process value with open-loop and range warnings.", category: "plc-industrial", p0: true, locale: "both", status: "live", tags: ["4-20ma", "current loop", "scaling", "plc"] },
  { slug: "two-point-calibration", name: "2-Point Calibration Calculator", description: "Derive slope and offset from two measured reference points.", category: "plc-industrial", p0: false, locale: "en", status: "live", tags: ["calibration", "slope", "offset"] },
  { slug: "signal-converter", name: "Signal Converter", description: "Convert between mA, V and psi process signal ranges.", category: "plc-industrial", p0: false, locale: "en", status: "live", tags: ["ma", "voltage", "psi", "signal"] },
  { slug: "bcd-converter", name: "BCD Converter", koName: "BCD 변환기", koDescription: "BCD ↔ 10진수 변환. 니블 단위 검증과 오류 위치 표시.", description: "BCD ↔ decimal with per-nibble validation and error position.", category: "plc-industrial", p0: true, locale: "both", status: "live", tags: ["bcd", "plc", "decimal", "nibble"] },
  { slug: "loop-burden", name: "Loop Burden Calculator", description: "Check 4-20mA loop voltage budget against device burdens.", category: "plc-industrial", p0: false, locale: "en", status: "live", tags: ["loop", "burden", "4-20ma", "voltage"] },
  { slug: "modbus-address-converter", name: "Modbus Address Converter", description: "Translate 0-based, 1-based and 4xxxx Modbus register notations.", category: "plc-industrial", p0: false, locale: "en", status: "live", tags: ["modbus", "address", "register", "40001"] },
  { slug: "s7-address-converter", name: "Siemens S7 Address Converter", description: "Decode %MW/%M/DB addresses, the bytes they cover, and overlaps.", category: "plc-industrial", p0: false, locale: "en", status: "live", tags: ["s7", "siemens", "plc", "address", "db", "overlap"] },
  { slug: "mitsubishi-address-converter", name: "Mitsubishi MELSEC Address Converter", description: "MELSEC device numbers with the right radix — octal X/Y on FX5, hex on iQ-R.", category: "plc-industrial", p0: false, locale: "en", status: "live", tags: ["mitsubishi", "melsec", "plc", "address", "octal", "fx5", "iq-r"] },
  { slug: "ab-slc-address-converter", name: "Allen-Bradley SLC 500 Address Converter", description: "Decode N7:2/8, B3/16 and slot-based I:2.1/3 SLC addresses.", category: "plc-industrial", p0: false, locale: "en", status: "live", tags: ["allen-bradley", "rockwell", "slc", "plc", "address", "n7"] },
  { slug: "ls-xgt-address-converter", name: "LS XGT / XGK Address Converter", description: "Split XGK addresses into word and hex bit, bit and word devices alike.", category: "plc-industrial", p0: false, locale: "en", status: "live", tags: ["ls", "xgt", "xgk", "xgb", "plc", "address"] },
  { slug: "xgt-cnet-decoder", name: "LS XGT Cnet Frame Decoder", description: "Split an XGT Cnet frame into its fields and verify the BCC.", category: "plc-industrial", p0: true, locale: "en", status: "live", tags: ["xgt", "cnet", "ls", "plc", "decoder", "bcc"] },
  { slug: "xgt-cnet-builder", name: "LS XGT Cnet Frame Builder", description: "Build XGT Cnet request frames with sizes and BCC computed.", category: "plc-industrial", p0: true, locale: "en", status: "live", tags: ["xgt", "cnet", "ls", "plc", "builder", "bcc"] },
  { slug: "plc-timer-comparison", name: "PLC Timer Comparison", description: "IEC TON/TOF/TP vs Allen-Bradley TON/TOF/RTO, scan by scan, as a timing diagram.", category: "plc-industrial", p0: false, locale: "en", status: "live", tags: ["plc", "timer", "ton", "tof", "tp", "rto", "tonr", "iec 61131-3", "allen-bradley", "logix", "siemens", "timing diagram"] },
  { slug: "plc-edge-one-shot", name: "PLC Edge Detection & One-Shots", description: "R_TRIG/F_TRIG and Siemens P/N vs Allen-Bradley ONS, OSR, OSF, scan by scan.", category: "plc-industrial", p0: false, locale: "en", status: "live", tags: ["plc", "edge", "one shot", "r_trig", "f_trig", "ons", "osr", "osf", "rising edge", "falling edge", "allen-bradley", "siemens"] },
  { slug: "plc-scan-order", name: "PLC Scan Order Pitfalls", description: "Double coil, one-shot rung order and set-vs-reset latches, scan by scan.", category: "plc-industrial", p0: false, locale: "en", status: "live", tags: ["plc", "scan", "double coil", "ote", "otl", "otu", "sr", "rs", "seal-in", "latch", "ladder", "rung order"] },
  { slug: "plc-jmp-mcr", name: "PLC JMP vs MCR", description: "Jumped rungs freeze, MCR-disabled rungs run false: OTE, TON, TOF and RTO side by side, scan by scan.", category: "plc-industrial", p0: false, locale: "en", status: "live", tags: ["plc", "jmp", "lbl", "mcr", "master control reset", "jump", "skipped rungs", "ton", "tof", "rto", "allen-bradley", "logix", "ladder"] },
  { slug: "plc-pls-plf", name: "PLS/PLF and OUTP/OUTN", description: "Mitsubishi LDP/PLS and LS LOADP/OUTP pulses scan by scan, and why a jumped pulse coil stays ON.", category: "plc-industrial", p0: false, locale: "en", status: "live", tags: ["plc", "pls", "plf", "ldp", "ldf", "outp", "outn", "loadp", "loadn", "pulse", "mitsubishi", "melsec", "fx5", "ls electric", "xgk", "xgb", "cj", "jmp"] },

  // 5) Sensor & Signal
  { slug: "pt100-calculator", name: "PT100 / PT1000 Calculator", deName: "Pt100-Rechner", deDescription: "Widerstand in Temperatur umrechnen und zurück, für Pt100 und Pt1000 nach DIN EN 60751.", koName: "PT100 / PT1000 계산기", koDescription: "IEC 60751(Callendar-Van Dusen) 기준 저항 ↔ 온도 변환.", description: "RTD resistance ↔ temperature per IEC 60751 (Callendar-Van Dusen).", category: "sensor-signal", p0: true, locale: "both", status: "live", tags: ["pt100", "pt1000", "rtd", "temperature", "resistance"] },
  { slug: "thermocouple-calculator", name: "Thermocouple Calculator", description: "mV ↔ °C for types K/J/T/E/N/R/S/B with cold-junction compensation.", category: "sensor-signal", p0: true, locale: "en", status: "live", tags: ["thermocouple", "type k", "type s", "temperature", "mv", "mv range", "chart", "fahrenheit", "mv source", "cold junction", "its-90"] },
  { slug: "ntc-thermistor-calculator", name: "NTC Thermistor Calculator", description: "NTC resistance ↔ temperature by Beta and Steinhart-Hart, with a 3-point fit.", category: "sensor-signal", p0: true, locale: "en", status: "live", tags: ["ntc", "thermistor", "steinhart-hart", "beta", "temperature", "resistance"] },
  { slug: "gage-rr-calculator", name: "Gage R&R Calculator", description: "Paste a test log and get a Gage R&R verdict for hundreds of tests at once: ANOVA, % tolerance, ndc. With Cg/Cgk, linearity, stability and kappa.", koName: "Gage R&R 계산기", koDescription: "측정 로그를 붙여 넣으면 수백 개 항목의 게이지 R&R을 한 번에 판정: 분산분석, 공차 %, ndc. Cg/Cgk, 선형성, 안정성, 카파 포함.", deName: "Gage-R&R-Rechner", deDescription: "Prüfprotokoll einfügen und hunderte Merkmale auf einmal beurteilen: ANOVA, % der Toleranz, ndc. Mit Cg/Cgk, Linearität, Stabilität und Kappa.", category: "sensor-signal", p0: true, locale: "both", status: "live", tags: ["gage r&r", "msa", "anova", "gauge rr", "measurement system analysis", "cg", "cgk", "ndc", "kappa", "repeatability", "test station", "messsystemanalyse", "게이지", "측정시스템분석"] },
  { slug: "measurement-accuracy", name: "Measurement Accuracy Calculator", description: "Turn an instrument’s ±(% of reading + % of range) spec into an absolute error.", category: "sensor-signal", p0: true, locale: "en", status: "live", tags: ["accuracy", "uncertainty", "dmm", "counts", "percent of reading", "calibration"] },
  { slug: "adc-calculator", name: "ADC Calculator", jaName: "AD 変換 計算ツール", jaDescription: "AD 変換値と電圧の相互換算、分解能（1 LSB）、分圧抵抗、2 の補数出力に対応。", koName: "ADC 계산기", koDescription: "N비트 ADC 카운트 ↔ 전압 변환, LSB 크기 계산.", description: "Counts ↔ voltage for N-bit ADCs, with LSB size.", category: "sensor-signal", p0: true, locale: "both", status: "live", tags: ["adc", "counts", "voltage", "resolution", "lsb"] },
  { slug: "voltage-divider", name: "Voltage Divider Calculator", description: "Divider formula both ways with nearest E24/E96 pairs, 24 V/10 V → 3.3 V table and loading error.", category: "sensor-signal", p0: false, locale: "en", status: "live", tags: ["voltage divider", "resistor", "e24", "e96", "formula", "adc input", "loading"] },
  { slug: "rms-peak", name: "RMS ↔ Peak Converter", description: "Convert RMS, peak and peak-to-peak for sine waveforms.", category: "sensor-signal", p0: false, locale: "en", status: "live", tags: ["rms", "peak", "sine", "amplitude"] },
  { slug: "db-dbm", name: "dB · dBm Calculator", description: "Convert power ratios, dB, dBm and voltage levels.", category: "sensor-signal", p0: false, locale: "en", status: "live", tags: ["db", "dbm", "power", "ratio"] },

  // 6) Embedded & MCU
  { slug: "can-bit-timing", name: "CAN Bit Timing Calculator", description: "CAN and CAN FD bit timing for STM32, MCP2515, MCP2518FD and others: prescaler, segments, sample point, register values, HAL code.", category: "embedded-mcu", p0: false, locale: "en", status: "live", tags: ["can", "can fd", "bit timing", "prescaler", "sample point", "stm32", "fdcan", "bxcan", "mcp2515", "btr"] },
  { slug: "i2c-pullup", name: "I2C Pull-up Calculator", description: "Pull-up resistor bounds from bus capacitance and speed mode.", category: "embedded-mcu", p0: false, locale: "en", status: "live", tags: ["i2c", "pullup", "resistor", "bus"] },
  { slug: "stm32-timer", name: "STM32 Timer Calculator", description: "PSC/ARR pairs and the timer period for a target frequency, ranked by error.", category: "embedded-mcu", p0: false, locale: "en", status: "live", tags: ["stm32", "timer", "prescaler", "pwm", "psc", "arr", "period"] },
  { slug: "uart-baud-error", name: "UART Baud Rate Error Calculator", description: "Actual baud and error % from clock and divider settings.", category: "embedded-mcu", p0: false, locale: "en", status: "live", tags: ["uart", "baud", "error", "clock"] },
  { slug: "struct-padding", name: "Struct Padding Visualizer", description: "Visualize C struct member offsets, padding and total size.", category: "embedded-mcu", p0: false, locale: "en", status: "live", tags: ["struct", "padding", "alignment", "c"] },
  { slug: "bit-field-extractor", name: "Bit Field Extractor", description: "Extract and label bit fields from register values.", category: "embedded-mcu", p0: false, locale: "en", status: "live", tags: ["bit field", "register", "mask", "shift"] },

  // Reliability, availability and maintainability
  { slug: "mtbf-calculator", name: "MTBF Calculator", description: "Predict MTBF from your BOM or parts list with MIL-HDBK-217F Notice 2: parts count or part stress.", koName: "MTBF 계산기", koDescription: "BOM 이나 부품 목록으로 MIL-HDBK-217F Notice 2 MTBF 를 계산합니다. 부품 수 방식과 부품 응력법.", category: "reliability", p0: false, locale: "both", status: "live", tags: ["mtbf", "reliability", "failure rate", "mil-hdbk-217f", "fit", "fpmh", "bom", "parts count", "고장률", "신뢰도"] },
  { slug: "weibull-analysis", name: "Weibull Analysis", description: "Fit your failure and suspension times: Weibull β and η, probability plot, B10 life and confidence bounds.", koName: "와이블 분석", koDescription: "고장·중단 시간으로 Weibull β·η 를 추정합니다. 확률지 그림, B10 수명, 신뢰 구간.", category: "reliability", p0: false, locale: "both", status: "live", tags: ["weibull", "reliability", "b10 life", "life data", "failure data", "probability plot", "censored", "mle", "와이블", "b10 수명"] },
  { slug: "reliability-block-diagram", name: "Reliability Block Diagram", description: "Nest series, parallel and k-out-of-n blocks: reliability R(t), steady-state availability, downtime per year and every step.", koName: "신뢰도 블록 다이어그램", koDescription: "직렬·병렬·k-out-of-n 블록을 중첩해 신뢰도, 가용도, 연간 정지 시간을 계산합니다.", category: "reliability", p0: false, locale: "both", status: "live", tags: ["reliability block diagram", "rbd", "availability", "k-out-of-n", "redundancy", "series", "parallel", "system reliability", "가용도", "병렬"] },
  { slug: "derating-check", name: "Derating Check", description: "Screen a BOM against the derating limits of NASA EEE-INST-002: each line with its stress, limit, margin, table and page.", koName: "디레이팅 점검", koDescription: "BOM 을 NASA EEE-INST-002 디레이팅 한계와 견줍니다. 줄마다 응력, 한계, 여유, 표와 쪽.", category: "reliability", p0: false, locale: "both", status: "live", tags: ["derating", "component derating", "eee-inst-002", "nasa", "bom", "stress analysis", "capacitor voltage derating", "resistor power derating", "reliability", "디레이팅"] },
  { slug: "fmeca-worksheet", name: "FMECA Worksheet", description: "MIL-STD-1629A worksheet: failure mode and item criticality numbers, criticality matrix, CSV and Excel, failure rates from an MTBF project.", koName: "FMECA 작업표", koDescription: "MIL-STD-1629A 작업표: 고장 모드·품목 치명도, 치명도 행렬, CSV·Excel, MTBF 프로젝트의 고장률 가져오기.", category: "reliability", p0: false, locale: "both", status: "live", tags: ["fmeca", "fmea", "mil-std-1629a", "criticality analysis", "criticality matrix", "failure mode", "rpn", "reliability", "치명도", "fmea 양식"] },

  // 7) Avionics & Data Bus (MIL-STD-1553B — public standard)
  { slug: "mil-1553-command-word", name: "MIL-STD-1553B Command Word Decoder", description: "Decode and build 1553B command words: RT address, T/R, subaddress, word count, mode codes.", category: "avionics-databus", p0: false, locale: "en", status: "live", tags: ["1553", "milstd1553", "avionics", "command word", "military bus"] },
  { slug: "mil-1553-status-word", name: "MIL-STD-1553B Status Word Decoder", description: "Decode 1553B status words: RT address and every status flag bit.", category: "avionics-databus", p0: false, locale: "en", status: "live", tags: ["1553", "milstd1553", "avionics", "status word", "military bus"] },
  { slug: "mil-1553-mode-codes", name: "MIL-STD-1553B Mode Code Reference", description: "Look up 1553B mode codes by T/R bit and code, with data-word rules.", category: "avionics-databus", p0: false, locale: "en", status: "live", tags: ["1553", "milstd1553", "avionics", "mode code", "reference"] },
  { slug: "mil-1553-message-decoder", name: "MIL-STD-1553B Message Decoder", description: "Lay out a full 1553B transaction: command, data words and status, with parity checks.", category: "avionics-databus", p0: false, locale: "en", status: "live", tags: ["1553", "milstd1553", "avionics", "message", "transaction"] },
  { slug: "arinc-429-decoder", name: "ARINC 429 Word Decoder", description: "Decode a 429 word: octal label, SDI, SSM, BNR/BCD and odd parity.", category: "avionics-databus", p0: true, locale: "en", status: "live", tags: ["arinc429", "arinc", "avionics", "label", "octal label", "sdi", "bnr", "bcd", "ssm", "decoder"] },
  { slug: "arinc-429-builder", name: "ARINC 429 Word Builder", description: "Build a 429 word from label, SDI, SSM and data — parity computed.", category: "avionics-databus", p0: false, locale: "en", status: "live", tags: ["arinc429", "arinc", "avionics", "builder", "encoder", "label"] },

  // 8) File Tools
  { slug: "tdms-to-csv", name: "TDMS to Excel & CSV Converter", koName: "TDMS 파일 엑셀 변환", koDescription: "NI TDMS 파일을 브라우저에서 바로 엑셀이나 CSV로 변환. 시간 열과 DAQmx 스케일 적용, 업로드 없음.", deName: "TDMS in Excel oder CSV umwandeln", deDescription: "TDMS-Dateien von LabVIEW und DAQmx im Browser öffnen und als Excel oder CSV speichern, mit Zeitspalte. Ohne Upload.", description: "Convert NI TDMS files to Excel or CSV in your browser, with time column and DAQmx scaling. No upload.", category: "file-tools", p0: true, locale: "both", status: "live", tags: ["tdms", "csv", "excel", "xlsx", "labview", "ni", "daqmx", "convert"] },
  { slug: "tdms-viewer", name: "TDMS Viewer", description: "Open TDMS files without LabVIEW: plot channels, read groups, units and properties in the browser.", category: "file-tools", p0: false, locale: "en", status: "live", tags: ["tdms", "viewer", "labview", "ni"] },
  { slug: "mdb-viewer", name: "MDB / ACCDB Viewer", description: "Open a Microsoft Access database without Access: browse tables, read queries as SQL, export to CSV.", category: "file-tools", p0: false, locale: "en", status: "live", tags: ["mdb", "accdb", "access", "database", "viewer", "teststand", "csv"] },
  { slug: "stdf-viewer", name: "STDF Viewer & CSV Converter", description: "Open STDF test data in your browser: yield, bins, wafer map, limits and Cpk of every test, export to Excel or CSV. No upload.", category: "file-tools", p0: false, locale: "en", status: "live", tags: ["stdf", "semiconductor", "ate", "wafer map", "yield", "cpk", "teradyne", "advantest", "csv", "viewer"] },
  { slug: "winmail-dat-opener", name: "Winmail.dat Opener", description: "Open winmail.dat, Outlook .msg and .eml files in your browser: read the mail, save the attachments, no upload.", deName: "winmail.dat öffnen", deDescription: "winmail.dat, Outlook-Dateien (.msg) und .eml im Browser öffnen: Nachricht lesen, Anhänge speichern, nichts wird hochgeladen.", category: "file-tools", p0: false, locale: "en", status: "live", tags: ["winmail.dat", "msg", "eml", "tnef", "outlook", "email", "attachment", "p7m", "viewer"] },
  { slug: "pub-viewer", name: "PUB File Viewer", description: "Open Microsoft Publisher .pub files without Publisher: see the pages, print or save them as PDF, copy the text, take out pictures. No upload.", deName: "PUB-Datei öffnen", deDescription: "Publisher-Dateien (.pub) ohne Publisher öffnen: Seiten ansehen, drucken oder als PDF speichern, Text kopieren, Bilder entnehmen. Nichts wird hochgeladen.", category: "file-tools", p0: false, locale: "en", status: "live", tags: ["pub", "publisher", "microsoft publisher", "pdf", "viewer", "converter", "wmf", "emf"] },
  { slug: "mf4-viewer", name: "MF4 Viewer & CSV Converter", description: "Open MF4, MDF and INCA .dat measurement files in your browser: plot channels, export them to CSV, no upload.", deName: "MF4-Viewer und CSV-Konverter", deDescription: "MF4-, MDF- und INCA-.dat-Messdateien im Browser öffnen: Kanäle zeichnen und als CSV exportieren, ohne Upload.", category: "file-tools", p0: false, locale: "en", status: "live", tags: ["mf4", "mdf", "mdf4", "asam", "inca", "canape", "csv", "measurement", "viewer", "dat"] },
  { slug: "odt-ods-viewer", name: "ODT, ODS & ODP Viewer", description: "Open OpenDocument files in your browser: letters, spreadsheets and slides, password-protected ones too. No upload.", deName: "ODT-, ODS- und ODP-Viewer", deDescription: "OpenDocument-Dateien im Browser öffnen: Texte, Tabellen und Präsentationen, auch mit Passwort. Nichts wird hochgeladen.", category: "file-tools", p0: false, locale: "en", status: "live", tags: ["odt", "ods", "odp", "opendocument", "libreoffice", "openoffice", "password", "viewer", "csv"] },
  { slug: "csv-waveform-plotter", name: "CSV Waveform Plotter", description: "Plot waveform columns from CSV files, fully client-side.", category: "file-tools", p0: false, locale: "en", status: "live", tags: ["csv", "plot", "waveform", "chart"] },
  { slug: "blf-to-csv", name: "BLF to CSV & ASC Converter", description: "Convert Vector BLF, ASC, PEAK TRC and candump logs in your browser, and decode their signals with a DBC file. No upload.", deName: "BLF in CSV und ASC umwandeln", deDescription: "CAN-Logs von Vector (.blf, .asc), PEAK (.trc) und candump im Browser umwandeln und mit einer DBC-Datei dekodieren. Ohne Upload.", category: "file-tools", p0: false, locale: "en", status: "live", tags: ["blf", "asc", "trc", "can", "log", "candump", "dbc", "vector", "canoe", "csv", "convert"] },
  { slug: "hex-file-viewer", name: "Hex File Viewer", description: "View any file as a hex dump with ASCII column.", category: "file-tools", p0: false, locale: "en", status: "live", tags: ["hex", "viewer", "dump", "binary"] },
  { slug: "hex-srec-bin", name: "Intel HEX · S-Record ↔ BIN Converter", koName: "HEX 파일 BIN 변환기", koDescription: "Intel HEX, S19, BIN 펌웨어 파일을 서로 변환하고 합치기. 체크섬 확인, C 배열 저장, 업로드 없음.", jaName: "HEX・BIN 変換ツール", jaDescription: "インテル HEX、モトローラ S レコード、BIN を相互変換・結合。チェックサムを検査し、アップロードはしません。", description: "Convert firmware images between Intel HEX, S-Record and raw binary.", category: "file-tools", p0: false, locale: "both", status: "live", tags: ["intel hex", "srec", "bin", "firmware"] },
  { slug: "hex-file-compare", name: "Hex File Compare", koName: "HEX 파일 비교", koDescription: "Intel HEX, S19, BIN 펌웨어 두 개를 주소 기준으로 비교. 줄 길이와 순서가 달라도 실제 바이트 차이만 표시, 업로드 없음.", deName: "Hex-Dateien vergleichen", deDescription: "Zwei Firmware-Dateien in Intel HEX, S19 oder BIN nach Adressen vergleichen. Zeilenlänge und Reihenfolge spielen keine Rolle. Ohne Upload.", description: "Compare two firmware files by address: Intel HEX, S19 or BIN, in any combination. Shows only bytes that really differ. No upload.", category: "file-tools", p0: false, locale: "both", status: "live", tags: ["hex", "compare", "diff", "intel hex", "s19", "srec", "bin", "firmware"] },
];

// 41 public tools = all except the two ko-only XGT tools and secondary URLs.
export const PUBLIC_TOOL_COUNT = TOOLS.filter((t) => t.locale !== "ko" && !t.hubHidden).length;

export function toolsByCategory(id: CategoryId): ToolMeta[] {
  return TOOLS.filter((t) => t.category === id && !t.hubHidden);
}
