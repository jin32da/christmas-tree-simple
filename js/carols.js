/* =========================================================================
 *  carols.js — 17단계: 캐롤 앙상블 (음질 업그레이드)
 *   · 악보(음정·박자·화음)는 아래 SCORES 의 DSL 문자열에 그대로 담겨 있습니다.
 *     멜로디: "음이름:박(beat)" 을 마디(|)로 나눠 적음.  예) "G4:.75 A4:.25 G4:.5 E4:1.5"
 *     화음  : 마디마다 코드 심볼. 한 마디에 둘 이상이면 "C:2 G7:1".  예) 2/4 마디 "B7:1 Em:1"
 *   · 소리는 외부 파일 없이 Web Audio API 로만 합성합니다. 17단계에서는 한 곡을 네 겹으로 나눠
 *     실제 실내악처럼 겹칩니다.
 *       1) 주선율  — 첼레스타 + 오르골: 사인 기본음 + 맑은 2·3배 배음(짧은 디케이) + 3ms 해머 어택
 *                        + 강박/약박 다이내믹(1.00 / 0.90 / 0.82)
 *       2) 화음 반주 — 하프 아르페지오: 마디 첫 박에 코드 구성음을 25~35ms 간격으로 흩뿌림
 *       3) 화음 반주 — 스트링 패드: 느린 어택의 2보이스 미세 디튠(±6센트)으로 뒤를 감쌈
 *       4) 저음     — 첼로/콘트라베이스: 코드 근음을 한 옥타브 아래에 로우패스와 함께
 *   · 입체감: StereoPannerNode 로 멜로디(음높이) · 하프(좌우 교대) · 패드(화음 폭) · 베이스(가운데)를
 *     배치하고, 스테레오 임펄스 응답 콘볼루션 리버브 + 좌우로 번갈아 도는 핑퐁 딜레이를 겁니다.
 *   · 마스터 단에는 DynamicsCompressorNode 를 두어 여러 음이 겹쳐도 찢어지거나 클리핑되지 않게 합니다.
 *   · 화음은 보이스 리딩으로 가장 가까운 자리(전위)를 골라 이어 붙여 부드럽게 울립니다.
 * ========================================================================= */
(function (global) {
  'use strict';

  /* ---------------------------------------------------------------- 유틸 */
  var SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var NOTE_RE = /^([A-G])([#b]?)(-?\d)$/;

  function midiOf(name) {
    var m = NOTE_RE.exec(name);
    if (!m) return null;
    var v = SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    return (parseInt(m[3], 10) + 1) * 12 + v;
  }
  function hz(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }
  function pc(midi) { return ((midi % 12) + 12) % 12; }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  /* ------------------------------------------------------------ 악보 데이터 */
  // 퍼블릭 도메인 (작곡자 사망 70년 이상 경과 / 전래 동요)
  var SCORES = [
    {
      id: 'silent-night',
      title: 'Silent Night',
      ko: '고요한 밤 거룩한 밤',
      origin: 'Franz Xaver Gruber, 1818 · 퍼블릭 도메인',
      meter: 3, bpm: 72, key: 'C',
      // C major 3/4. 각 마디 = "Si-lent nii-ght" 계열의 점리듬 + 긴 끝음.
      melody:
        'G4:.75 A4:.25 G4:.5 E4:1.5 | G4:.75 A4:.25 G4:.5 E4:1.5 | ' +
        'D5:1 D5:.5 B4:1.5 | C5:1 C5:.5 G4:1.5 | ' +
        'A4:1 A4:.5 C5:.75 B4:.25 A4:.5 | G4:.75 A4:.25 G4:.5 E4:1.5 | ' +
        'A4:1 A4:.5 C5:.75 B4:.25 A4:.5 | G4:.75 A4:.25 G4:.5 E4:1.5 | ' +
        'D5:1 D5:.5 F5:.75 D5:.25 B4:.5 | C5:1.5 E5:1.5 | ' +
        'C5:.5 G4:.5 E4:.5 G4:.75 F4:.25 D4:.5 | C4:3',
      chords:
        'C | C | G | C | F | C | F | C | G7 | C | C:2 G7:1 | C'
    },
    {
      id: 'jingle-bells',
      title: 'Jingle Bells',
      ko: '징글벨',
      origin: 'James Lord Pierpont, 1857 · 퍼블릭 도메인',
      meter: 4, bpm: 112, key: 'C',
      // 후렴 16마디 (4/4). "Jin-gle all the way" 의 G→C 하행 도약이 그대로 살아 있습니다.
      melody:
        'E4:1 E4:1 E4:2 | E4:1 E4:1 E4:2 | E4:1 G4:1 C4:1.5 D4:.5 | E4:3 R:1 | ' +
        'F4:1 F4:1 F4:1.5 F4:.5 | F4:1 E4:1 E4:1 E4:.5 E4:.5 | E4:1 D4:1 D4:1 E4:1 | D4:2 G4:2 | ' +
        'E4:1 E4:1 E4:2 | E4:1 E4:1 E4:2 | E4:1 G4:1 C4:1.5 D4:.5 | E4:3 R:1 | ' +
        'F4:1 F4:1 F4:1.5 F4:.5 | F4:1 E4:1 E4:1 E4:.5 E4:.5 | G4:1 G4:1 F4:1 D4:1 | C4:3 R:1',
      chords:
        'C | C | C | C | F | C | G7 | G7 | C | C | C | C | F | C | G7 | C'
    },
    {
      id: 'we-wish-you',
      title: 'We Wish You a Merry Christmas',
      ko: '즐거운 성탄 보내세요',
      origin: '영국 서부 전래 캐롤 · 퍼블릭 도메인',
      meter: 3, bpm: 104, key: 'G',
      // 3/4, 3박자 픽업으로 시작. "wish" 가 G → A → B 로 한 음씩 올라갑니다.
      melody:
        'R:2 D4:1 | G4:1 G4:.5 A4:.5 G4:.5 F#4:.5 | E4:2 E4:1 | ' +
        'A4:1 A4:.5 B4:.5 A4:.5 G4:.5 | F#4:2 D4:1 | ' +
        'B4:1 B4:.5 C5:.5 B4:.5 A4:.5 | G4:1.5 E4:.5 D4:.5 D4:.5 | ' +
        'E4:1 A4:1 F#4:1 | G4:3 | ' +
        'R:2 D4:1 | G4:2 G4:1 | G4:1 F#4:1 F#4:1 | G4:1 F#4:1 E4:1 | ' +
        'D4:2 A4:1 | B4:1.5 A4:1.5 | G4:1 D5:1 D5:1 | E4:1 E4:1 A4:1 | F#4:1 G4:2',
      chords:
        'G | G | C | D | D | G | C | D7 | G | ' +
        'G | G | D | D | G | D | G | D7 | G'
    },
    {
      id: 'deck-the-halls',
      title: 'Deck the Halls',
      ko: '홀을 장식하자',
      origin: '웨일스 전래 선율, 16세기 · 퍼블릭 도메인',
      meter: 4, bpm: 120, key: 'G',
      // 4/4. "Fa la la" 8분음표 흐름과 11마디의 C# 경과음까지 그대로.
      melody:
        'D5:1.5 C5:.5 B4:1 A4:1 | G4:1 A4:1 B4:1 G4:1 | ' +
        'A4:.5 B4:.5 C5:.5 A4:.5 B4:1.5 A4:.5 | G4:1 F#4:1 G4:2 | ' +
        'D5:1.5 C5:.5 B4:1 A4:1 | G4:1 A4:1 B4:1 G4:1 | ' +
        'A4:.5 B4:.5 C5:.5 A4:.5 B4:1.5 A4:.5 | G4:1 F#4:1 G4:2 | ' +
        'A4:1.5 B4:.5 C5:1 A4:1 | B4:1.5 C5:.5 D5:1 A4:1 | ' +
        'B4:.5 C#5:.5 D5:1 E5:.5 F#5:.5 G5:1 | F#5:1 E5:1 D5:2 | ' +
        'D5:1.5 C5:.5 B4:1 A4:1 | G4:1 A4:1 B4:1 G4:1 | ' +
        'E5:.5 E5:.5 E5:.5 E5:.5 D5:1.5 C5:.5 | B4:1 A4:1 G4:2',
      chords:
        'G | G | D | G | G | G | D | G | ' +
        'C | G | D | D | G | G | D7 | G'
    },
    {
      id: 'o-christmas-tree',
      title: 'O Christmas Tree',
      ko: '소나무야 (O Tannenbaum)',
      origin: '독일 전래, 16세기 · 퍼블릭 도메인',
      meter: 3, bpm: 92, key: 'G',
      // 3/4, 3박자 픽업. 점리듬 "O" 로 시작하는 4마디 주제 + 4마디 B부.
      melody:
        'R:2 D4:1 | G4:.75 G4:.25 G4:1 A4:1 | B4:.75 B4:.25 B4:1.5 B4:.5 | ' +
        'A4:.75 B4:.25 C5:1 F#4:1 | A4:1 G4:1.5 D4:.5 | ' +
        'G4:.75 G4:.25 G4:1 A4:1 | B4:.75 B4:.25 B4:1.5 B4:.5 | ' +
        'A4:.75 B4:.25 C5:1 F#4:1 | A4:1 G4:1 R:.5 D5:.5 | ' +
        'D5:.75 B4:.25 E5:1.5 D5:.5 | D5:.75 C5:.25 C5:1.5 C5:.5 | ' +
        'C5:.75 A4:.25 D5:1 C5:1 | C5:.75 B4:.25 B4:1.5 D4:.5 | ' +
        'G4:.75 G4:.25 G4:1 A4:1 | B4:.75 B4:.25 B4:1.5 B4:.5 | ' +
        'A4:.75 B4:.25 C5:1 F#4:1 | A4:1 G4:2',
      chords:
        'G | G | G | D7 | G | G | G | D7 | G | ' +
        'G | C | D7 | G | G | G | D7 | G'
    },
    {
      id: 'joy-to-the-world',
      title: 'Joy to the World',
      ko: '기쁘다 구주 오셨네',
      origin: 'Lowell Mason (ANTIOCH), 1839 · 퍼블릭 도메인',
      meter: 4, bpm: 100, key: 'G',
      // 4/4. G5 에서 G4 까지 스케일을 타고 내려오는 첫 구절 + "and heaven and nature sing" 세 번.
      melody:
        'G5:1 F#5:.75 E5:.25 D5:1.5 C5:.5 | B4:1 A4:1 G4:1.5 D5:.5 | ' +
        'E5:1.5 E5:.5 F#5:1.5 F#5:.5 | G5:1.5 G5:.5 G5:.5 F#5:.5 E5:.5 D5:.5 | ' +
        'D5:.75 C5:.25 B4:.5 G4:.5 G5:.5 F#5:.5 E5:.5 D5:.5 | ' +
        'D5:.75 C5:.25 B4:.5 B4:.5 B4:.5 B4:.5 B4:.5 B4:.25 C5:.25 | ' +
        'D5:1.5 C5:.25 B4:.25 A4:.5 A4:.5 A4:.5 A4:.25 B4:.25 | ' +
        'C5:1.5 B4:.25 A4:.25 G4:.5 G5:1 E5:.5 | ' +
        'D5:.75 C5:.25 B4:.5 C5:.5 B4:1 A4:1 | G4:2 R:2',
      chords:
        'G | G | D | G | G | D | D | G | D7 | G'
    },
    {
      /* 17단계 추가 — 첼레스타가 주인공인 곡이라 17단계 합성기(첼레스타·오르골)의 매력이
         가장 잘 드러납니다. 2/4 · E minor · Allegro. 22개 음의 원곡 주제를 두 번(마지막은
         긴 끝음으로 마무리) 놓아 앱의 다른 곡들과 길이를 맞췄습니다. */
      id: 'sugar-plum',
      title: 'Dance of the Sugar Plum Fairy',
      ko: '사탕 요정의 춤',
      origin: 'Pyotr Ilyich Tchaikovsky, 호두까기 인형 Op.71 (1892) · 퍼블릭 도메인',
      meter: 2, bpm: 108, key: 'Em',
      melody:
        'E5:.75 D#5:.25 E5:.5 B4:.5 | C5:.5 A4:.5 B4:.5 G4:.5 | ' +
        'A4:.75 F#4:.25 G4:.5 E4:.5 | F#4:.5 D#4:.5 E4:.5 B4:.5 | ' +
        'E5:.5 G5:.5 F#5:.5 E5:.5 | D#5:1 E5:1 | ' +
        'E5:.75 D#5:.25 E5:.5 B4:.5 | C5:.5 A4:.5 B4:.5 G4:.5 | ' +
        'A4:.75 F#4:.25 G4:.5 E4:.5 | F#4:.5 D#4:.5 E4:.5 B4:.5 | ' +
        'E5:.5 G5:.5 F#5:.5 E5:.5 | D#5:.5 E5:1.5',
      chords:
        'Em | Am | Em | B7 | Em | B7:1 Em:1 | ' +
        'Em | Am | Em | B7 | Em | B7:1 Em:1'
    }
  ];

  /* --------------------------------------------------------- 악보 파서 */
  var CHORD_QUALITY = {
    '': [0, 4, 7], 'm': [0, 3, 7], '7': [0, 4, 7, 10], 'maj7': [0, 4, 7, 11],
    'm7': [0, 3, 7, 10], 'dim': [0, 3, 6], 'sus4': [0, 5, 7]
  };
  var CHORD_RE = /^([A-G])([#b]?)(maj7|m7|7|m|dim|sus4)?$/;

  function parseChordSymbol(sym) {
    var m = CHORD_RE.exec(sym);
    if (!m) return null;
    var root = (SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
    var q = m[3] || '';
    return { name: sym, root: root, tones: CHORD_QUALITY[q] };
  }

  function parseMelody(str) {
    var events = [], bars = [], beat = 0;
    str.split('|').forEach(function (raw) {
      var bar = raw.trim();
      if (!bar) return;
      var start = beat;
      bar.split(/\s+/).forEach(function (tok) {
        var i = tok.indexOf(':');
        if (i < 0) throw new Error('악보 형식 오류: ' + tok);
        var name = tok.slice(0, i);
        var dur = parseFloat(tok.slice(i + 1));
        if (!(dur > 0)) throw new Error('길이 오류: ' + tok);
        if (name !== 'R') {
          var midi = midiOf(name);
          if (midi === null) throw new Error('음이름 오류: ' + name);
          events.push({ beat: beat, midi: midi, dur: dur, name: name });
        }
        beat += dur;
      });
      bars.push({ index: bars.length + 1, start: start, beats: beat - start });
    });
    return { events: events, bars: bars, totalBeats: beat };
  }

  function parseChords(str, meter) {
    var out = [], beat = 0;
    str.split('|').forEach(function (raw) {
      var bar = raw.trim();
      if (!bar) return;
      var toks = bar.split(/[\s,]+/).filter(Boolean);
      var remain = meter;
      toks.forEach(function (tok) {
        var sym = tok, dur = null, i = tok.indexOf(':');
        if (i >= 0) { sym = tok.slice(0, i); dur = parseFloat(tok.slice(i + 1)); }
        if (dur === null) dur = remain;
        var ch = parseChordSymbol(sym);
        if (!ch) throw new Error('코드 오류: ' + sym);
        ch.beat = beat;
        ch.dur = dur;
        out.push(ch);
        beat += dur;
        remain -= dur;
      });
    });
    return out;
  }

  /* 화음 보이스 리딩: E3~B4 대역에서 이전 화음과 가장 적게 움직이는 자리를 고른다 */
  function voiceChord(ch, prev) {
    var base = ch.tones.map(function (iv) {
      var p = 48 + ((ch.root + iv) % 12);
      while (p < 52) p += 12;
      return p;
    }).sort(function (a, b) { return a - b; });

    var n = base.length, best = null, bestScore = Infinity;
    for (var inv = 0; inv < n; inv++) {
      var v = [];
      for (var k = 0; k < n; k++) v.push(base[(inv + k) % n] + (k < n - inv ? 0 : 12));
      v.sort(function (a, b) { return a - b; });
      while (v[0] > 64) v = v.map(function (p) { return p - 12; });
      while (v[v.length - 1] > 74) v = v.map(function (p) { return p - 12; });
      var score = 0;
      if (prev && prev.length) {
        for (var i2 = 0; i2 < v.length; i2++) {
          var d = Infinity;
          for (var j = 0; j < prev.length; j++) d = Math.min(d, Math.abs(v[i2] - prev[j]));
          score += d;
        }
      } else {
        score = Math.abs(v[0] - 55);
      }
      if (score < bestScore - 1e-9) { bestScore = score; best = v; }
    }
    return best;
  }

  /* 하프 아르페지오 계획 — 마디 첫 박에 코드 구성음을 위로 흩뿌린다 (25~35ms 간격) */
  var ARP_OFFSETS = [0, 0.028, 0.056, 0.084, 0.112];   // 초 단위 (28ms 간격)
  var ARP_SPREAD_MS = 28;

  function arpPlan(pitches) {
    var seq = pitches.slice().sort(function (a, b) { return a - b; });
    var notes = seq.concat([seq[seq.length - 1] + 12]);
    return notes.map(function (midi, i) {
      return { midi: midi, offset: ARP_OFFSETS[Math.min(i, ARP_OFFSETS.length - 1)] };
    });
  }

  function buildSong(idx) {
    var s = SCORES[idx];
    var mel = parseMelody(s.melody);
    var chords = parseChords(s.chords, s.meter);
    var prev = null, pads = [];
    chords.forEach(function (ch) {
      var v = voiceChord(ch, prev);
      prev = v;
      var bass = 36 + (ch.root % 12);
      while (bass < 40) bass += 12;
      pads.push({ beat: ch.beat, dur: ch.dur, name: ch.name, pitches: v, bass: bass, arp: arpPlan(v) });
    });
    var minMidi = 127, maxMidi = 0;
    mel.events.forEach(function (e) { minMidi = Math.min(minMidi, e.midi); maxMidi = Math.max(maxMidi, e.midi); });
    return {
      meta: s, index: idx,
      events: mel.events, bars: mel.bars, pads: pads,
      totalBeats: mel.totalBeats,
      chordBeats: chords.reduce(function (a, c) { return a + c.dur; }, 0),
      minMidi: minMidi, maxMidi: maxMidi,
      notes: mel.events.length
    };
  }

  /* ------------------------------------------------------- 합성기 (Web Audio) */
  var LOOKAHEAD = 0.3;       // 초
  var START_PAD = 0.1;       // 초
  var TAIL_BEATS = 1.6;      // 곡 끝 뒤 여운(박)

  /* 강박 · 중간박 · 약박 다이내믹 */
  function beatVelocity(beat, meter, dur) {
    var pos = ((beat % meter) + meter) % meter;
    var v = 0.82;                                  // 약박
    if (Math.abs(pos) < 1e-6) v = 1.0;             // 강박
    else if (Math.abs(pos - meter / 2) < 1e-6) v = 0.9;
    if (dur >= 1) v = Math.min(1.08, v + 0.06);    // 긴 음은 조금 더 실어 준다
    return v;
  }

  /* 짧은 노이즈(해머 어택용) 버퍼 — 컨텍스트마다 한 번만 만든다 */
  function noiseBuffer(ctx) {
    if (ctx.__carolsNoise) return ctx.__carolsNoise;
    var len = Math.max(1, Math.floor(ctx.sampleRate * 0.06));
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1);
    ctx.__carolsNoise = buf;
    return buf;
  }

  /* 스테레오 임펄스 응답 — 이른 반사음(방의 벽) + 좌우가 살짝 다른 흡음 꼬리 */
  function createImpulse(ctx, seconds, decay) {
    var rate = ctx.sampleRate;
    var len = Math.max(1, Math.floor(rate * seconds));
    var pre = Math.max(1, Math.floor(rate * 0.012));      // 프리딜레이
    var buf = ctx.createBuffer(2, len, rate);
    var taps = [0.017, 0.023, 0.031, 0.043, 0.057];
    var peak = 0;

    for (var c = 0; c < 2; c++) {
      var d = buf.getChannelData(c);
      var lp = 0;
      var coef = c === 0 ? 0.44 : 0.36;                   // 채널마다 흡음이 달라 자연스러운 폭
      var rnd = mulberry32(c === 0 ? 0x51ed : 0x2f7b);
      for (var i = 0; i < len; i++) {
        var env = 0;
        if (i >= pre) {
          var u = (i - pre) / (len - pre);
          env = Math.pow(1 - u, decay) * Math.min(1, (i - pre) / (rate * 0.006));
        }
        lp += coef * ((rnd() * 2 - 1) - lp);
        d[i] = lp * env;
      }
      for (var k = 0; k < taps.length; k++) {
        var idx = pre + Math.floor(rate * (taps[k] + c * 0.0031));
        if (idx < len) d[idx] += (k % 2 ? -1 : 1) * (0.5 - k * 0.075) * (c ? 0.9 : 1);
      }
    }
    for (var cc = 0; cc < 2; cc++) {
      var dd = buf.getChannelData(cc);
      for (var j = 0; j < len; j++) peak = Math.max(peak, Math.abs(dd[j]));
    }
    if (peak > 0) {
      var k2 = 0.62 / peak;
      for (var c2 = 0; c2 < 2; c2++) {
        var d2 = buf.getChannelData(c2);
        for (var m = 0; m < len; m++) d2[m] *= k2;
      }
    }
    return buf;
  }

  /* 결정적인 난수(리버브 IR 이 실행마다 같게) */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function Player(opts) {
    opts = opts || {};
    this.songs = SCORES;
    this.volume = typeof opts.volume === 'number' ? opts.volume : 0.7;
    this.index = 0;
    this.playing = false;
    this.position = 0;          // 박(beat) 단위 재생 위치
    this.ctx = null;
    this._cache = {};
    this._listeners = [];
    this._timer = null;
    this._voices = [];
    this._scheduled = 0;
    this._startTime = 0;
    this._anchorBeat = 0;
    this._next = 0;
    this._nextPad = 0;
    this._unlocked = false;
    this._gen = 0;             // 페이드·정지 타이머 세대 (늦게 실행된 정리 작업 무효화)
  }

  Player.prototype._song = function (i) {
    if (this._cache[i]) return this._cache[i];
    this._cache[i] = buildSong(i);
    return this._cache[i];
  };

  Player.prototype._emit = function () {
    var s = this.getState();
    for (var i = 0; i < this._listeners.length; i++) {
      try { this._listeners[i](s); } catch (e) { /* UI 오류가 오디오를 멈추지 않게 */ }
    }
  };

  Player.prototype.onChange = function (fn) {
    if (typeof fn === 'function') this._listeners.push(fn);
    return this;
  };

  Player.prototype._build = function () {
    if (this.ctx) return this.ctx;
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    var ctx = new AC();
    this.ctx = ctx;
    var g = buildGraph(ctx, this.volume, {});
    this.master = g.master;
    this.limiter = g.limiter;
    this.fade = g.fade;
    this.analyser = g.analyser;
    this.mix = g.mix;
    this.melBus = g.melBus;
    this.harpBus = g.harpBus;
    this.padBus = g.padBus;
    this.bassBus = g.bassBus;
    this._rmsBuf = new Float32Array(g.analyser.fftSize);
    return ctx;
  };

  /* 오프라인 렌더에서도 같은 그래프를 쓰도록 분리 */
  function buildGraph(ctx, volume, opts) {
    opts = opts || {};
    var master = ctx.createGain();
    master.gain.value = volCurve(volume);

    /* 마스터 보호 — 여러 겹이 겹쳐도 찢어지지 않게 */
    var limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.knee.value = 14;
    limiter.ratio.value = 3.2;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.26;

    var fade = ctx.createGain();          // 일시정지·곡 전환 페이드 전용
    fade.gain.value = 1;

    var analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;

    /* 악기별 버스 — 오르골 주선율 · 화음 아르페지오 · 화음 울림 · 저음 빗살 */
    var mix = ctx.createGain(); mix.gain.value = 0.94;
    var melBus = ctx.createGain(); melBus.gain.value = 0.90;    // 오르골 주선율 빗살
    var harpBus = ctx.createGain(); harpBus.gain.value = 0.72;  // 오르골 화음 아르페지오 · 분산화음
    var padBus = ctx.createGain(); padBus.gain.value = 0.54;    // 오르골 코드 울림
    var bassBus = ctx.createGain(); bassBus.gain.value = 0.68;  // 오르골 저음 빗살
    melBus.connect(mix);
    harpBus.connect(mix);
    padBus.connect(mix);
    bassBus.connect(mix);

    /* 나무 울림통 공명 + 고역 날카로움 정리(따뜻하고 영롱한 오르골 톤) */
    var woodBody = ctx.createBiquadFilter();
    woodBody.type = 'peaking';
    woodBody.frequency.value = 440;
    woodBody.Q.value = 0.9;
    woodBody.gain.value = 2.2;

    var silkRoll = ctx.createBiquadFilter();
    silkRoll.type = 'highshelf';
    silkRoll.frequency.value = 6800;
    silkRoll.gain.value = -3.0;

    mix.connect(woodBody);
    woodBody.connect(silkRoll);

    var dry = ctx.createGain(); dry.gain.value = 0.90;
    silkRoll.connect(dry); dry.connect(master);

    if (!opts.dry) {
      /* 스테레오 콘볼루션 리버브 (따뜻한 실내 오르골 잔향) */
      var conv = ctx.createConvolver();
      conv.normalize = false;
      conv.buffer = createImpulse(ctx, 1.9, 2.8);
      var revSend = ctx.createGain(); revSend.gain.value = 0.28;
      var revWet = ctx.createGain(); revWet.gain.value = 0.44;
      silkRoll.connect(revSend); revSend.connect(conv); conv.connect(revWet); revWet.connect(master);

      /* 은은한 스테레오 반사 — 빠른 음을 뭉개지 않는 짧은 공간감 */
      var dL = ctx.createDelay(1.0), dR = ctx.createDelay(1.0);
      dL.delayTime.value = 0.19; dR.delayTime.value = 0.26;
      var lpL = ctx.createBiquadFilter(); lpL.type = 'lowpass'; lpL.frequency.value = 3200;
      var lpR = ctx.createBiquadFilter(); lpR.type = 'lowpass'; lpR.frequency.value = 2800;
      var fbL = ctx.createGain(); fbL.gain.value = 0.12;
      var fbR = ctx.createGain(); fbR.gain.value = 0.12;
      var sendL = ctx.createGain(); sendL.gain.value = 0.14;
      var panL = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      var panR = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      var wetL = ctx.createGain(); wetL.gain.value = 0.09;
      var wetR = ctx.createGain(); wetR.gain.value = 0.09;

      silkRoll.connect(sendL); sendL.connect(dL);
      dL.connect(lpL); lpL.connect(fbL); fbL.connect(dR);
      dR.connect(lpR); lpR.connect(fbR); fbR.connect(dL);
      if (panL) {
        panL.pan.value = -0.55; panR.pan.value = 0.55;
        dL.connect(panL); panL.connect(wetL); wetL.connect(master);
        dR.connect(panR); panR.connect(wetR); wetR.connect(master);
      } else {
        dL.connect(wetL); wetL.connect(master);
        dR.connect(wetR); wetR.connect(master);
      }
    }

    master.connect(limiter);
    limiter.connect(fade);
    fade.connect(analyser);
    analyser.connect(ctx.destination);

    return { master: master, limiter: limiter, fade: fade, analyser: analyser,
             mix: mix, melBus: melBus, harpBus: harpBus, padBus: padBus, bassBus: bassBus };
  }

  function volCurve(v) {
    v = Math.max(0, Math.min(1, v));
    return Math.pow(v, 1.55) * 1.35;
  }

  Player.prototype._curve = function (v) {
    return volCurve(v);
  };

  /* 짧은 핀 튕김 — 실린더 핀이 강철 빗살을 튕기는 아주 섬세한 어택 */
  function hammerHit(ctx, t, amount, cutoff, dest) {
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx);
    var hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = cutoff || 4400;
    hp.Q.value = 1.4;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(amount, t + 0.0009);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.013);
    src.connect(hp); hp.connect(g);
    if (dest) g.connect(dest);
    src.start(t);
    src.stop(t + 0.022);
    return src;
  }

  Player.prototype._hammer = function (t, amount, cutoff, dest) {
    return hammerHit(this.ctx, t, amount, cutoff, dest || this.melBus);
  };

  /* ── 공통 오르골 빗살(Steel Comb Tine) 1음 합성 ──────────────────────────
     외팔보 강철 빗살의 비정수 배음(1, 2, 2.756, 4.01, 6.27) + 핀 튕김 어택    */
  Player.prototype._tine = function (midi, t, life, peak, bus, panVal, sparkle, clickAmt) {
    var ctx = this.ctx;
    var f = hz(midi);
    var body = ctx.createGain();
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = clamp(f * 6.5, 2200, 9600);
    lp.Q.value = 0.55;

    body.connect(lp);
    var out = lp;
    if (ctx.createStereoPanner) {
      var pan = ctx.createStereoPanner();
      pan.pan.value = panVal === undefined ? clamp((midi - 72) / 28 * 0.42, -0.45, 0.45) : panVal;
      lp.connect(pan);
      out = pan;
    }
    out.connect(bus);

    var sp = sparkle === undefined ? 1.0 : sparkle;
    var defs = [
      { mul: 1.0,   gain: 1.00,       dec: 1.00 },    // 맑은 유리알 기본음
      { mul: 2.0,   gain: 0.24 * sp,  dec: 0.46 },    // 옥타브 밝기
      { mul: 2.756, gain: 0.115 * sp, dec: 0.15 },    // 강철 빗살 2차 굽힘 진동 모드
      { mul: 4.01,  gain: 0.045 * sp, dec: 0.09 },    // 미세 금속 반짝임
      { mul: 6.27,  gain: 0.018 * sp, dec: 0.045 }    // 핀 튕김 직후 맑은 고음 핑
    ];
    var nodes = [];
    for (var i = 0; i < defs.length; i++) {
      var d = defs[i];
      if (d.gain <= 0.001 || f * d.mul > 16000) continue;
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * d.mul;
      var og = ctx.createGain();
      var pk = peak * d.gain;
      var end = t + Math.max(0.06, life * d.dec);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.linearRampToValueAtTime(pk, t + 0.0014);          // 1.4ms 핀 튕김
      og.gain.exponentialRampToValueAtTime(0.0001, end);
      o.connect(og); og.connect(body);
      o.start(t); o.stop(end + 0.02);
      nodes.push(o);
    }
    if (clickAmt > 0) {
      nodes.push(hammerHit(ctx, t, peak * clickAmt, clamp(f * 3.4, 2600, 6800), body));
    }
    this._voices.push({ nodes: nodes, end: t + life + 0.08 });
  };

  /* ── 주선율: 고음 오르골 빗살 (+1옥타브 · C5~G6) ──────────────────────── */
  Player.prototype._mel = function (midi, t, durSec, vel) {
    vel = (vel === undefined || vel === null) ? 1 : vel;
    var m = midi + 12;   // 실제 실린더 오르골 음역대(C5~G6)
    var life = clamp(1.15 + durSec * 0.55 - (m - 72) * 0.025, 0.95, 2.35);
    var peak = 0.215 * vel;
    var panVal = clamp((m - 76) / 24 * 0.36, -0.36, 0.36);
    this._tine(m, t, life, peak, this.melBus, panVal, 1.0, 0.075);
  };

  /* ── 화음 반주 빗살 (아르페지오 · 분산화음 1음) ──────────────────────── */
  Player.prototype._harp = function (midi, t, vel, panValue) {
    vel = (vel === undefined || vel === null) ? 1 : vel;
    var life = clamp(1.55 - (midi - 58) * 0.022, 0.85, 2.15);
    var peak = 0.095 * vel;
    this._tine(midi, t, life, peak, this.harpBus, panValue, 0.72, 0.04);
  };

  /* ── 저음: 오르골 베이스 빗살 (C3~B3 · 따뜻한 뿌리음) ────────────────── */
  Player.prototype._bass = function (midi, t, durSec) {
    var m = midi < 48 ? midi + 12 : midi;   // 모바일·노트북 스피커에서도 또렷한 C3~B3
    var life = clamp(1.65 + durSec * 0.45, 1.5, 2.85);
    var ctx = this.ctx;
    var f = hz(m);
    var body = ctx.createGain();
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1850;
    lp.Q.value = 0.5;
    body.connect(lp);
    lp.connect(this.bassBus);

    var peak = 0.135;
    var defs = [
      { mul: 1.0,   gain: 1.00, dec: 1.00 },   // 따뜻한 저음 몸통
      { mul: 2.0,   gain: 0.24, dec: 0.48 },   // 2배음으로 저음 윤곽 보강
      { mul: 2.756, gain: 0.045, dec: 0.11 }   // 미세한 쇠빗살 튕김 질감
    ];
    var nodes = [];
    for (var i = 0; i < defs.length; i++) {
      var d = defs[i];
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * d.mul;
      var og = ctx.createGain();
      var end = t + Math.max(0.12, life * d.dec);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.linearRampToValueAtTime(peak * d.gain, t + 0.0035);
      og.gain.exponentialRampToValueAtTime(0.0001, end);
      o.connect(og); og.connect(body);
      o.start(t); o.stop(end + 0.02);
      nodes.push(o);
    }
    this._voices.push({ nodes: nodes, end: t + life + 0.08 });
  };

  /* ── 화음 반주: 오르골 코드 롤 + 박자별 분산화음 + 저음 빗살 ──────────── */
  Player.prototype._pad = function (pitches, bass, t, durSec, beats, meter) {
    var seq = pitches.slice().sort(function (a, b) { return a - b; });
    var n = seq.length;

    /* 1) 저음 오르골 빗살 — 마디 첫 박 뿌리음 */
    if (bass) this._bass(bass, t, durSec);

    /* 2) 첫 박 오르골 화음 롤 (중음역 G3~G4 구성음 + 은은한 옥타브 상성 1음) */
    for (var i = 0; i < n; i++) {
      var pan0 = (n > 1 ? (i / (n - 1) - 0.5) * 0.85 : 0);
      var life0 = clamp(1.45 + durSec * 0.35, 1.35, 2.35);
      this._tine(seq[i], t + i * 0.024, life0, 0.072 * (i === 0 ? 1.0 : 0.88),
                 this.padBus, pan0, 0.58, 0.025);
    }
    if (n > 0) {
      /* 반짝이는 코드 아르페지오(상성 +12 반음) — 첫 박에 유리알처럼 여운 추가 */
      var topSpark = seq[n - 1] + 12;
      this._harp(topSpark, t + n * 0.026, 0.52, 0.38);
    }

    /* 3) 마디 안쪽 박 분산화음(오르골 반주 패턴) — 3/4 왈츠 · 4/4 박자 */
    if (beats && beats >= 1.9 && durSec > 0.4 && n >= 2) {
      var spb = durSec / beats;
      var totalSteps = Math.floor(beats + 1e-4);
      var isWaltz = meter === 3 || totalSteps === 3;
      for (var b = 1; b < totalSteps; b++) {
        var tb = t + b * spb;
        if (isWaltz) {
          if (b % 3 === 1) {
            /* 2박: 중·상성 화음 2음을 살짝 굴려 울림 (왈츠 쿵-짝-짝) */
            this._harp(seq[Math.min(1, n - 1)], tb, 0.62, -0.32);
            this._harp(seq[n - 1], tb + 0.018, 0.56, 0.32);
          } else {
            /* 3박: 여리게 감싸는 상성 화음 */
            this._harp(seq[0] + 12, tb, 0.44, 0.24);
          }
        } else {
          if (b === 1) {
            this._harp(seq[Math.min(1, n - 1)], tb, 0.52, -0.28);
          } else if (b === 2) {
            /* 3박: 부드러운 중간 강박 화음 (화음 2성부) */
            this._harp(seq[0], tb, 0.64, -0.36);
            this._harp(seq[n - 1], tb + 0.020, 0.58, 0.36);
          } else {
            this._harp(seq[Math.min(1, n - 1)] + 12, tb, 0.42, 0.26);
          }
        }
      }
    }
  };

  Player.prototype._posBeats = function () {
    if (!this.ctx || !this.playing) return this.position;
    var song = this._song(this.index);
    var spb = 60 / song.meta.bpm;
    return this._anchorBeat + (this.ctx.currentTime - this._startTime) / spb;
  };

  Player.prototype._tick = function () {
    if (!this.playing || !this.ctx) return;
    if (this.ctx.state && this.ctx.state !== 'running') return;
    var ctx = this.ctx;
    var song = this._song(this.index);
    var spb = 60 / song.meta.bpm;
    var now = ctx.currentTime;
    var horizon = this._anchorBeat + (now + LOOKAHEAD - this._startTime) / spb;

    while (this._next < song.events.length && song.events[this._next].beat < horizon) {
      var ev = song.events[this._next++];
      var t = this._startTime + (ev.beat - this._anchorBeat) * spb;
      if (t < now - 0.06) continue;
      var vel = beatVelocity(ev.beat, song.meta.meter, ev.dur);
      this._mel(ev.midi, Math.max(t, now), ev.dur * spb, vel);
      this._scheduled++;
    }
    while (this._nextPad < song.pads.length && song.pads[this._nextPad].beat < horizon) {
      var pd = song.pads[this._nextPad++];
      var tp = this._startTime + (pd.beat - this._anchorBeat) * spb;
      if (tp < now - 0.06) continue;
      this._pad(pd.pitches, pd.bass, Math.max(tp, now), pd.dur * spb, pd.dur, song.meta.meter);
      this._scheduled++;
    }

    // 끝난 보이스 정리
    var live = [];
    for (var i = 0; i < this._voices.length; i++) if (this._voices[i].end > now - 0.2) live.push(this._voices[i]);
    this._voices = live;

    // 곡이 끝나면 다음 곡으로 자동 순환
    var pos = this._posBeats();
    if (pos > song.totalBeats + TAIL_BEATS) {
      this._advance(1);
    }
  };

  Player.prototype._advance = function (dir) {
    var keepPlaying = this.playing;
    var ctx = this.ctx;
    this._fadeStop(60, 0.05, keepPlaying);
    this.index = (this.index + dir + this.songs.length) % this.songs.length;
    this.position = 0;
    this._next = 0;
    this._nextPad = 0;
    if (keepPlaying && ctx) {
      this._startTime = ctx.currentTime + 0.16;
      this._anchorBeat = 0;
    }
    this._emit();
  };

  /* 짧게 페이드아웃한 뒤 ‘그 시점에 울리던’ 보이스만 정지합니다.
     정지 대상은 호출 순간에 붙잡아 두므로, 늦게 실행된 타이머가 그 뒤에 새로 시작한
     음(재생 재개·다음 곡)을 죽이는 일이 없습니다. */
  Player.prototype._fadeStop = function (delayMs, fadeSec, restore) {
    var ctx = this.ctx;
    var kill = this._voices.slice();
    this._voices = [];
    this._pendingKill = (this._pendingKill || []).concat(kill);
    var gen = ++this._gen;
    var self = this;
    if (ctx) {
      var now = ctx.currentTime;
      this.fade.gain.cancelScheduledValues(now);
      this.fade.gain.setValueAtTime(this.fade.gain.value, now);
      this.fade.gain.linearRampToValueAtTime(0.0001, now + (fadeSec || 0.05));
    }
    setTimeout(function () {
      for (var i = 0; i < kill.length; i++) {
        for (var k = 0; k < kill[i].nodes.length; k++) {
          try { kill[i].nodes[k].stop(); } catch (e) { /* 이미 정지 */ }
        }
      }
      if (self._pendingKill) {
        self._pendingKill = self._pendingKill.filter(function (v) { return kill.indexOf(v) < 0; });
      }
      if (restore !== false && self._gen === gen && self.ctx && self.fade) {
        var t = self.ctx.currentTime;
        self.fade.gain.cancelScheduledValues(t);
        self.fade.gain.setValueAtTime(0.0001, t);
        self.fade.gain.linearRampToValueAtTime(1, t + 0.09);
      } else if (restore === false && self._gen === gen && !self.playing && self.ctx &&
                 self.ctx.state === 'running' && typeof self.ctx.suspend === 'function') {
        try { Promise.resolve(self.ctx.suspend()).catch(function () {}); } catch (e) { /* 무시 */ }
      }
    }, Math.max(30, delayMs || 80));
  };

  Player.prototype.play = function () {
    var self = this;
    var ctx = this._build();
    if (!ctx) return false;
    var reqId = (this._playReqId = (this._playReqId || 0) + 1);
    var resume = ctx.state === 'running' ? Promise.resolve() : ctx.resume();

    return Promise.resolve(resume).then(function () {
      if (reqId !== self._playReqId) return false;
      self._unlocked = true;
      if (self.playing) return true;
      var song = self._song(self.index);
      if (self.position >= song.totalBeats - 0.001 || self.position < 0) self.position = 0;
      self._gen++;                    // 대기 중인 일시정지 정리 작업 무효화
      if (self._pendingKill && self._pendingKill.length) {
        for (var pk = 0; pk < self._pendingKill.length; pk++) {
          var kn = self._pendingKill[pk].nodes;
          for (var kni = 0; kni < kn.length; kni++) {
            try { kn[kni].stop(); } catch (e) { /* 이미 정지 */ }
          }
        }
        self._pendingKill = [];
      }
      self.playing = true;

      // 중간에서 재개할 때: 울리던 음이 아직 남아 있으면 그 음 머리로 살짝 되감아
      // 몇 박씩 쉬지 않고 바로 소리가 이어지게 한다
      if (self.position > 0) {
        var evs = song.events;
        for (var i2 = evs.length - 1; i2 >= 0; i2--) {
          if (evs[i2].beat <= self.position + 1e-9) {
            if (self.position < evs[i2].beat + evs[i2].dur && self.position - evs[i2].beat <= 0.6) {
              self.position = evs[i2].beat;
            }
            break;
          }
        }
      }

      self._startTime = ctx.currentTime + START_PAD;
      self._anchorBeat = self.position;
      self._next = 0;
      while (self._next < song.events.length && song.events[self._next].beat < self.position) self._next++;
      self._nextPad = 0;
      while (self._nextPad < song.pads.length && song.pads[self._nextPad].beat < self.position) self._nextPad++;

      self._scheduled = 0;
      // 화음도 마디 중간에서 끊겼다면 남은 길이만큼 다시 깔아 준다
      if (self._nextPad > 0) {
        var pv = song.pads[self._nextPad - 1];
        var spb0 = 60 / song.meta.bpm;
        if (pv.beat + pv.dur > self.position + 0.2) {
          self._pad(pv.pitches, pv.bass, ctx.currentTime + START_PAD,
                    Math.max(0.3, (pv.beat + pv.dur - self.position) * spb0));
        }
      }
      var now = ctx.currentTime;
      self.fade.gain.cancelScheduledValues(now);
      self.fade.gain.setValueAtTime(Math.max(0.0001, self.fade.gain.value), now);
      self.fade.gain.linearRampToValueAtTime(1, now + 0.015);
      if (self._timer) clearInterval(self._timer);
      self._timer = setInterval(function () { self._tick(); }, 25);
      self._tick();
      self._emit();
      return true;
    }, function () {
      return false;
    });
  };

  Player.prototype.pause = function () {
    this._playReqId = (this._playReqId || 0) + 1;
    if (!this.playing) return false;
    var pos = this._posBeats();
    var song = this._song(this.index);
    this.position = Math.max(0, Math.min(pos, song.totalBeats));
    this.playing = false;
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
    this._fadeStop(90, 0.06, false);   // 일시정지 중에는 페이드를 닫아 둔다 (재생 시 play() 가 다시 연다)
    this._emit();
    return true;
  };

  /* 정지 — 처음 자리로 되돌린다 */
  Player.prototype.stop = function () {
    this._playReqId = (this._playReqId || 0) + 1;
    var was = this.playing;
    this.playing = false;
    this.position = 0;
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
    this._fadeStop(90, 0.06, false);
    this._emit();
    return was;
  };

  Player.prototype.toggle = function () {
    return this.playing ? this.pause() : this.play();
  };

  Player.prototype.next = function () { this._advance(1); return this.getState(); };
  Player.prototype.prev = function () { this._advance(-1); return this.getState(); };

  Player.prototype.select = function (i) {
    if (typeof i !== 'number' || !Number.isInteger(i) || i < 0 || i >= this.songs.length || i === this.index) {
      return this.getState();
    }
    this._advance(i - this.index);
    return this.getState();
  };

  Player.prototype.setVolume = function (v) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return this.volume;
    this.volume = Math.max(0, Math.min(1, v));
    if (this.ctx && this.master) {
      var now = this.ctx.currentTime;
      var target = this._curve(this.volume);
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(this.master.gain.value, now);
      this.master.gain.linearRampToValueAtTime(target, now + 0.05);
    }
    this._emit();
    return this.volume;
  };

  Player.prototype.rms = function () {
    if (!this.analyser) return 0;
    this.analyser.getFloatTimeDomainData(this._rmsBuf);
    var sum = 0, b = this._rmsBuf;
    for (var i = 0; i < b.length; i++) sum += b[i] * b[i];
    return Math.sqrt(sum / b.length);
  };

  /* 검증용: 지금 울리는 소리의 스펙트럼 최대 피크(들) */
  Player.prototype.spectrum = function (count) {
    if (!this.analyser || !this.ctx) return null;
    if (!this._freqBuf) this._freqBuf = new Float32Array(this.analyser.frequencyBinCount);
    this.analyser.getFloatFrequencyData(this._freqBuf);
    var binHz = this.ctx.sampleRate / this.analyser.fftSize;
    var bins = [];
    for (var i = 2; i < this._freqBuf.length - 1; i++) bins.push({ i: i, db: this._freqBuf[i] });
    bins.sort(function (a, b) { return b.db - a.db; });
    var out = [];
    var used = [];
    for (var k = 0; k < bins.length && out.length < (count || 3); k++) {
      var b = bins[k];
      var clash = false;
      for (var j = 0; j < used.length; j++) if (Math.abs(used[j] - b.i) < 3) clash = true;
      if (clash) continue;
      used.push(b.i);
      out.push({ hz: Math.round(b.i * binHz * 10) / 10, db: Math.round(b.db * 10) / 10 });
    }
    return { peaks: out, binHz: binHz, fftSize: this.analyser.fftSize };
  };

  Player.prototype.getState = function () {
    var song = this._song(this.index);
    var pos = this._posBeats();
    if (this.playing && pos > song.totalBeats) pos = song.totalBeats;
    return {
      index: this.index,
      number: this.index + 1,
      total: this.songs.length,
      id: song.meta.id,
      title: song.meta.title,
      ko: song.meta.ko,
      key: song.meta.key,
      meter: song.meta.meter,
      bpm: song.meta.bpm,
      notes: song.notes,
      beats: song.totalBeats,
      bars: song.bars.length,
      position: Math.max(0, pos),
      progress: Math.max(0, Math.min(1, pos / song.totalBeats)),
      playing: this.playing,
      volume: this.volume,
      ctxState: this.ctx ? this.ctx.state : 'none',
      sampleRate: this.ctx ? this.ctx.sampleRate : 0,
      scheduled: this._scheduled
    };
  };

  /* ---------------------------------------------------------- 검증용 도우미 */
  var built = {};
  function song(i) {
    if (!built[i]) built[i] = buildSong(i);
    return built[i];
  }

  function validate() {
    var problems = [];
    SCORES.forEach(function (s, i) {
      var d;
      try { d = song(i); } catch (e) { problems.push(s.id + ': ' + e.message);
        return; }
      d.bars.forEach(function (b) {
        if (Math.abs(b.beats - s.meter) > 1e-6) {
          problems.push(s.id + ' ' + b.index + '마디 박자 ' + b.beats + ' (기대 ' + s.meter + ')');
        }
      });
      if (d.chordBeats !== d.totalBeats) {
        problems.push(s.id + ' 화음 길이 ' + d.chordBeats + ' ≠ 멜로디 ' + d.totalBeats);
      }
      // 마디마다 화음이 정확히 그 마디 첫 박에 시작해야 한다
      var starts = {};
      d.pads.forEach(function (p) { starts[p.beat.toFixed(4)] = p.name; });
      d.bars.forEach(function (b) {
        if (!starts[b.start.toFixed(4)]) problems.push(s.id + ' ' + b.index + '마디에 화음 없음');
      });
      if (d.minMidi < 55 || d.maxMidi > 84) {
        problems.push(s.id + ' 음역 ' + d.minMidi + '~' + d.maxMidi);
      }
      // 화음 구성음이 실제 코드 톤인지 (보이스 리딩 결과 재확인)
      d.pads.forEach(function (p, k) {
        var ch = parseChordSymbol(p.name);
        if (!ch) return;
        p.pitches.forEach(function (m) {
          var iv = ((pc(m) - ch.root) + 12) % 12;
          if (ch.tones.indexOf(iv) < 0) problems.push(s.id + ' ' + (k + 1) + '번 화음 ' + p.name + ' 에 없는 음 ' + m);
        });
      });
      // 하프 아르페지오는 코드 톤(옥타브 포함)만, 간격은 25~35ms
      d.pads.forEach(function (p) {
        var ch = parseChordSymbol(p.name);
        if (!ch) return;
        var prevOff = -1;
        p.arp.forEach(function (n) {
          var iv = ((pc(n.midi) - ch.root) + 12) % 12;
          if (ch.tones.indexOf(iv) < 0) problems.push(s.id + ' 아르페지오 코드 톤 아님 ' + n.midi);
          if (prevOff >= 0) {
            var gap = (n.offset - prevOff) * 1000;
            if (gap < 25 - 1e-6 || gap > 35 + 1e-6) problems.push(s.id + ' 아르페지오 간격 ' + gap + 'ms');
          }
          prevOff = n.offset;
        });
      });
    });
    var ids = {};
    SCORES.forEach(function (s) { ids[s.id] = (ids[s.id] || 0) + 1; });
    Object.keys(ids).forEach(function (k) { if (ids[k] > 1) problems.push('곡 id 중복: ' + k); });
    return { ok: problems.length === 0, problems: problems, songs: SCORES.length };
  }

  function directory() {
    return SCORES.map(function (s, i) {
      var d = song(i);
      return {
        index: i + 1, id: s.id, title: s.title, ko: s.ko, key: s.key,
        meter: s.meter, bpm: s.bpm, bars: d.bars.length, notes: d.notes,
        beats: d.totalBeats, seconds: Math.round(d.totalBeats * 60 / s.bpm * 10) / 10,
        minMidi: d.minMidi, maxMidi: d.maxMidi, origin: s.origin,
        chords: d.pads.map(function (p) { return p.name; })
      };
    });
  }

  /* --------------------------------------------------------- 미니 플레이어 UI */
  function bindUI(player, opts) {
    opts = opts || {};
    var root = document.getElementById(opts.root || 'carols');
    if (!root) return null;
    var el = {
      root: root,
      play: root.querySelector('.cr-play'),
      prev: root.querySelector('.cr-prev'),
      next: root.querySelector('.cr-next'),
      title: root.querySelector('.cr-title'),
      sub: root.querySelector('.cr-sub'),
      meter: root.querySelector('.cr-meter'),
      fill: root.querySelector('.cr-fill'),
      vol: root.querySelector('.cr-vol input'),
      volV: root.querySelector('.cr-vol-v'),
      icon: root.querySelector('.cr-play-icon'),
      list: root.querySelector('.cr-list')
    };

    /* 17단계: 7곡을 패널 안에서 바로 고를 수 있는 목록 */
    var items = [];
    if (el.list) {
      el.list.innerHTML = '';
      player.songs.forEach(function (s, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'cr-item';
        b.setAttribute('data-index', String(i));
        b.setAttribute('aria-label', (i + 1) + '번 곡 ' + s.title + ' (' + s.ko + ')');
        b.title = s.title + ' · ' + s.ko + ' · ' + s.origin;

        var num = document.createElement('span');
        num.className = 'cr-num';
        num.textContent = String(i + 1);
        var name = document.createElement('span');
        name.className = 'cr-name';
        name.textContent = s.title;
        var ko = document.createElement('span');
        ko.className = 'cr-ko';
        ko.textContent = s.ko;

        b.appendChild(num); b.appendChild(name); b.appendChild(ko);
        b.addEventListener('click', function () { player.select(i); });
        el.list.appendChild(b);
        items.push(b);
      });
    }

    function drawIcon(playing) {
      if (!el.icon) return;
      el.icon.innerHTML = playing
        ? '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><rect x="6" y="4.5" width="3.6" height="15" rx="1.1" fill="currentColor"/><rect x="14.4" y="4.5" width="3.6" height="15" rx="1.1" fill="currentColor"/></svg>'
        : '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M7 4.6c0-.9 1-1.4 1.7-.9l10 7.4c.6.5.6 1.4 0 1.8l-10 7.4c-.7.5-1.7 0-1.7-.9z" fill="currentColor"/></svg>';
    }

    function render(s) {
      if (!s) s = player.getState();
      if (el.title) el.title.textContent = s.number + '/' + s.total + ' · ' + s.title;
      if (el.sub) el.sub.textContent = s.ko;
      if (el.meter) el.meter.textContent = s.meter + '/4 · ♩' + s.bpm;
      if (el.vol && document.activeElement !== el.vol) el.vol.value = String(Math.round(s.volume * 100));
      if (el.volV) el.volV.textContent = String(Math.round(s.volume * 100));
      drawIcon(s.playing);
      if (el.play) {
        el.play.classList.toggle('playing', s.playing);
        el.play.setAttribute('aria-label', s.playing ? '일시정지' : '재생');
        el.play.setAttribute('aria-pressed', s.playing ? 'true' : 'false');
      }
      root.classList.toggle('is-playing', s.playing);
      if (el.fill) el.fill.style.width = (s.progress * 100).toFixed(2) + '%';
      for (var i = 0; i < items.length; i++) {
        var on = i === s.index;
        items[i].classList.toggle('is-active', on);
        if (on) items[i].setAttribute('aria-current', 'true');
        else items[i].removeAttribute('aria-current');
      }
    }

    player.onChange(render);
    if (el.play) el.play.addEventListener('click', function () { player.toggle(); });
    if (el.prev) el.prev.addEventListener('click', function () { player.prev(); });
    if (el.next) el.next.addEventListener('click', function () { player.next(); });
    if (el.vol) {
      el.vol.addEventListener('input', function () {
        player.setVolume(parseInt(el.vol.value, 10) / 100);
      });
    }
    var progTimer = setInterval(function () {
      if (!player.playing) return;
      var s = player.getState();
      if (el.fill) el.fill.style.width = (s.progress * 100).toFixed(2) + '%';
    }, 140);
    el.destroy = function () { clearInterval(progTimer); };
    render(player.getState());
    return el;
  }

  /* --------------------------------------------------- 오프라인 렌더 · 음정 분석
   *  외부 오디오 장치 없이도 "실제로 어떤 음이 울리는지" 검증하기 위해
   *  같은 합성기 그래프를 OfflineAudioContext 에서 그대로 돌리고 Goertzel 로 음높이를 찾습니다. */
  function goertzel(data, start, len, freq, sr) {
    var w = 2 * Math.PI * freq / sr;
    var c = 2 * Math.cos(w);
    var s0 = 0, s1 = 0, s2 = 0;
    for (var i = 0; i < len; i++) {
      s0 = data[start + i] + c * s1 - s2;
      s2 = s1; s1 = s0;
    }
    var p = s1 * s1 + s2 * s2 - c * s1 * s2;
    return Math.sqrt(Math.max(0, p)) / len;
  }

  function renderOffline(idx, fromBeat, toBeat, opts) {
    opts = opts || {};
    var OfflineCtx = global.OfflineAudioContext || global.webkitOfflineAudioContext;
    if (!OfflineCtx) return Promise.reject(new Error('OfflineAudioContext 없음'));
    var sr = opts.sampleRate || 24000;
    var d = song(idx);
    var spb = 60 / d.meta.bpm;
    var lead = opts.lead === undefined ? 0.02 : opts.lead;
    var tail = opts.tail === undefined ? 1.2 : opts.tail;
    var secs = (toBeat - fromBeat) * spb + lead + tail;
    var octx = new OfflineCtx(2, Math.ceil(secs * sr), sr);      // 스테레오로 렌더
    var g = buildGraph(octx, opts.volume === undefined ? 0.8 : opts.volume, { dry: opts.dry !== false });
    if (opts.solo) {                                  // 한 악기만 들리는 판으로 렌더 (검증용)
      var soloBus = { harp: g.harpBus, melody: g.melBus, pad: g.padBus, bass: g.bassBus }[opts.solo];
      [g.melBus, g.harpBus, g.padBus, g.bassBus].forEach(function (b) {
        if (b !== soloBus) b.gain.value = 0;
      });
    }
    var host = Object.create(Player.prototype);
    host.ctx = octx; host.melBus = g.melBus; host.harpBus = g.harpBus;
    host.padBus = g.padBus; host.bassBus = g.bassBus; host._voices = [];
    if (opts.traceHarp || opts.trace) {
      host.__harpCalls = [];
      host.__trace = { mel: [], harp: [], pad: [], bass: [] };
      host._harp = function (midi, t, vel, pan) {
        host.__harpCalls.push({ midi: midi, t: +t.toFixed(4), vel: vel, pan: pan });
        host.__trace.harp.push({ midi: midi, t: +t.toFixed(4), vel: vel, pan: pan });
        return Player.prototype._harp.call(host, midi, t, vel, pan);
      };
      if (opts.trace) {
        host._mel = function (midi, t, dur, vel) {
          host.__trace.mel.push({ midi: midi, t: +t.toFixed(4), dur: dur,
                                  vel: +(vel === undefined ? 1 : vel).toFixed(3) });
          return Player.prototype._mel.call(host, midi, t, dur, vel);
        };
        host._pad = function (pitches, bass, t, dur, beats, meter) {
          host.__trace.pad.push({ t: +t.toFixed(4), bass: bass, dur: dur, n: pitches.length });
          return Player.prototype._pad.call(host, pitches, bass, t, dur, beats, meter);
        };
        host._bass = function (midi, t, dur) {
          host.__trace.bass.push({ midi: midi, t: +t.toFixed(4) });
          return Player.prototype._bass.call(host, midi, t, dur);
        };
      }
    }

    if (!opts.melodyOff) {
      d.events.forEach(function (ev) {
        if (ev.beat < fromBeat || ev.beat >= toBeat) return;
        var vel = beatVelocity(ev.beat, d.meta.meter, ev.dur);
        host._mel(ev.midi, lead + (ev.beat - fromBeat) * spb, ev.dur * spb, vel);
      });
    }
    if (!opts.padsOff) {
      d.pads.forEach(function (pd) {
        if (pd.beat < fromBeat || pd.beat >= toBeat) return;
        host._pad(pd.pitches, pd.bass, lead + (pd.beat - fromBeat) * spb, pd.dur * spb, pd.dur, d.meta.meter);
      });
    }
    return octx.startRendering().then(function (buf) {
      return { buffer: buf, sr: sr, spb: spb, lead: lead, fromBeat: fromBeat, song: d,
               harpCalls: host.__harpCalls || [], trace: host.__trace || null };
    });
  }

  function analyseMelody(idx, count) {
    var d = song(idx);
    var toBeat = d.totalBeats;
    return renderOffline(idx, 0, toBeat, { padsOff: true, tail: 0.6 }).then(function (r) {
      var data = r.buffer.getChannelData(0);
      var sr = r.sr, peak = 0, sum = 0;
      for (var i = 0; i < data.length; i++) {
        var a = Math.abs(data[i]);
        if (a > peak) peak = a;
        sum += data[i] * data[i];
      }
      var notes = [];
      var evs = d.events.filter(function (e) { return e.dur >= 0.3; });
      for (var k = 0; k < evs.length && notes.length < (count || 999); k++) {
        var ev = evs[k];
        var s = Math.max(0, Math.floor((r.lead + ev.beat * r.spb + 0.035) * sr));
        var len = Math.min(Math.floor(0.075 * sr), data.length - s - 1);
        if (len < 64) continue;
        var best = 0, bestAmp = 0, wantAmp = 0;
        for (var m = 55; m <= 86; m++) {
          var amp = goertzel(data, s, len, hz(m), sr);
          if (m === ev.midi) wantAmp = amp;
          if (amp > bestAmp) { bestAmp = amp; best = m; }
        }
        notes.push({ beat: ev.beat, want: ev.midi, got: best,
                     cents: Math.round(1200 * Math.log(hz(best) / hz(ev.midi)) / Math.LN2),
                     ratio: +(wantAmp / (bestAmp || 1e-12)).toFixed(3) });
      }
      var exact = notes.filter(function (n) { return n.got === n.want; }).length;
      var weak = notes.filter(function (n) { return n.ratio < 0.7; }).length;
      return { id: d.meta.id, sr: sr, rms: +Math.sqrt(sum / data.length).toFixed(5),
               peak: +peak.toFixed(4), seconds: +(data.length / sr).toFixed(2),
               tested: notes.length, exact: exact, weak: weak, notes: notes };
    });
  }

  function analyseHarmony(idx) {
    var d = song(idx);
    return renderOffline(idx, 0, Math.min(d.totalBeats, 16), { melodyOff: true }).then(function (r) {
      var data = r.buffer.getChannelData(0);
      var sr = r.sr, peak = 0;
      for (var i = 0; i < data.length; i++) if (Math.abs(data[i]) > peak) peak = Math.abs(data[i]);
      var bars = [];
      d.pads.forEach(function (pd) {
        if (pd.beat >= 16) return;
        var s = Math.max(0, Math.floor((r.lead + pd.beat * r.spb + 0.1) * sr));
        var len = Math.min(Math.floor(0.2 * sr), data.length - s - 1);
        if (len < 64) return;
        var best = 0, bestAmp = 0;
        for (var m = 36; m <= 59; m++) {
          var amp = goertzel(data, s, len, hz(m), sr);
          if (amp > bestAmp) { bestAmp = amp; best = m; }
        }
        bars.push({ name: pd.name, bass: pd.bass, got: best, ok: best === pd.bass, amp: +bestAmp.toFixed(4) });
      });
      return { id: d.meta.id, sr: sr, peak: +peak.toFixed(4), bars: bars };
    });
  }

  function analyseClip(idx) {
    return renderOffline(idx, 0, song(idx).totalBeats, { dry: false, tail: 1.6 }).then(function (r) {
      var data = r.buffer.getChannelData(0);
      var peak = 0, sum = 0;
      for (var i = 0; i < data.length; i++) {
        var a = Math.abs(data[i]);
        if (a > peak) peak = a;
        sum += data[i] * data[i];
      }
      return { id: r.song.meta.id, peak: +peak.toFixed(4), rms: +Math.sqrt(sum / data.length).toFixed(5),
               seconds: +(data.length / r.sr).toFixed(2) };
    });
  }

  /* 17단계: 스테레오 · 클리핑 · 다이내믹 종합 분석 */
  function analyseFull(idx, opts) {
    opts = opts || {};
    var d = song(idx);
    return renderOffline(idx, 0, d.totalBeats, {
      dry: opts.dry === undefined ? false : opts.dry,
      tail: opts.tail === undefined ? 2.0 : opts.tail,
      volume: opts.volume === undefined ? 1.0 : opts.volume
    }).then(function (r) {
      var L = r.buffer.getChannelData(0);
      var R = r.buffer.numberOfChannels > 1 ? r.buffer.getChannelData(1) : L;
      var peak = 0, pL = 0, pR = 0, sum = 0, sumSide = 0, sumL = 0, sumR = 0;
      var n = 0, nan = 0, over = 0, loud = 0;
      for (var i = 0; i < L.length; i++) {
        var l = L[i], rr = R[i];
        if (!isFinite(l) || !isFinite(rr)) { nan++; continue; }
        var al = Math.abs(l), ar = Math.abs(rr);
        if (al > pL) pL = al;
        if (ar > pR) pR = ar;
        if (al > peak) peak = al;
        if (ar > peak) peak = ar;
        if (al > 1 || ar > 1) over++;
        if (al > 0.99 || ar > 0.99) loud++;
        var mid = (l + rr) * 0.5, side = (l - rr) * 0.5;
        sum += mid * mid; sumSide += side * side;
        sumL += l * l; sumR += rr * rr;
        n++;
      }
      var rms = Math.sqrt(sum / Math.max(1, n));
      return {
        id: d.meta.id, sr: r.sr, seconds: +(L.length / r.sr).toFixed(2),
        peak: +peak.toFixed(4), peakL: +pL.toFixed(4), peakR: +pR.toFixed(4),
        rms: +rms.toFixed(5),
        rmsL: +Math.sqrt(sumL / Math.max(1, n)).toFixed(5),
        rmsR: +Math.sqrt(sumR / Math.max(1, n)).toFixed(5),
        width: +(Math.sqrt(sumSide / Math.max(1e-12, sum))).toFixed(4),
        clipSamples: over, loudSamples: loud, nonFinite: nan, samples: n,
        headroom: +(1 - peak).toFixed(4)
      };
    });
  }

  /* 17단계: 배음 구조(첼레스타 2·3배 배음) 확인 */
  function analyseTimbre(idx) {
    var d = song(idx);
    return renderOffline(idx, 0, Math.min(d.totalBeats, 8), { padsOff: true, tail: 0.5 }).then(function (r) {
      var data = r.buffer.getChannelData(0);
      var sr = r.sr;
      var ev = null;
      for (var i = 0; i < d.events.length; i++) if (d.events[i].dur >= 0.5) { ev = d.events[i]; break; }
      if (!ev) return { id: d.meta.id, error: 'no long note' };
      var s = Math.max(0, Math.floor((r.lead + ev.beat * r.spb + 0.006) * sr));
      var len = Math.min(Math.floor(0.12 * sr), data.length - s - 2);
      var f = hz(ev.midi);
      var a1 = goertzel(data, s, len, f, sr);
      var a2 = goertzel(data, s, len, f * 2, sr);
      var a3 = goertzel(data, s, len, f * 3, sr);
      var aNoise = goertzel(data, s, len, f * 1.52, sr);   // 배음 사이(노이즈 바닥)
      return {
        id: d.meta.id, midi: ev.midi, hz: Math.round(f * 10) / 10,
        amp1: +a1.toFixed(5), amp2: +a2.toFixed(5), amp3: +a3.toFixed(5), ampBetween: +aNoise.toFixed(5),
        h2: +(a2 / (a1 || 1e-12)).toFixed(3), h3: +(a3 / (a1 || 1e-12)).toFixed(3),
        noise: +(aNoise / (a1 || 1e-12)).toFixed(3)
      };
    });
  }

  /* 17단계: 하프 아르페지오 검증 — 실제 스케줄(호출 시각·음·팬)과 소리(음이 제 시각에 들리는지,
     아르페지오로 쌓이는지)를 함께 본다. */
  function analyseArp(idx) {
    var d = song(idx);
    return renderOffline(idx, 0, 2, { melodyOff: true, tail: 1.2, solo: 'harp', traceHarp: true })
      .then(function (r) {
        var data = r.buffer.getChannelData(0);
        var sr = r.sr;
        var plan = d.pads[0].arp;
        var lead = r.lead;

        /* 1) 호출 시각 — 첫 화음의 아르페지오만 (리드 0.1초 이내 시작) */
        var first = r.harpCalls.filter(function (c) { return c.t < lead + 0.14; });
        var gapsMs = [];
        for (var i = 1; i < first.length; i++) gapsMs.push(Math.round((first[i].t - first[i - 1].t) * 1000));

        /* 2) 각 계획 시점에 그 음이 실제로 울리는지 (Goertzel) */
        var steps = plan.map(function (n) {
          var f = hz(n.midi);
          var c = Math.round((n.offset + lead) * sr);
          var len = Math.round(0.012 * sr);
          var after = c + Math.round(0.004 * sr) + len < data.length
            ? goertzel(data, c + Math.round(0.004 * sr), len, f, sr) : 0;
          return { ms: Math.round(n.offset * 1000), midi: n.midi, amp: +after.toFixed(5) };
        });

        /* 3) 아르페지오가 쌓이는지 — 첫 음만 울릴 때(10ms)보다 3음이 겹칠 때(62ms) 에너지가 큰가 */
        function energyAt(ms, span) {
          var s0 = Math.round((lead + ms / 1000) * sr);
          var n = Math.round((span / 1000) * sr);
          var sum = 0;
          for (var k = 0; k < n && s0 + k < data.length; k++) sum += data[s0 + k] * data[s0 + k];
          return Math.sqrt(sum / Math.max(1, n));
        }
        var e1 = energyAt(8, 6), e3 = energyAt(62, 6), e4 = energyAt(92, 6);
        return {
          id: d.meta.id, planned: plan.length,
          calls: first.length, gapsMs: gapsMs, spread: ARP_SPREAD_MS,
          callMs: first.map(function (c) { return Math.round((c.t - lead) * 1000); }),
          callMidi: first.map(function (c) { return c.midi; }),
          steps: steps, ampMin: +Math.min.apply(null, steps.map(function (s) { return s.amp; })).toFixed(5),
          e1: +e1.toFixed(5), e3: +e3.toFixed(5), e4: +e4.toFixed(5),
          build: +(e3 / Math.max(1e-9, e1)).toFixed(2), build4: +(e4 / Math.max(1e-9, e1)).toFixed(2)
        };
      });
  }

  /* 17단계: 한 곡의 합성 스케줄 — 멜로디 강·약박 다이내믹, 하프/패드/베이스 겹침을 실제 호출에서 확인 */
  function analyseSchedule(idx) {
    var d = song(idx);
    var toBeat = Math.min(d.totalBeats, 12);
    return renderOffline(idx, 0, toBeat, { dry: true, trace: true, tail: 0.3 }).then(function (r) {
      var tr = r.trace || { mel: [], harp: [], pad: [], bass: [] };
      var groups = { strong: [], medium: [], weak: [] };
      tr.mel.forEach(function (c) {
        var beat = (c.t - r.lead) / r.spb;
        var pos = ((beat % d.meta.meter) + d.meta.meter) % d.meta.meter;
        var key = Math.abs(pos) < 1e-3 ? 'strong'
          : (Math.abs(pos - d.meta.meter / 2) < 1e-3 ? 'medium' : 'weak');
        groups[key].push(c.vel);
      });
      var avg = function (a) {
        return a.length ? +(a.reduce(function (x, y) { return x + y; }, 0) / a.length).toFixed(3) : 0;
      };
      var pans = tr.harp.map(function (c) { return c.pan || 0; });
      return {
        id: d.meta.id, beats: toBeat,
        melCalls: tr.mel.length, harpCalls: tr.harp.length,
        padCalls: tr.pad.length, bassCalls: tr.bass.length,
        padNotes: tr.pad.map(function (p) { return p.n; }),
        vel: { strong: avg(groups.strong), medium: avg(groups.medium), weak: avg(groups.weak),
               n: { strong: groups.strong.length, medium: groups.medium.length, weak: groups.weak.length } },
        panSpan: pans.length ? +(Math.max.apply(null, pans) - Math.min.apply(null, pans)).toFixed(2) : 0,
        bassOctaveBelowMelody: tr.bass.length > 0 && tr.mel.length > 0
          ? tr.mel[0].midi - tr.bass[0].midi : null
      };
    });
  }

  /* 엔진 구성 정보 (검증·설명용) */
  function engine() {
    return {
      version: '19.0-musicbox',
      layers: [
        { id: 'melody', name: '오르골 고음 빗살 (+1옥타브)', partials: [1, 2, 2.756, 4.01, 6.27], attack: 0.0014,
          dynamics: { strong: 1.0, medium: 0.9, weak: 0.82 } },
        { id: 'harp', name: '오르골 분산화음 · 아르페지오', spreadMs: 24 },
        { id: 'pad', name: '오르골 화음 코드 롤', voices: 3, spreadMs: 24 },
        { id: 'bass', name: '오르골 저음 빗살 (C3~B3)', lowpassHz: 1850 }
      ],
      pan: { melody: 0.36, harp: 0.38, pad: 0.42, bass: 0 },
      reverb: { seconds: 1.9, channels: 2, predelay: 0.012, earlyReflections: 5, wet: 0.44 },
      delay: { left: 0.19, right: 0.26, feedback: 0.12, wet: 0.09 },
      compressor: { threshold: -14, knee: 14, ratio: 3.2, attack: 0.003, release: 0.26 },
      songs: SCORES.length
    };
  }

  global.Carols = {
    version: '17.0',
    scores: SCORES,
    createPlayer: function (opts) { return new Player(opts); },
    bindUI: bindUI,
    validate: validate,
    directory: directory,
    song: song,
    midiOf: midiOf,
    hz: hz,
    arpPlan: arpPlan,
    engine: engine,
    analyseMelody: analyseMelody,
    analyseHarmony: analyseHarmony,
    analyseClip: analyseClip,
    analyseFull: analyseFull,
    analyseTimbre: analyseTimbre,
    analyseArp: analyseArp,
    analyseSchedule: analyseSchedule
  };
})(window);
