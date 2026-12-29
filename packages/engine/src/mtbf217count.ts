// MIL-HDBK-217F Appendix A, parts count reliability prediction, as revised by Notices 1 and 2.
//
// The handbook gives a generic failure rate per part type and environment,
// multiplied by a quality factor: lambda = sum of N * lambda_g * pi_Q.
//
// Transcribed from page images of the handbook, then read a second time column
// by column; the second reading is in vectors/mtbf217count-reread.json and a
// test compares the two cell by cell. Values are as printed. Two notes:
//  - Where the scan drops a decimal point (LED in cannon launch, p. A-6, and
//    three "M" columns of p. A-9) the value follows the neighbouring columns.
//  - Page A-7 prints .040 for RQ and RVC resistors in ground benign, ten times
//    what the part stress model gives. Kept as printed: it errs on the high side.
//  - The surface mount board row of p. A-10 is left out: its printed values run
//    against the section 16.2 model. Use the part stress method for those joints.
import { MTBF217_ENVIRONMENTS } from "./mtbf217";

/** "*" in the handbook: the part is not normally used in that environment. */
type Row = [id: string, name: string, quality: string, stress: string, page: string, rates: string];

const ROWS: Row[] = [
  // Appendix A, page A-2
  ["ic-bip-logic-100", "Bipolar gate or logic array, 1 to 100 gates (16 pin)", "microcircuit", "ic-ttl-digital", "A-2", ".0036 .012 .024 .024 .035 .025 .030 .032 .049 .047 .0036 .030 .069 1.2"],
  ["ic-bip-logic-1000", "Bipolar gate or logic array, 101 to 1,000 gates (24 pin)", "microcircuit", "ic-ttl-digital", "A-2", ".0060 .020 .038 .037 .055 .039 .048 .051 .077 .074 .0060 .046 .11 1.9"],
  ["ic-bip-logic-3000", "Bipolar gate or logic array, 1,001 to 3,000 gates (40 pin)", "microcircuit", "ic-ttl-digital", "A-2", ".011 .035 .066 .065 .097 .070 .085 .091 .14 .13 .011 .082 .19 3.3"],
  ["ic-bip-logic-10000", "Bipolar gate or logic array, 3,001 to 10,000 gates (128 pin)", "microcircuit", "ic-ttl-digital", "A-2", ".033 .12 .22 .22 .33 .23 .28 .30 .46 .44 .033 .28 .65 12"],
  ["ic-bip-logic-30000", "Bipolar gate or logic array, 10,001 to 30,000 gates (180 pin)", "microcircuit", "ic-ttl-digital", "A-2", ".052 .17 .33 .33 .48 .34 .42 .45 .68 .65 .052 .41 .95 17"],
  ["ic-bip-logic-60000", "Bipolar gate or logic array, 30,001 to 60,000 gates (224 pin)", "microcircuit", "ic-ttl-digital", "A-2", ".075 .23 .44 .43 .63 .46 .56 .61 .90 .85 .075 .53 1.2 21"],
  ["ic-bip-linear-100", "Bipolar linear IC, 1 to 100 transistors (14 pin)", "microcircuit", "ic-linear", "A-2", ".0095 .024 .039 .034 .049 .057 .062 .12 .13 .076 .0095 .044 .096 1.1"],
  ["ic-bip-linear-300", "Bipolar linear IC, 101 to 300 transistors (18 pin)", "microcircuit", "ic-linear", "A-2", ".017 .041 .065 .054 .078 .10 .11 .22 .24 .13 .017 .072 .15 1.4"],
  ["ic-bip-linear-1000", "Bipolar linear IC, 301 to 1,000 transistors (24 pin)", "microcircuit", "ic-linear", "A-2", ".033 .074 .11 .092 .13 .19 .19 .41 .44 .22 .033 .12 .26 2.0"],
  ["ic-bip-linear-10000", "Bipolar linear IC, 1,001 to 10,000 transistors (40 pin)", "microcircuit", "ic-linear", "A-2", ".050 .12 .18 .15 .21 .29 .30 .63 .67 .35 .050 .19 .41 3.4"],
  ["ic-bip-pla-200", "Bipolar programmable logic array, up to 200 gates (16 pin)", "microcircuit", "", "A-2", ".0061 .016 .029 .027 .040 .032 .037 .044 .061 .054 .0061 .034 .076 1.2"],
  ["ic-bip-pla-1000", "Bipolar programmable logic array, 201 to 1,000 gates (24 pin)", "microcircuit", "", "A-2", ".011 .028 .048 .045 .065 .054 .063 .077 .10 .089 .011 .057 .12 1.9"],
  ["ic-bip-pla-5000", "Bipolar programmable logic array, 1,001 to 5,000 gates (40 pin)", "microcircuit", "", "A-2", ".022 .052 .087 .082 .12 .099 .11 .14 .19 .16 .022 .10 .22 3.3"],
  ["ic-mos-logic-100", "CMOS/MOS gate or logic array, 1 to 100 gates (16 pin)", "microcircuit", "ic-mos-digital", "A-2", ".0057 .015 .027 .027 .039 .029 .035 .039 .056 .052 .0057 .033 .074 1.2"],
  ["ic-mos-logic-1000", "CMOS/MOS gate or logic array, 101 to 1,000 gates (24 pin)", "microcircuit", "ic-mos-digital", "A-2", ".010 .026 .045 .043 .062 .049 .057 .066 .092 .083 .010 .053 .12 1.9"],
  ["ic-mos-logic-3000", "CMOS/MOS gate or logic array, 1,001 to 3,000 gates (40 pin)", "microcircuit", "ic-mos-digital", "A-2", ".019 .047 .080 .077 .11 .088 .10 .12 .17 .15 .019 .095 .21 3.3"],
  ["ic-mos-logic-10000", "CMOS/MOS gate or logic array, 3,001 to 10,000 gates (128 pin)", "microcircuit", "ic-mos-digital", "A-2", ".049 .14 .25 .24 .36 .27 .32 .36 .51 .48 .049 .30 .69 12"],
  ["ic-mos-logic-30000", "CMOS/MOS gate or logic array, 10,001 to 30,000 gates (180 pin)", "microcircuit", "ic-mos-digital", "A-2", ".084 .22 .39 .37 .54 .42 .49 .56 .79 .72 .084 .46 1.0 17"],
  ["ic-mos-logic-60000", "CMOS/MOS gate or logic array, 30,001 to 60,000 gates (224 pin)", "microcircuit", "ic-mos-digital", "A-2", ".13 .31 .53 .51 .73 .59 .69 .82 1.1 .98 .13 .63 1.4 21"],
  ["ic-mos-linear-100", "MOS linear IC, 1 to 100 transistors (14 pin)", "microcircuit", "ic-linear", "A-2", ".0095 .024 .039 .034 .049 .057 .062 .12 .13 .076 .0095 .044 .096 1.1"],
  ["ic-mos-linear-300", "MOS linear IC, 101 to 300 transistors (18 pin)", "microcircuit", "ic-linear", "A-2", ".017 .041 .065 .054 .078 .10 .11 .22 .24 .13 .017 .072 .15 1.4"],
  ["ic-mos-linear-1000", "MOS linear IC, 301 to 1,000 transistors (24 pin)", "microcircuit", "ic-linear", "A-2", ".033 .074 .11 .092 .13 .19 .19 .41 .44 .22 .033 .12 .26 2.0"],
  ["ic-mos-linear-10000", "MOS linear IC, 1,001 to 10,000 transistors (40 pin)", "microcircuit", "ic-linear", "A-2", ".05 .12 .18 .15 .21 .29 .30 .63 .67 .35 .05 .19 .41 3.4"],
  ["ic-mos-fpla-500", "MOS floating gate programmable logic, up to 500 gates (24 pin)", "microcircuit", "", "A-2", ".0046 .018 .035 .035 .052 .035 .044 .044 .070 .070 .0046 .044 .10 1.9"],
  ["ic-mos-fpla-2000", "MOS floating gate programmable logic, 501 to 2,000 gates (28 pin)", "microcircuit", "", "A-2", ".0056 .021 .042 .042 .062 .042 .052 .053 .084 .083 .0056 .052 .12 2.3"],
  ["ic-mos-fpla-5000", "MOS floating gate programmable logic, 2,001 to 5,000 gates (28 pin)", "microcircuit", "", "A-2", ".0061 .022 .043 .042 .063 .043 .054 .055 .086 .084 .0061 .053 .13 2.3"],
  ["ic-mos-fpla-20000", "MOS floating gate programmable logic, 5,001 to 20,000 gates (40 pin)", "microcircuit", "", "A-2", ".0095 .033 .064 .063 .094 .065 .080 .083 .13 .13 .0095 .079 .19 3.3"],
  ["ic-bip-cpu-8", "Bipolar microprocessor, up to 8 bits (40 pin)", "microcircuit", "ic-ttl-microprocessor", "A-2", ".028 .061 .098 .091 .13 .12 .13 .17 .22 .18 .028 .11 .24 3.3"],
  ["ic-bip-cpu-16", "Bipolar microprocessor, up to 16 bits (64 pin)", "microcircuit", "ic-ttl-microprocessor", "A-2", ".052 .11 .18 .16 .23 .21 .24 .32 .39 .31 .052 .20 .41 5.6"],
  ["ic-bip-cpu-32", "Bipolar microprocessor, up to 32 bits (128 pin)", "microcircuit", "ic-ttl-microprocessor", "A-2", ".11 .23 .36 .33 .47 .44 .49 .65 .81 .65 .11 .42 .86 12"],
  ["ic-mos-cpu-8", "MOS microprocessor or microcontroller, up to 8 bits (40 pin)", "microcircuit", "ic-mos-microprocessor", "A-2", ".048 .089 .13 .12 .16 .16 .17 .24 .28 .22 .048 .15 .28 3.4"],
  ["ic-mos-cpu-16", "MOS microprocessor or microcontroller, up to 16 bits (64 pin)", "microcircuit", "ic-mos-microprocessor", "A-2", ".093 .17 .24 .22 .29 .30 .32 .45 .52 .40 .093 .27 .50 5.6"],
  ["ic-mos-cpu-32", "MOS microprocessor or microcontroller, up to 32 bits (128 pin)", "microcircuit", "ic-mos-microprocessor", "A-2", ".19 .34 .49 .45 .60 .61 .66 .90 1.1 .82 .19 .54 1.0 12"],
  // Appendix A, page A-3
  ["mem-mos-rom-16k", "MOS ROM, up to 16K bits (24 pin)", "microcircuit", "memory-mos-rom", "A-3", ".0047 .018 .036 .035 .053 .037 .045 .048 .074 .071 .0047 .044 .11 1.9"],
  ["mem-mos-rom-64k", "MOS ROM, 16K to 64K bits (28 pin)", "microcircuit", "memory-mos-rom", "A-3", ".0059 .022 .043 .042 .063 .045 .055 .060 .090 .086 .0059 .053 .13 2.3"],
  ["mem-mos-rom-256k", "MOS ROM, 64K to 256K bits (28 pin)", "microcircuit", "memory-mos-rom", "A-3", ".0067 .023 .045 .044 .066 .048 .059 .068 .099 .089 .0067 .055 .13 2.3"],
  ["mem-mos-rom-1m", "MOS ROM, 256K to 1M bits (40 pin)", "microcircuit", "memory-mos-rom", "A-3", ".011 .036 .068 .066 .098 .075 .090 .11 .15 .14 .011 .083 .20 3.3"],
  ["mem-mos-prom-16k", "MOS PROM, EPROM, EEPROM or flash, up to 16K bits (24 pin)", "microcircuit", "memory-mos-prom", "A-3", ".0049 .018 .036 .036 .053 .037 .046 .049 .075 .072 .0048 .045 .11 1.9"],
  ["mem-mos-prom-64k", "MOS PROM, EPROM, EEPROM or flash, 16K to 64K bits (28 pin)", "microcircuit", "memory-mos-prom", "A-3", ".0061 .022 .044 .043 .064 .046 .056 .062 .093 .087 .0062 .054 .13 2.3"],
  ["mem-mos-prom-256k", "MOS PROM, EPROM, EEPROM or flash, 64K to 256K bits (28 pin)", "microcircuit", "memory-mos-prom", "A-3", ".0072 .024 .046 .045 .067 .051 .061 .073 .10 .092 .0072 .057 .13 2.3"],
  ["mem-mos-prom-1m", "MOS PROM, EPROM, EEPROM or flash, 256K to 1M bits (40 pin)", "microcircuit", "memory-mos-prom", "A-3", ".012 .038 .071 .068 .10 .080 .095 .12 .16 .14 .012 .086 .20 3.3"],
  ["mem-dram-16k", "DRAM, up to 16K bits (18 pin)", "microcircuit", "memory-dram", "A-3", ".0040 .014 .027 .027 .040 .029 .035 .040 .059 .055 .0040 .034 .080 1.4"],
  ["mem-dram-64k", "DRAM, 16K to 64K bits (22 pin)", "microcircuit", "memory-dram", "A-3", ".0055 .019 .036 .034 .051 .039 .047 .056 .079 .070 .0055 .043 .10 1.7"],
  ["mem-dram-256k", "DRAM, 64K to 256K bits (24 pin)", "microcircuit", "memory-dram", "A-3", ".0074 .023 .043 .040 .060 .049 .058 .076 .10 .084 .0074 .051 .12 1.9"],
  ["mem-dram-1m", "DRAM, 256K to 1M bits (28 pin)", "microcircuit", "memory-dram", "A-3", ".011 .032 .057 .053 .077 .070 .080 .12 .15 .11 .011 .067 .15 2.3"],
  ["mem-mos-sram-16k", "MOS SRAM, up to 16K bits (18 pin)", "microcircuit", "memory-mos-sram", "A-3", ".0079 .022 .038 .034 .050 .048 .054 .083 .10 .073 .0079 .044 .098 1.4"],
  ["mem-mos-sram-64k", "MOS SRAM, 16K to 64K bits (22 pin)", "microcircuit", "memory-mos-sram", "A-3", ".014 .034 .057 .050 .073 .077 .085 .14 .17 .11 .014 .065 .14 1.8"],
  ["mem-mos-sram-256k", "MOS SRAM, 64K to 256K bits (24 pin)", "microcircuit", "memory-mos-sram", "A-3", ".023 .053 .084 .071 .10 .12 .13 .25 .27 .16 .023 .092 .19 1.9"],
  ["mem-mos-sram-1m", "MOS SRAM, 256K to 1M bits (28 pin)", "microcircuit", "memory-mos-sram", "A-3", ".043 .092 .14 .11 .16 .22 .23 .46 .49 .26 .043 .15 .30 2.3"],
  ["mem-bip-rom-16k", "Bipolar ROM or PROM, up to 16K bits (24 pin)", "microcircuit", "memory-bipolar-rom", "A-3", ".010 .028 .050 .046 .067 .062 .070 .10 .13 .096 .010 .058 .13 1.9"],
  ["mem-bip-rom-64k", "Bipolar ROM or PROM, 16K to 64K bits (28 pin)", "microcircuit", "memory-bipolar-rom", "A-3", ".017 .043 .071 .063 .091 .095 .11 .18 .21 .14 .017 .081 .18 2.3"],
  ["mem-bip-rom-256k", "Bipolar ROM or PROM, 64K to 256K bits (28 pin)", "microcircuit", "memory-bipolar-rom", "A-3", ".028 .065 .10 .085 .12 .15 .16 .30 .33 .19 .028 .11 .23 2.3"],
  ["mem-bip-rom-1m", "Bipolar ROM or PROM, 256K to 1M bits (40 pin)", "microcircuit", "memory-bipolar-rom", "A-3", ".053 .12 .18 .15 .21 .27 .29 .56 .61 .33 .053 .19 .39 3.4"],
  ["mem-bip-sram-16k", "Bipolar SRAM, up to 16K bits (24 pin)", "microcircuit", "memory-bipolar-sram", "A-3", ".0075 .023 .043 .041 .060 .050 .058 .077 .10 .084 .0075 .052 .12 1.9"],
  ["mem-bip-sram-64k", "Bipolar SRAM, 16K to 64K bits (28 pin)", "microcircuit", "memory-bipolar-sram", "A-3", ".012 .033 .058 .054 .079 .072 .083 .12 .15 .11 .012 .069 .15 2.3"],
  ["mem-bip-sram-256k", "Bipolar SRAM, 64K to 256K bits (28 pin)", "microcircuit", "memory-bipolar-sram", "A-3", ".018 .045 .074 .065 .095 .10 .11 .19 .22 .14 .018 .084 .18 2.3"],
  ["mem-bip-sram-1m", "Bipolar SRAM, 256K to 1M bits (40 pin)", "microcircuit", "memory-bipolar-sram", "A-3", ".033 .079 .13 .11 .16 .18 .20 .35 .39 .24 .033 .14 .30 3.4"],
  ["ic-gaas-mmic-100", "GaAs MMIC, 1 to 100 elements (8 pin)", "microcircuit", "", "A-3", ".0013 .0052 .010 .010 .016 .011 .013 .015 .022 .021 .0013 .013 .031 .57"],
  ["ic-gaas-mmic-1000", "GaAs MMIC, 101 to 1,000 elements (16 pin)", "microcircuit", "", "A-3", ".0028 .011 .022 .022 .034 .023 .028 .030 .047 .045 .0028 .028 .068 1.2"],
  ["ic-gaas-digital-1000", "GaAs digital, 1 to 1,000 elements (36 pin)", "microcircuit", "", "A-3", ".0066 .026 .052 .052 .078 .054 .067 .078 .12 .11 .0066 .065 .16 2.9"],
  ["ic-gaas-digital-10000", "GaAs digital, 1,001 to 10,000 elements (64 pin)", "microcircuit", "", "A-3", ".013 .050 .10 .10 .15 .10 .13 .15 .23 .20 .013 .13 .30 5.5"],
  // Appendix A, page A-5
  ["diode-general", "Diode, general purpose analog", "discrete", "diode-general-analog", "A-5", ".0036 .028 .049 .043 .10 .092 .21 .20 .44 .17 .0018 .076 .23 1.5"],
  ["diode-switching", "Diode, switching (small signal)", "discrete", "diode-switching", "A-5", ".00094 .0075 .013 .011 .027 .024 .054 .054 .12 .045 .00047 .020 .060 .40"],
  ["diode-fast-recovery", "Diode, fast recovery power rectifier", "discrete", "diode-fast-recovery", "A-5", ".023 .19 .32 .28 .68 .61 1.4 1.3 2.9 1.1 .012 .50 1.5 10"],
  ["diode-rectifier", "Diode, power rectifier or Schottky power", "discrete", "diode-power-schottky", "A-5", ".0028 .022 .039 .034 .082 .073 .16 .16 .35 .13 .0014 .060 .18 1.2"],
  ["diode-tvs", "Diode, transient suppressor or varistor", "discrete", "diode-tvs-varistor", "A-5", ".0029 .023 .040 .035 .084 .075 .17 .17 .36 .14 .0015 .062 .18 1.2"],
  ["diode-zener", "Diode, voltage reference or regulator (Zener)", "discrete", "diode-zener", "A-5", ".0033 .024 .039 .035 .082 .066 .15 .13 .27 .12 .0016 .060 .16 1.3"],
  ["diode-current-reg", "Diode, current regulator", "discrete", "diode-current-regulator", "A-5", ".0056 .040 .066 .060 .14 .11 .25 .22 .46 .21 .0028 .10 .28 2.1"],
  ["diode-impatt", "Diode, Si IMPATT", "hfdiode", "", "A-5", ".86 2.8 8.9 5.6 20 11 14 36 62 44 .43 16 67 350"],
  ["diode-gunn", "Diode, Gunn or bulk effect", "hfdiode", "", "A-5", ".31 .76 2.1 1.5 4.6 2.0 2.5 4.5 7.6 7.9 .16 3.7 12 94"],
  ["diode-tunnel", "Diode, tunnel or back", "hfdiode", "", "A-5", ".004 .0096 .027 .019 .058 .025 .032 .057 .097 .10 .002 .048 .15 1.2"],
  ["diode-pin", "Diode, PIN", "hfdiode", "", "A-5", ".028 .068 .19 .14 .41 .18 .22 .40 .69 .71 .014 .34 1.1 8.5"],
  ["diode-schottky-rf", "Diode, Schottky barrier or point contact (RF)", "schottky", "", "A-5", ".047 .11 .31 .23 .68 .30 .37 .67 1.1 1.2 .023 .56 1.8 14"],
  ["diode-varactor", "Diode, varactor", "hfdiode", "", "A-5", ".012 .026 .072 .052 .16 .069 .086 .15 .26 .28 .0054 .13 .41 3.3"],
  ["thyristor", "Thyristor or SCR", "discrete", "thyristor", "A-5", ".0025 .020 .034 .030 .072 .064 .14 .14 .31 .12 .0012 .053 .16 1.1"],
  ["bjt", "Transistor, NPN or PNP (below 200 MHz)", "discrete", "transistor-bipolar", "A-5", ".00015 .0011 .0017 .0017 .0037 .0030 .0067 .0060 .013 .0056 .000073 .0027 .0074 .056"],
  ["bjt-power", "Transistor, power NPN or PNP (below 200 MHz)", "discrete", "transistor-bipolar", "A-5", ".0057 .042 .069 .063 .15 .12 .26 .23 .50 .22 .0029 .11 .29 2.2"],
  ["fet", "Transistor, silicon FET (up to 400 MHz)", "discrete", "transistor-mosfet", "A-5", ".014 .099 .16 .15 .34 .28 .62 .53 1.1 .51 .0069 .25 .68 5.3"],
  ["fet-hf", "Transistor, silicon FET (above 400 MHz)", "rftransistor", "", "A-5", ".099 .24 .64 .47 1.4 .61 .76 1.3 2.3 2.4 .049 1.2 3.6 30"],
  ["fet-gaas-low", "Transistor, GaAs FET (below 100 mW)", "rftransistor", "", "A-5", ".17 .51 1.5 1.0 3.4 1.8 2.3 5.4 9.2 7.2 .083 2.8 11 63"],
  ["fet-gaas", "Transistor, GaAs FET (100 mW and up)", "rftransistor", "", "A-5", ".42 1.3 3.9 2.5 8.5 4.5 5.6 13 23 18 .21 6.9 27 160"],
  ["ujt", "Transistor, unijunction", "discrete", "", "A-5", ".016 .12 .20 .18 .42 .36 .80 .74 1.6 .66 .0079 .31 .88 6.4"],
  ["rf-low-noise", "Transistor, RF low noise (above 200 MHz, below 1 W)", "rftransistor", "", "A-5", ".094 .23 .63 .46 1.4 .60 .75 1.3 2.3 2.4 .047 1.1 3.6 28"],
  ["rf-power", "Transistor, RF power (1 W and up)", "rftransistor", "", "A-5", ".045 .091 .23 .18 .50 .18 .23 .32 .55 .73 .023 .41 1.1 11"],
  // Appendix A, page A-6
  ["opto-detector", "Photodetector", "discrete", "opto-phototransistor", "A-6", ".011 .029 .13 .074 .20 .084 .13 .17 .23 .36 .0057 .15 .51 6.6"],
  ["opto-isolator", "Opto-isolator", "discrete", "opto-isolator-phototransistor", "A-6", ".027 .070 .31 .17 .47 .20 .30 .42 .56 .85 .013 .35 1.2 16"],
  ["opto-led", "LED (emitter)", "discrete", "opto-led", "A-6", ".00047 .0012 .0056 .0031 .0084 .0035 .0053 .0074 .0098 .015 .00024 .0063 .021 .28"],
  ["opto-display", "Alphanumeric display", "discrete", "opto-display-segment", "A-6", ".0062 .016 .073 .040 .11 .046 .069 .096 .13 .20 .0031 .082 .28 3.6"],
  ["laser-gaas", "Laser diode, GaAs/AlGaAs", "laser", "opto-laser-gaas", "A-6", "5.1 16 78 39 120 58 86 86 110 240 2.6 87 350 3600"],
  ["laser-ingaas", "Laser diode, InGaAs/InGaAsP", "laser", "opto-laser-ingaas", "A-6", "9.0 28 135 69 200 100 150 150 200 400 4.5 150 600 6200"],
  // Appendix A, page A-7
  ["res-rcr", "Resistor, composition (RCR, MIL-R-39008)", "resistor", "resistor-RCR", "A-7", ".0022 .011 .051 .034 .13 .071 .091 .17 .23 .25 .0011 .12 .34 4.9"],
  ["res-rc", "Resistor, composition (RC)", "resistor", "resistor-RC", "A-7", ".0022 .011 .051 .034 .13 .071 .091 .17 .23 .25 .0011 .12 .34 4.9"],
  ["res-rlr", "Resistor, film, insulated (RLR)", "resistor", "resistor-RLR", "A-7", ".0037 .016 .07 .05 .18 .08 .11 .16 .22 .29 .0018 .16 .40 7.0"],
  ["res-rl", "Resistor, film, insulated (RL)", "resistor", "resistor-RL", "A-7", ".0037 .016 .07 .05 .18 .08 .11 .16 .22 .29 .0018 .16 .40 7.0"],
  ["res-rnr", "Resistor, film (RNR)", "resistor", "resistor-RNR", "A-7", ".0037 .016 .07 .05 .18 .08 .11 .16 .22 .29 .0018 .16 .40 7.0"],
  ["res-rm", "Resistor, film, chip (RM)", "resistor", "resistor-RM", "A-7", ".0037 .016 .07 .05 .18 .08 .11 .16 .22 .29 .0018 .16 .40 7.0"],
  ["res-rn", "Resistor, film (RN)", "resistor", "resistor-RN", "A-7", ".0037 .016 .07 .05 .18 .08 .11 .16 .22 .29 .0018 .16 .40 7.0"],
  ["res-rd", "Resistor, film, power (RD)", "resistor", "resistor-RD", "A-7", ".010 .041 .16 .12 .43 .18 .24 .32 .44 .65 .0051 .38 .89 18"],
  ["res-rz", "Resistor, film, network (RZ)", "resistor", "resistor-RZ", "A-7", ".0016 .0084 .038 .025 .10 .053 .068 .12 .17 .19 .00082 .088 .26 3.6"],
  ["res-rbr", "Resistor, wirewound, accurate (RBR)", "resistor", "resistor-RBR", "A-7", ".0024 .010 .044 .031 .11 .054 .069 .11 .15 .19 .0012 .10 .26 4.5"],
  ["res-rb", "Resistor, wirewound, accurate (RB)", "resistor", "resistor-RB", "A-7", ".0024 .010 .044 .031 .11 .054 .069 .11 .15 .19 .0012 .10 .26 4.5"],
  ["res-rwr", "Resistor, wirewound, power (RWR)", "resistor", "resistor-RWR", "A-7", ".0085 .038 .16 .11 .41 .19 .25 .38 .52 .68 .0043 .36 .94 16"],
  ["res-rw", "Resistor, wirewound, power (RW)", "resistor", "resistor-RW", "A-7", ".0085 .038 .16 .11 .41 .19 .25 .38 .52 .68 .0043 .36 .94 16"],
  ["res-rer", "Resistor, wirewound, power, chassis mounted (RER)", "resistor", "resistor-RER", "A-7", ".016 .070 .29 .21 .77 .36 .46 .71 .98 1.3 .0080 .68 1.8 30"],
  ["res-re", "Resistor, wirewound, power, chassis mounted (RE)", "resistor", "resistor-RE", "A-7", ".016 .070 .29 .21 .77 .36 .46 .71 .98 1.3 .0080 .68 1.8 30"],
  ["res-rth", "Resistor, thermistor (RTH)", "resistor", "resistor-RTH", "A-7", ".0014 .0058 .023 .017 .061 .026 .033 .045 .062 .091 .0007 .054 .13 2.5"],
  ["res-rtr", "Resistor, variable, wirewound (RTR)", "resistor", "resistor-RTR", "A-7", ".0024 .010 .044 .031 .12 .054 .069 .11 .15 .19 .0012 .10 .26 4.5"],
  ["res-rt", "Resistor, variable, wirewound (RT)", "resistor", "resistor-RT", "A-7", ".0024 .010 .044 .031 .12 .054 .069 .11 .15 .19 .0012 .10 .26 4.5"],
  ["res-rr", "Resistor, variable, wirewound, precision (RR)", "resistor", "resistor-RR", "A-7", ".0024 .010 .044 .031 .12 .054 .069 .11 .15 .19 .0012 .10 .26 4.5"],
  ["res-ra", "Resistor, variable, wirewound, semiprecision (RA)", "resistor", "resistor-RA", "A-7", ".0026 .013 .059 .037 .15 .083 .11 .19 * * .0013 * * *"],
  ["res-rk", "Resistor, variable, wirewound, semiprecision (RK)", "resistor", "resistor-RK", "A-7", ".0026 .013 .059 .037 .15 .083 .11 .19 * * .0013 * * *"],
  ["res-rp", "Resistor, variable, wirewound, power (RP)", "resistor", "resistor-RP", "A-7", ".0024 .010 .044 .031 .12 .054 .069 .11 .15 .19 .0012 .10 .26 4.5"],
  ["res-rjr", "Resistor, variable, nonwirewound (RJR)", "resistor", "resistor-RJR", "A-7", ".0037 .016 .068 .048 .18 .083 .11 .16 .22 .29 .0018 .16 .40 7.0"],
  ["res-rj", "Resistor, variable, nonwirewound (RJ)", "resistor", "resistor-RJ", "A-7", ".0037 .016 .068 .048 .18 .083 .11 .16 .22 .29 .0018 .16 .40 7.0"],
  ["res-rv", "Resistor, variable, composition (RV)", "resistor", "resistor-RV", "A-7", ".0037 .016 .068 .048 .18 .083 .11 .16 .22 .29 .0018 .16 .40 7.0"],
  ["res-rq", "Resistor, variable, nonwirewound, precision (RQ)", "resistor", "resistor-RQ", "A-7", ".040 .020 .091 .061 .24 .13 .16 .30 .42 .45 .0020 .21 .62 8.7"],
  ["res-rvc", "Resistor, variable, film (RVC)", "resistor", "resistor-RVC", "A-7", ".040 .020 .091 .061 .24 .13 .16 .30 .42 .45 .0020 .21 .62 8.7"],
  // Appendix A, page A-8
  ["cap-cp", "Capacitor, paper, bypass (CP)", "capacitor", "capacitor-CP", "A-8", ".00051 .0061 .013 .0043 .010 .0095 .012 .025 .030 .032 .00025 .013 .039 .35"],
  ["cap-ca", "Capacitor, paper, bypass (CA)", "capacitor", "capacitor-CA", "A-8", ".00051 .0061 .013 .0043 .010 .0095 .012 .025 .030 .032 .00025 .013 .039 .35"],
  ["cap-cz", "Capacitor, paper or plastic, feed-through (CZ)", "capacitor", "capacitor-CZ", "A-8", ".00051 .0061 .013 .0043 .010 .0095 .012 .025 .030 .032 .00025 .013 .039 .35"],
  ["cap-cq", "Capacitor, paper or plastic film (CQ)", "capacitor", "capacitor-CQ", "A-8", ".00070 .0084 .018 .0059 .014 .013 .016 .034 .041 .043 .00035 .018 .054 .48"],
  ["cap-ch", "Capacitor, metallized plastic (CH)", "capacitor", "capacitor-CH", "A-8", ".00051 .0061 .013 .0043 .010 .0095 .012 .025 .030 .032 .00025 .013 .039 .35"],
  ["cap-chr", "Capacitor, metallized paper or plastic (CHR)", "capacitor", "capacitor-CHR", "A-8", ".00070 .0084 .018 .0059 .014 .013 .016 .034 .041 .043 .00035 .018 .054 .48"],
  ["cap-cfr", "Capacitor, metallized paper or plastic (CFR)", "capacitor", "capacitor-CFR", "A-8", ".00070 .0084 .018 .0059 .014 .013 .016 .034 .041 .043 .00035 .018 .054 .48"],
  ["cap-crh", "Capacitor, metallized plastic (CRH)", "capacitor", "capacitor-CRH", "A-8", ".00070 .0084 .018 .0059 .014 .013 .016 .034 .041 .043 .00035 .018 .054 .48"],
  ["cap-cm", "Capacitor, mica, dipped (CM)", "capacitor", "capacitor-CM", "A-8", ".00057 .0088 .022 .0062 .016 .019 .024 .069 .082 .064 .00029 .022 .080 .50"],
  ["cap-cmr", "Capacitor, mica, dipped or molded (CMR)", "capacitor", "capacitor-CMR", "A-8", ".00057 .0088 .022 .0062 .016 .019 .024 .069 .082 .064 .00029 .022 .080 .50"],
  ["cap-cb", "Capacitor, mica, button (CB)", "capacitor", "capacitor-CB", "A-8", ".00057 .0088 .022 .0062 .016 .019 .024 .069 .082 .064 .00029 .022 .080 .50"],
  ["cap-cyr", "Capacitor, glass (CYR)", "capacitor", "capacitor-CYR", "A-8", ".0010 .016 .039 .011 .029 .034 .043 .12 .15 .11 .00051 .039 .14 .90"],
  ["cap-cy", "Capacitor, glass (CY)", "capacitor", "capacitor-CY", "A-8", ".0010 .016 .039 .011 .029 .034 .043 .12 .15 .11 .00051 .039 .14 .90"],
  ["cap-ck", "Capacitor, ceramic, general purpose (CK)", "capacitor", "capacitor-CK", "A-8", ".0017 .026 .064 .018 .048 .057 .071 .20 .24 .19 .00086 .064 .24 1.5"],
  ["cap-ckr", "Capacitor, ceramic, general purpose (CKR)", "capacitor", "capacitor-CKR", "A-8", ".0017 .026 .064 .018 .048 .057 .071 .20 .24 .19 .00086 .064 .24 1.5"],
  ["cap-cc", "Capacitor, ceramic, temperature compensating (CC)", "capacitor", "capacitor-CC", "A-8", ".0017 .026 .064 .018 .048 .057 .071 .20 .24 .19 .00086 .064 .24 1.5"],
  ["cap-cdr", "Capacitor, ceramic chip (CDR)", "capacitor", "capacitor-CDR", "A-8", ".0035 .053 .13 .037 .098 .12 .14 .41 .49 .38 .0017 .13 .48 3.0"],
  ["cap-csr", "Capacitor, tantalum, solid (CSR)", "capacitor", "capacitor-CSR", "A-8", ".0014 .017 .037 .012 .027 .026 .032 .068 .082 .087 .00070 .037 .11 .96"],
  ["cap-cwr", "Capacitor, tantalum chip (CWR)", "capacitor", "capacitor-CWR", "A-8", ".00014 .0016 .0036 .0011 .0027 .0025 .0031 .0066 .0079 .0084 .000068 .0036 .010 .093"],
  ["cap-clr", "Capacitor, tantalum, non-solid (CLR)", "capacitor", "capacitor-CLR", "A-8", ".0022 .026 .057 .018 .042 .040 .050 .11 .13 .13 .0011 .057 .17 1.5"],
  ["cap-cl", "Capacitor, tantalum, non-solid (CL)", "capacitor", "capacitor-CL", "A-8", ".0022 .026 .057 .018 .042 .040 .050 .11 .13 .13 .0011 .057 .17 1.5"],
  ["cap-crl", "Capacitor, tantalum, non-solid (CRL)", "capacitor", "capacitor-CRL", "A-8", ".0022 .026 .057 .018 .042 .040 .050 .11 .13 .13 .0011 .057 .17 1.5"],
  ["cap-cu", "Capacitor, aluminum oxide electrolytic (CU)", "capacitor", "capacitor-CU", "A-8", ".0013 .019 .047 .014 .036 .042 .052 .15 .18 .14 .00063 .047 .17 1.1"],
  ["cap-ce", "Capacitor, aluminum dry electrolytic (CE)", "capacitor", "capacitor-CE", "A-8", ".0013 .019 .047 .014 .036 .042 .052 .15 .18 .14 .00063 .047 .17 1.1"],
  ["cap-cv", "Capacitor, variable, ceramic (CV)", "capacitor", "capacitor-CV", "A-8", ".0055 .066 .14 .046 .11 .10 .13 .27 .32 .34 .0027 .14 .42 3.8"],
  ["cap-pc", "Capacitor, variable, piston (PC)", "capacitor", "capacitor-PC", "A-8", ".0047 .073 .18 .051 .13 .16 .20 .57 .68 .53 .0024 .18 .66 4.1"],
  ["cap-ct", "Capacitor, variable, air trimmer (CT)", "capacitor", "capacitor-CT", "A-8", ".0000057 .000087 .00021 .000061 .00016 .00019 .00024 .00068 .00081 .00063 .0000028 .00021 .00079 .0050"],
  ["cap-cg", "Capacitor, variable, vacuum (CG)", "capacitor", "capacitor-CG", "A-8", ".0042 .050 .11 .035 .082 .077 .097 .20 .24 .26 .0021 .11 .32 2.9"],
  // Appendix A, page A-9
  ["xfmr-switching", "Transformer, switching", "inductive", "transformer-pulse-low", "A-9", ".00061 .0042 .0090 .0035 .012 .0051 .0067 .0070 .0090 .020 .00031 .0097 .029 .43"],
  ["xfmr-flyback", "Transformer, flyback", "inductive", "transformer-flyback", "A-9", ".0058 .040 .085 .033 .11 .048 .064 .066 .085 .19 .0029 .092 .27 4.0"],
  ["xfmr-audio", "Transformer, audio", "inductive", "transformer-audio", "A-9", ".015 .10 .22 .086 .29 .12 .17 .17 .22 .50 .0075 .24 .70 10"],
  ["xfmr-power", "Transformer, power", "inductive", "transformer-power", "A-9", ".053 .36 .77 .30 1.0 .44 .58 .60 .77 1.7 .026 .83 2.5 37"],
  ["xfmr-rf", "Transformer, RF", "inductive", "transformer-rf", "A-9", ".14 .96 2.0 .80 2.7 1.2 1.5 1.6 2.1 4.6 .070 2.2 6.5 97"],
  ["coil-fixed", "Inductor or choke, fixed", "inductive", "coil-fixed", "A-9", ".000032 .00022 .00047 .00018 .00063 .00027 .00036 .00037 .00047 .0011 .00002 .00051 .0015 .022"],
  ["coil-variable", "Inductor, variable", "inductive", "coil-variable", "A-9", ".00005 .00037 .00079 .00031 .0010 .00044 .00059 .00061 .00079 .0018 .00003 .00085 .0025 .037"],
  ["motor", "Motor, general", "none", "", "A-9", "6.9 6.8 8.3 6.8 8.3 13 13 30 30 13 6.9 * * *"],
  ["motor-sensor", "Motor, sensor", "none", "", "A-9", "27 27 33 27 33 52 52 120 120 52 27 33 52 27"],
  ["motor-servo", "Motor, servo", "none", "", "A-9", "5.4 5.4 6.5 5.4 6.5 10 10 23 23 10 5.4 6.5 10 5.4"],
  ["motor-stepper", "Motor, stepper", "none", "", "A-9", "1.2 1.2 1.4 1.2 1.4 2.3 2.3 5.3 5.3 2.3 1.2 1.4 2.3 1.2"],
  ["synchro", "Synchro", "none", "", "A-9", ".031 .071 .47 .25 .70 .19 .28 1.1 1.8 1.2 .016 .54 1.7 24"],
  ["resolver", "Resolver", "none", "", "A-9", ".047 .11 .70 .37 1.0 .28 .43 1.7 2.6 1.8 .023 .81 2.6 *"],
  ["etm-ac", "Elapsed time meter, AC", "none", "", "A-9", "10 20 120 70 180 50 80 160 250 260 5.0 140 380 *"],
  ["etm-inverter", "Elapsed time meter, inverter driven", "none", "", "A-9", "15 30 180 105 270 75 120 240 375 390 7.5 210 570 *"],
  ["etm-dc", "Elapsed time meter, commutator DC", "none", "", "A-9", "40 80 480 280 720 200 320 640 1000 1040 20 560 1520 *"],
  ["relay-general", "Relay, general purpose", "relay", "relay-mechanical-125C", "A-9", ".049 .12 1.0 .50 1.9 .60 .77 1.3 1.4 3.9 .025 1.7 5.7 *"],
  ["relay-sensitive", "Relay, sensitive", "relay", "relay-mechanical-125C", "A-9", ".099 .25 2.1 .99 3.7 1.2 1.5 2.5 2.8 7.9 .049 3.5 11 *"],
  ["relay-reed", "Relay, dry reed", "relay", "relay-mechanical-125C", "A-9", ".059 .15 1.2 .60 2.2 .72 .93 1.5 1.7 4.7 .030 2.1 6.8 *"],
  ["relay-thermal", "Relay, thermal bimetal", "relay", "relay-mechanical-125C", "A-9", ".099 .25 2.1 .99 3.7 1.2 1.5 2.5 2.8 7.9 .049 3.5 11 *"],
  ["relay-latching", "Relay, magnetic latching", "relay", "relay-mechanical-125C", "A-9", ".049 .12 1.0 .50 1.9 .60 .77 1.3 1.4 3.9 .025 1.7 5.7 *"],
  ["relay-contactor", "Contactor, high current", "relay", "relay-mechanical-125C", "A-9", ".049 .12 1.0 .50 1.9 .60 .77 1.3 1.4 3.9 .025 1.7 5.7 *"],
  ["relay-solid-state", "Relay, solid state", "ssrelay", "relay-solid-state", "A-9", ".029 .087 .35 .17 .49 .35 .55 .61 .93 .67 .012 .35 .96 17"],
  ["switch-dip", "Switch, DIP", "switch", "switch-dip", "A-9", ".00012 .00036 .0022 .00096 .0035 .0012 .0022 .0016 .0028 .0055 .00006 .0030 .0080 .14"],
  ["switch-limit", "Switch, limit", "switch", "switch-limit", "A-9", "4.3 13 77 34 120 43 77 56 95 200 2.2 110 290 5200"],
  ["switch-microwave", "Switch, microwave", "switch", "switch-microwave", "A-9", "1.7 5.1 31 14 49 17 31 22 37 78 .85 43 110 2000"],
  ["switch-pushbutton", "Switch, pushbutton", "switch", "switch-pushbutton", "A-9", ".10 .30 1.8 .80 2.9 1.0 1.8 1.3 2.2 4.6 .050 2.5 6.7 120"],
  ["switch-reed", "Switch, reed", "switch", "switch-reed", "A-9", ".0010 .0030 .018 .0080 .029 .0100 .018 .013 .022 .046 .00050 .025 .067 1.2"],
  ["switch-rocker", "Switch, rocker", "switch", "switch-rocker", "A-9", ".023 .069 .41 .18 .67 .23 .41 .30 .51 1.1 .012 .57 1.5 28"],
  ["switch-rotary", "Switch, rotary", "switch", "switch-rotary", "A-9", ".11 .33 2.0 .88 3.2 1.1 2.0 1.4 2.4 5.1 .055 2.8 7.4 130"],
  ["switch-sensitive", "Switch, sensitive", "switch", "switch-sensitive", "A-9", ".49 1.5 8.8 3.9 14 4.9 8.8 6.4 11 23 .25 12 33 590"],
  ["switch-thermal", "Switch, thermal", "switch", "switch-thermal", "A-9", ".031 .093 .56 .25 .90 .31 .56 .40 .68 1.4 .015 .77 2.1 37"],
  ["switch-thumbwheel", "Switch, thumbwheel", "switch", "switch-thumbwheel", "A-9", ".18 .54 3.2 1.4 5.2 1.8 3.2 2.3 4.0 8.3 .090 4.5 12 220"],
  ["switch-toggle", "Switch, toggle", "switch", "switch-toggle", "A-9", ".10 .30 1.8 .80 2.9 1.0 1.8 1.3 2.2 4.6 .050 2.5 6.7 120"],
  ["breaker", "Circuit breaker", "breaker", "switch-circuit-breaker", "A-9", ".68 1.4 10 5.4 18 4.8 6.1 7.5 8.2 31 .34 17 45 *"],
  ["conn-circular", "Connector, circular", "connector", "connector-circular", "A-9", ".0011 .0013 .011 .0065 .018 .0049 .0082 .016 .025 .031 .00055 .014 .044 .64"],
  ["conn-card-edge", "Connector, PCB card edge", "connector", "connector-card-edge", "A-9", ".044 .052 .45 .26 .73 .20 .33 .65 .98 1.3 .022 .56 1.8 25"],
  ["conn-hex", "Connector, hexagonal", "connector", "connector-hexagonal", "A-9", ".16 .19 1.7 .97 2.7 .74 1.2 2.5 3.7 4.7 .082 2.1 6.7 95"],
  ["conn-rack", "Connector, rack and panel", "connector", "connector-rack-panel", "A-9", ".023 .027 .24 .14 .38 .10 .17 .34 .52 .66 .011 .30 .93 13"],
  ["conn-rect", "Connector, rectangular", "connector", "connector-rectangular", "A-9", ".050 .060 .52 .30 .84 .23 .38 .75 1.1 1.4 .025 .65 2.0 29"],
  ["conn-rf", "Connector, RF coaxial", "connector", "connector-rf-coaxial", "A-9", ".00045 .00053 .0046 .0027 .0075 .0020 .0034 .0067 .0100 .013 .00022 .0058 .018 .26"],
  ["conn-telephone", "Connector, telephone", "connector", "connector-telephone", "A-9", ".0082 .0097 .085 .049 .14 .037 .062 .12 .18 .23 .0041 .11 .33 4.8"],
  ["socket-ic", "IC socket (DIP, SIP, PGA)", "socket", "socket-ic", "A-9", ".0035 .011 .049 .021 .063 .028 .042 .039 .046 .088 .0018 .049 .13 2.3"],
  // Appendix A, page A-10
  ["board-pth", "Circuit board, plated through hole", "pth", "board-pth", "A-10", ".022 .045 .16 .11 .29 .11 .18 .36 .62 .42 .011 .22 .60 11"],
  ["joint-hand-solder", "Connection, hand solder", "none", "joint-hand-solder", "A-10", ".0013 .0026 .0091 .0052 .014 .0052 .0078 .0078 .0100 .021 .00065 .012 .031 .55"],
  ["joint-hand-solder-wrapped", "Connection, hand solder with wrapping", "none", "joint-hand-solder-wrapped", "A-10", "7.0e-05 .00014 .00049 .00028 .00077 .00028 .00042 .00042 .00056 .0011 3.5e-05 .00063 .0017 .029"],
  ["joint-crimp", "Connection, crimp", "none", "joint-crimp", "A-10", ".00026 .00052 .0018 .0010 .0029 .0010 .0016 .0016 .0021 .0042 .00013 .0023 .0062 .11"],
  ["joint-weld", "Connection, weld", "none", "joint-weld", "A-10", "1.5e-05 3.0e-05 1.0e-04 6.0e-05 .00017 6.0e-05 9.0e-05 9.0e-05 .00012 .00024 7.5e-06 .00013 .00036 .0063"],
  ["joint-solderless-wrap", "Connection, solderless wrap", "none", "joint-solderless-wrap", "A-10", "6.8e-06 1.4e-05 4.8e-05 2.7e-05 7.5e-05 2.7e-05 4.1e-05 4.1e-05 5.4e-05 .00011 3.4e-06 6.1e-05 .00016 .0029"],
  ["joint-clip", "Connection, clip termination", "none", "joint-clip", "A-10", ".00012 .00024 .00084 .00048 .0013 .00048 .00072 .00072 .00096 .0019 6.0e-05 .0011 .0029 .050"],
  ["joint-reflow", "Connection, reflow solder", "none", "joint-reflow", "A-10", "6.9e-05 .00014 .00048 .00028 .00076 .00028 .00041 .00041 .00055 .0011 3.5e-05 .00062 .0017 .029"],
  ["joint-spring", "Connection, spring contact", "none", "joint-spring", "A-10", ".17 .34 1.2 .68 1.9 .68 1.0 1.0 1.4 2.7 .085 1.5 4.1 71"],
  ["joint-terminal-block", "Connection, terminal block", "none", "joint-terminal-block", "A-10", ".062 .12 .43 .25 .68 .25 .37 .37 .50 .99 .031 .56 1.5 26"],
  ["meter-dc", "Panel meter, DC", "meter", "", "A-10", ".09 .36 2.3 1.1 3.2 2.5 3.8 5.2 6.6 5.4 .099 5.4 * *"],
  ["meter-ac", "Panel meter, AC", "meter", "", "A-10", ".15 .61 3.8 1.8 5.4 4.3 6.4 8.9 11 9.2 .17 9.2 * *"],
  ["crystal", "Quartz crystal", "crystal", "misc-crystal", "A-10", ".032 .096 .32 .19 .51 .38 .54 .70 .90 .74 .016 .42 1.0 16"],
  ["lamp-ac", "Lamp, incandescent, AC", "none", "misc-lamp", "A-10", "3.9 7.8 12 12 16 16 16 19 23 19 2.7 16 23 100"],
  ["lamp-dc", "Lamp, incandescent, DC", "none", "misc-lamp", "A-10", "13 26 38 38 51 51 51 64 77 64 9.0 51 77 350"],
  ["filter-ceramic", "Filter, ceramic or ferrite", "filter", "misc-filter-ceramic-ferrite", "A-10", ".022 .044 .13 .088 .20 .15 .20 .24 .29 .24 .018 .15 .33 2.6"],
  ["filter-lc", "Filter, discrete LC", "filter", "misc-filter-lc", "A-10", ".12 .24 .72 .48 1.1 .84 1.1 1.3 1.6 1.3 .096 .84 1.8 14"],
  ["filter-lc-crystal", "Filter, discrete LC and crystal", "filter", "misc-filter-lc-crystal", "A-10", ".27 .54 1.6 1.1 2.4 1.9 2.4 3.0 3.5 3.0 .22 1.9 4.1 32"],
  ["fuse", "Fuse", "none", "misc-fuse", "A-10", ".010 .020 .080 .050 .11 .090 .12 .15 .18 .16 .009 .10 .21 2.3"],
];

/**
 * Quality levels and factors by group (pages A-4, A-6, A-7, A-8, A-11), in the
 * handbook's order. The default is the level for commercial or unknown parts.
 */
const QUALITY: Record<string, { levels: [string, number][]; page: string }> = {
  microcircuit: { page: "A-4", levels: [["Class S", 0.25], ["Class B", 1], ["Class B-1", 2], ["Commercial or unknown", 10]] },
  discrete: { page: "A-6", levels: [["JANTXV", 0.7], ["JANTX", 1], ["JAN", 2.4], ["Lower", 5.5], ["Plastic", 8]] },
  hfdiode: { page: "A-6", levels: [["JANTXV", 0.5], ["JANTX", 1], ["JAN", 5], ["Lower", 25], ["Plastic", 50]] },
  schottky: { page: "A-6", levels: [["JANTXV", 0.5], ["JANTX", 1], ["JAN", 1.8], ["Lower", 2.5]] },
  rftransistor: { page: "A-6", levels: [["JANTXV", 0.5], ["JANTX", 1], ["JAN", 2], ["Lower", 5]] },
  laser: { page: "A-6", levels: [["Hermetic package", 1], ["Nonhermetic with facet coating", 1], ["Nonhermetic without facet coating", 3.3]] },
  resistor: { page: "A-7", levels: [["S", 0.03], ["R", 0.1], ["P", 0.3], ["M", 1], ["MIL-SPEC", 3], ["Commercial or unknown", 10]] },
  capacitor: { page: "A-8", levels: [["D", 0.001], ["C", 0.01], ["S, B", 0.03], ["R", 0.1], ["P", 0.3], ["M", 1], ["L", 1.5], ["MIL-SPEC", 3], ["Commercial or unknown", 10]] },
  inductive: { page: "A-11", levels: [["Established reliability (MIL-C-39010 coils only)", 0.25], ["MIL-SPEC", 1], ["Non-MIL", 3]] },
  relay: { page: "A-11", levels: [["Established reliability", 0.6], ["MIL-SPEC", 1.5], ["Non-MIL", 2.9]] },
  ssrelay: { page: "A-11", levels: [["MIL-SPEC", 1], ["Non-MIL", 1.9]] },
  switch: { page: "A-11", levels: [["MIL-SPEC", 1], ["Non-MIL", 2]] },
  breaker: { page: "A-11", levels: [["MIL-SPEC", 1], ["Non-MIL", 8.4]] },
  connector: { page: "A-11", levels: [["MIL-SPEC", 1], ["Non-MIL", 2]] },
  socket: { page: "A-11", levels: [["MIL-SPEC", 0.3], ["Non-MIL", 1]] },
  pth: { page: "A-11", levels: [["MIL-SPEC", 1], ["Non-MIL", 2]] },
  meter: { page: "A-11", levels: [["MIL-SPEC", 1], ["Non-MIL", 3.4]] },
  crystal: { page: "A-11", levels: [["MIL-SPEC", 1], ["Non-MIL", 2.1]] },
  filter: { page: "A-11", levels: [["MIL-SPEC", 1], ["Non-MIL", 2.9]] },
  none: { page: "A-11", levels: [["No quality factor", 1]] },
};

export interface Mtbf217CountType {
  id: string;
  name: string;
  /** Part stress family to move a line to, or "" when the calculator has none. */
  stress: string;
  page: string;
  qualities: string[];
  defaultQuality: string;
  /** Generic failure rate per environment, FPMH, in MTBF217_ENVIRONMENTS order; null where the handbook gives none. */
  rates: (number | null)[];
}

export const MTBF217_COUNT_TYPES: Mtbf217CountType[] = ROWS.map(([id, name, group, stress, page, rates]) => {
  const q = QUALITY[group]!;
  return {
    id,
    name,
    stress,
    page,
    qualities: q.levels.map(([level]) => level),
    defaultQuality: q.levels[q.levels.length - 1]![0],
    rates: rates.split(" ").map((v) => (v === "*" ? null : Number(v))),
  };
});

const BY_ID = new Map(MTBF217_COUNT_TYPES.map((t, i) => [t.id, { type: t, group: ROWS[i]![2] }]));

export function mtbf217CountType(id: string): Mtbf217CountType | undefined {
  return BY_ID.get(id)?.type;
}

export type Mtbf217CountResult =
  | { ok: true; fpmh: number; lambdaG: number; piQ: number; page: string }
  | { ok: false; error: string };

/** Failure rate of one part by the parts count method, in failures per million hours. */
export function mtbf217Count(id: string, environment: string, quality: string): Mtbf217CountResult {
  const found = BY_ID.get(id);
  if (!found) return { ok: false, error: `Unknown generic part type ${id}` };
  const lambdaG = found.type.rates[MTBF217_ENVIRONMENTS.indexOf(environment)];
  if (lambdaG === undefined) return { ok: false, error: `Unknown environment ${environment}` };
  if (lambdaG === null) return { ok: false, error: `The handbook gives no parts count rate for this part in ${environment}` };
  const piQ = QUALITY[found.group]!.levels.find(([level]) => level === quality)?.[1];
  if (piQ === undefined) return { ok: false, error: `piQ: choose a quality level` };
  return { ok: true, fpmh: lambdaG * piQ, lambdaG, piQ, page: found.type.page };
}
